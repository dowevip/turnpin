import React, { useEffect, useMemo, useState } from 'react';

import browser from 'webextension-polyfill';

import {
  listChatGPTStarredMessages,
  removeChatGPTStarredMessage,
  setPendingChatGPTLocate,
} from '@/core/services/ChatGPTStarredService';
import type { ChatGPTStarredMessage } from '@/core/types/starred';
import { cn } from '@/lib/utils';
import { ListView, TextField } from '@/ui/components';
import { uiTokens } from '@/ui/tokens';

import { useLanguage } from '../../../contexts/LanguageContext';

function formatTime(timestamp: number): string {
  if (!timestamp) return '-';
  return new Date(timestamp).toLocaleString(undefined, {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function isSameConversation(url: string | undefined, conversationId: string): boolean {
  return Boolean(url?.startsWith('https://chatgpt.com/')) && Boolean(url?.includes(`/c/${conversationId}`));
}

export function StarredPanel() {
  const { language, t } = useLanguage();
  const [messages, setMessages] = useState<ChatGPTStarredMessage[]>([]);
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'assistant' | 'user'>('all');
  const [status, setStatus] = useState<string | null>(null);
  const [messageStatuses, setMessageStatuses] = useState<Record<string, string>>({});

  const setMessageStatus = (messageId: string, nextStatus: string) => {
    setMessageStatuses((prev) => ({ ...prev, [messageId]: nextStatus }));
  };

  useEffect(() => {
    listChatGPTStarredMessages()
      .then(setMessages)
      .catch(() => setStatus(t('starredLoadFailed')));
  }, [t]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return messages.filter((item) => {
      if (roleFilter !== 'all' && item.role !== roleFilter) return false;
      if (!q) return true;
      return `${item.conversationTitle} ${item.snippet}`.toLowerCase().includes(q);
    });
  }, [messages, query, roleFilter]);

  const handleRemove = async (id: string) => {
    try {
      setMessages(await removeChatGPTStarredMessage(id));
      setStatus(t('starredRemoved'));
    } catch {
      setStatus(t('starredRemoveFailed'));
    }
  };

  const handleOpen = async (message: ChatGPTStarredMessage) => {
    try {
      const tabs = await browser.tabs.query({ active: true, currentWindow: true });
      const tab = tabs[0];
      if (!tab?.id) {
        setStatus(t('pvNoCurrentTab'));
        return;
      }

      if (isSameConversation(tab.url, message.conversationId)) {
        setMessageStatus(message.id, t('starredLocating'));
        const response = (await browser.tabs.sendMessage(tab.id, {
          type: 'gv.chatgpt.timeline.scroll',
          payload: {
            conversationId: message.conversationId,
            role: message.role,
            turnId: message.turnId,
            messageId: message.messageId,
            messageAnchor: message.messageAnchor,
            snippet: message.snippet,
            fingerprint: message.fingerprint,
          },
        })) as { ok?: boolean; scrolled?: boolean; error?: string } | undefined;

        setMessageStatus(
          message.id,
          response?.ok && response.scrolled
            ? t('starredLocated')
            : response?.error || t('starredLocateFailed'),
        );
        return;
      }

      // Persist pending locate target so the target ChatGPT tab auto-scrolls even after Popup closes
      await setPendingChatGPTLocate({
        conversationId: message.conversationId,
        url: message.url,
        role: message.role,
        turnId: message.turnId,
        messageId: message.messageId,
        messageAnchor: message.messageAnchor,
        snippet: message.snippet,
        fingerprint: message.fingerprint,
      });

      setMessageStatus(message.id, t('starredOpeningConversation'));
      await browser.tabs.update(tab.id, { url: message.url });
    } catch {
      setMessageStatus(message.id, t('starredJumpFailed'));
    }
  };

  return (
    <div className="space-y-3">
      <TextField
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={
          language === 'zh' ? '搜索收藏的 AI 回答或提问...' : 'Search starred answers or questions...'
        }
      />

      <div className="grid grid-cols-3 gap-1 rounded-lg bg-secondary p-1">
        {(
          [
            ['all', language === 'zh' ? '全部' : 'All'],
            ['assistant', language === 'zh' ? 'AI 回答' : 'AI Answers'],
            ['user', language === 'zh' ? '我的提问' : 'My Questions'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setRoleFilter(key)}
            className={cn(
              'h-7 rounded-md text-xs font-medium transition-colors',
              roleFilter === key
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {status && (
        <p className={cn(uiTokens.color.textMuted, uiTokens.typography.caption)}>{status}</p>
      )}

      <ListView
        emptyText={t('starredEmpty')}
        items={filtered.map((message) => ({
          id: message.id,
          title: (
            <span className="inline-flex items-center gap-1.5">
              <span
                className={cn(
                  'inline-flex rounded px-1.5 py-0.5 text-[10px] font-semibold',
                  message.role === 'assistant'
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'bg-secondary text-foreground',
                )}
              >
                {message.role === 'assistant' ? 'AI' : language === 'zh' ? '我' : 'You'}
              </span>
              <span className="truncate">{message.conversationTitle}</span>
            </span>
          ),
          subtitle: <span className="line-clamp-3">{message.snippet || '-'}</span>,
          meta: formatTime(message.createdAt),
          body: messageStatuses[message.id] ? (
            <p className={cn(uiTokens.color.textMuted, uiTokens.typography.caption)}>
              {messageStatuses[message.id]}
            </p>
          ) : null,
          actions: [
            {
              id: 'open',
              label: t('starredOpenJump'),
              tone: 'primary',
              onClick: () => void handleOpen(message),
            },
            {
              id: 'remove',
              label: t('starredRemove'),
              tone: 'danger',
              onClick: () => void handleRemove(message.id),
            },
          ],
        }))}
      />
    </div>
  );
}
