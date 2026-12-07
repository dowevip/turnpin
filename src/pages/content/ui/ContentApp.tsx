import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import browser from 'webextension-polyfill';

import {
  chatgptAdapter,
  seekAndScrollToTimelineNode,
  type ChatGPTDomMessageIndexEntry,
} from '@/core/adapters/chatgptAdapter';
import {
  CHATGPT_PROMPT_VAULT_STORAGE_KEY,
  listChatGPTPrompts,
} from '@/core/services/ChatGPTPromptVaultService';
import {
  CHATGPT_LOCAL_SENT_RECORDS_STORAGE_KEY,
  CHATGPT_QUOTA_SNAPSHOT_STORAGE_KEY,
  getChatGPTQuotaSnapshot,
} from '@/core/services/ChatGPTQuotaService';
import {
  DEFAULT_CHATGPT_SETTINGS,
  getChatGPTSettings,
  subscribeChatGPTSettings,
  updateChatGPTSettings,
  type ChatGPTExtensionSettings,
} from '@/core/services/ChatGPTSettingsService';
import {
  CHATGPT_STARRED_MESSAGES_STORAGE_KEY,
  consumePendingChatGPTLocate,
  listChatGPTStarredMessages,
  toggleChatGPTStarredMessage,
} from '@/core/services/ChatGPTStarredService';
import type { ChatGPTPromptVaultItem } from '@/core/types/prompt';
import type { ChatGPTQuotaSnapshot } from '@/core/types/quota';
import type { ChatGPTStarredMessage } from '@/core/types/starred';
import type { ChatGPTTimelineNode } from '@/core/types/timeline';
import { useLanguage } from '@/contexts/LanguageContext';

import {
  getMergedChatGPTTimelineNodes,
  requestChatGPTQuotaRefresh,
  requestCurrentChatGPTConversationCapture,
} from '../chatgptConversationCapture';
import { MessageHoverActions } from './MessageHoverActions';
import { PromptCommandPalette, type CommandPaletteTab } from './PromptCommandPalette';
import { QuotaStatusBar } from './QuotaStatusBar';
import { TimelineDrawer } from './TimelineDrawer';
import { usePageTheme } from './usePageTheme';

const EMPTY_QUOTA: ChatGPTQuotaSnapshot = {
  planType: null,
  mainLimit: null,
  additionalLimits: [],
  codeReviewLimit: null,
  credits: null,
  rateLimitAlert: null,
  localActivity: { last3h: 0, last5h: 0, last24h: 0 },
  updatedAt: null,
  source: 'empty',
};

type ContentAppProps = {
  shadowHost: HTMLElement;
};

export function ContentApp({ shadowHost }: ContentAppProps) {
  const { language } = useLanguage();
  const [settings, setSettings] = useState<ChatGPTExtensionSettings>(DEFAULT_CHATGPT_SETTINGS);
  const [nodes, setNodes] = useState<ChatGPTTimelineNode[]>([]);
  const [prompts, setPrompts] = useState<ChatGPTPromptVaultItem[]>([]);
  const [starredMessages, setStarredMessages] = useState<ChatGPTStarredMessage[]>([]);
  const [quota, setQuota] = useState<ChatGPTQuotaSnapshot>(EMPTY_QUOTA);
  const [conversationId, setConversationId] = useState<string | null>(() =>
    chatgptAdapter.getConversationId(),
  );

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteTab, setPaletteTab] = useState<CommandPaletteTab>('prompts');
  const [prefillPrompt, setPrefillPrompt] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const theme = usePageTheme(settings.themeMode);

  useEffect(() => {
    shadowHost.setAttribute('data-theme', theme);
  }, [shadowHost, theme]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2400);
  }, []);

  const refreshTimeline = useCallback(() => {
    setConversationId(chatgptAdapter.getConversationId());
    setNodes(getMergedChatGPTTimelineNodes());
  }, []);

  const refreshQuotaState = useCallback(() => {
    void getChatGPTQuotaSnapshot().then(setQuota);
  }, []);

  // Load initial settings, prompts, starred, quota
  useEffect(() => {
    void getChatGPTSettings().then(setSettings);
    void listChatGPTPrompts().then(setPrompts);
    void listChatGPTStarredMessages().then(setStarredMessages);
    refreshQuotaState();

    const unsubscribeSettings = subscribeChatGPTSettings(setSettings);

    const handleStorageChange = (
      changes: Record<string, browser.Storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName !== 'local') return;
      if (changes[CHATGPT_PROMPT_VAULT_STORAGE_KEY]) {
        void listChatGPTPrompts().then(setPrompts);
      }
      if (changes[CHATGPT_STARRED_MESSAGES_STORAGE_KEY]) {
        void listChatGPTStarredMessages().then(setStarredMessages);
      }
      if (
        changes[CHATGPT_QUOTA_SNAPSHOT_STORAGE_KEY] ||
        changes[CHATGPT_LOCAL_SENT_RECORDS_STORAGE_KEY]
      ) {
        refreshQuotaState();
      }
    };

    browser.storage.onChanged.addListener(handleStorageChange);
    return () => {
      unsubscribeSettings();
      browser.storage.onChanged.removeListener(handleStorageChange);
    };
  }, [refreshQuotaState]);

  // Listen to MAIN-world capture, quota updates, URL changes, and live DOM mutations
  useEffect(() => {
    refreshTimeline();
    requestCurrentChatGPTConversationCapture(false);

    let mutationTimer: number | null = null;
    const scheduleDomRefresh = () => {
      if (mutationTimer !== null) window.clearTimeout(mutationTimer);
      mutationTimer = window.setTimeout(() => {
        mutationTimer = null;
        refreshTimeline();
      }, 350);
    };

    const observer = new MutationObserver(scheduleDomRefresh);
    const targetRoot = document.querySelector('main') || document.body;
    if (targetRoot) {
      observer.observe(targetRoot, { childList: true, subtree: true });
    }

    const onCaptured = () => refreshTimeline();
    const onQuotaUpdated = () => refreshQuotaState();
    const onUrlChanged = () => {
      setConversationId(chatgptAdapter.getConversationId());
      setNodes([]);
      requestCurrentChatGPTConversationCapture(false);
      window.setTimeout(refreshTimeline, 450);
    };

    window.addEventListener('ce-conversation-captured', onCaptured);
    window.addEventListener('ce-quota-updated', onQuotaUpdated);
    window.addEventListener('ce-url-changed', onUrlChanged);

    return () => {
      observer.disconnect();
      if (mutationTimer !== null) window.clearTimeout(mutationTimer);
      window.removeEventListener('ce-conversation-captured', onCaptured);
      window.removeEventListener('ce-quota-updated', onQuotaUpdated);
      window.removeEventListener('ce-url-changed', onUrlChanged);
    };
  }, [refreshQuotaState, refreshTimeline]);

  // Consume any pending cross-conversation starred message locate request
  useEffect(() => {
    if (!conversationId || nodes.length === 0) return;
    let cancelled = false;

    void consumePendingChatGPTLocate(conversationId).then((pending) => {
      if (cancelled || !pending) return;
      void seekAndScrollToTimelineNode(
        {
          role: pending.role,
          turnId: pending.turnId,
          messageId: pending.messageId,
          messageAnchor: pending.messageAnchor,
          fingerprint: pending.fingerprint,
          snippet: pending.snippet,
        },
        nodes,
        { highlightQuery: pending.snippet },
      );
    });

    return () => {
      cancelled = true;
    };
  }, [conversationId, nodes]);

  // Global keyboard shortcuts: Alt+K or Cmd/Ctrl+Shift+P opens Command Palette
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const isAltK = event.altKey && !event.ctrlKey && !event.metaKey && event.code === 'KeyK';
      const isModShiftP =
        (event.metaKey || event.ctrlKey) && event.shiftKey && event.code === 'KeyP';

      if (isAltK || isModShiftP) {
        event.preventDefault();
        event.stopPropagation();
        setPrefillPrompt(null);
        setPaletteTab('prompts');
        setPaletteOpen((open) => !open);
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, []);

  const starredKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const item of starredMessages) {
      if (conversationId && item.conversationId !== conversationId) continue;
      if (item.messageId) keys.add(`${item.conversationId}:${item.role}:${item.messageId}`);
      if (item.turnId) keys.add(`${item.conversationId}:${item.role}:${item.turnId}`);
      if (item.messageAnchor) keys.add(`${item.conversationId}:${item.role}:${item.messageAnchor}`);
    }
    return keys;
  }, [conversationId, starredMessages]);

  const handleToggleTimelineNodeStar = async (node: ChatGPTTimelineNode) => {
    const convId = chatgptAdapter.getConversationId();
    if (!convId) {
      showToast(language === 'zh' ? '请先进入一个具体对话再收藏' : 'Open a conversation to star');
      return;
    }

    const result = await toggleChatGPTStarredMessage({
      conversationId: convId,
      conversationTitle: chatgptAdapter.getConversationTitle() || 'Untitled conversation',
      url: location.href,
      turnId: node.turnId,
      messageId: node.messageId,
      messageAnchor: node.messageAnchor,
      role: node.role,
      snippet: node.searchText || node.snippet || node.summary,
      fingerprint: node.fingerprint,
    });
    setStarredMessages(result.messages);
    showToast(
      result.starred
        ? language === 'zh'
          ? '已收藏消息'
          : 'Message starred'
        : language === 'zh'
          ? '已取消收藏'
          : 'Star removed',
    );
  };

  const handleToggleHoverEntryStar = async (entry: ChatGPTDomMessageIndexEntry) => {
    const convId = chatgptAdapter.getConversationId();
    if (!convId) {
      showToast(language === 'zh' ? '请先进入一个具体对话再收藏' : 'Open a conversation to star');
      return;
    }

    const result = await toggleChatGPTStarredMessage({
      conversationId: convId,
      conversationTitle: chatgptAdapter.getConversationTitle() || 'Untitled conversation',
      url: location.href,
      turnId: entry.turnId,
      messageId: entry.messageId,
      messageAnchor: entry.anchor,
      role: entry.role,
      snippet: entry.normalizedText,
      fingerprint: entry.fingerprint,
    });
    setStarredMessages(result.messages);
    showToast(
      result.starred
        ? language === 'zh'
          ? '已收藏消息'
          : 'Message starred'
        : language === 'zh'
          ? '已取消收藏'
          : 'Star removed',
    );
  };

  return (
    <>
      <QuotaStatusBar
        snapshot={quota}
        visible={settings.quotaPillVisible}
        slashEnabled={settings.slashTriggerEnabled}
        onRefreshQuota={() => requestChatGPTQuotaRefresh(true)}
        onOpenCommandPalette={() => {
          setPrefillPrompt(null);
          setPaletteTab('prompts');
          setPaletteOpen(true);
        }}
      />

      <TimelineDrawer
        nodes={nodes}
        visible={settings.timelineVisible}
        pinned={settings.timelinePinned}
        width={settings.timelineWidth}
        conversationId={conversationId}
        starredKeys={starredKeys}
        onTogglePin={() => {
          void updateChatGPTSettings({ timelinePinned: !settings.timelinePinned });
        }}
        onWidthChange={(nextWidth) => {
          setSettings((prev) => ({ ...prev, timelineWidth: nextWidth }));
          void updateChatGPTSettings({ timelineWidth: nextWidth });
        }}
        onRefresh={() => {
          requestCurrentChatGPTConversationCapture(true);
          refreshTimeline();
          showToast(language === 'zh' ? '已刷新时间轴' : 'Timeline refreshed');
        }}
        onHide={() => {
          void updateChatGPTSettings({ timelineVisible: false });
        }}
        onToggleStar={(node) => void handleToggleTimelineNodeStar(node)}
        onNotify={showToast}
      />

      <MessageHoverActions
        enabled={settings.hoverActionsEnabled}
        starredKeys={starredKeys}
        conversationId={conversationId}
        onToggleStar={(entry) => void handleToggleHoverEntryStar(entry)}
        onSaveAsPrompt={(text) => {
          setPrefillPrompt(text);
          setPaletteTab('prompts');
          setPaletteOpen(true);
        }}
      />

      <PromptCommandPalette
        open={paletteOpen}
        initialTab={paletteTab}
        prefillPromptContent={prefillPrompt}
        slashEnabled={settings.slashTriggerEnabled}
        prompts={prompts}
        starredMessages={starredMessages}
        timelineNodes={nodes}
        onClose={() => {
          setPaletteOpen(false);
          setPrefillPrompt(null);
        }}
        onPromptsChanged={setPrompts}
        onStarredChanged={setStarredMessages}
        onNotify={showToast}
      />

      {toast && <div className="ce-toast">{toast}</div>}
    </>
  );
}
