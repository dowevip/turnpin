import React from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { LanguageProvider } from '@/contexts/LanguageContext';
import {
  chatgptAdapter,
  insertPromptIntoChatGPTInput,
  seekAndScrollToTimelineNode,
} from '@/core/adapters/chatgptAdapter';
import { getChatGPTSettings, updateChatGPTSettings } from '@/core/services/ChatGPTSettingsService';
import {
  hasValidExtensionContext,
  isExtensionContextInvalidatedError,
} from '@/core/utils/extensionContext';

import {
  getMergedChatGPTTimelineNodes,
  hasCapturedChatGPTConversationData,
  requestChatGPTQuotaRefresh,
  requestCurrentChatGPTConversationCapture,
  startChatGPTConversationCapture,
} from './chatgptConversationCapture';
import { ContentApp } from './ui/ContentApp';
import { HOST_HIGHLIGHT_STYLES, SHADOW_STYLES } from './ui/shadowStyles';

const SHADOW_HOST_ID = 'chatgpt-ether-shadow-host';
const HOST_STYLE_ID = 'ce-host-highlight-style';

window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
});

let listenerRegistered = false;
let reactRoot: Root | null = null;

function ensureHostHighlightStyle(): void {
  if (document.getElementById(HOST_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = HOST_STYLE_ID;
  style.textContent = HOST_HIGHLIGHT_STYLES;
  (document.head || document.documentElement).appendChild(style);
}

function mountShadowApp(): void {
  if (document.getElementById(SHADOW_HOST_ID)) return;
  ensureHostHighlightStyle();

  const host = document.createElement('div');
  host.id = SHADOW_HOST_ID;
  host.style.position = 'fixed';
  host.style.inset = '0';
  host.style.pointerEvents = 'none';
  host.style.zIndex = '2147483000';

  const shadowRoot = host.attachShadow({ mode: 'open' });
  const styleEl = document.createElement('style');
  styleEl.textContent = SHADOW_STYLES;

  const mountNode = document.createElement('div');
  shadowRoot.append(styleEl, mountNode);
  document.documentElement.appendChild(host);

  reactRoot = createRoot(mountNode);
  reactRoot.render(
    <React.StrictMode>
      <LanguageProvider>
        <ContentApp shadowHost={host} />
      </LanguageProvider>
    </React.StrictMode>,
  );
}

function getChatGPTPageStatus() {
  const nodes = getMergedChatGPTTimelineNodes();
  const userMessageCount = nodes.filter((node) => node.role === 'user').length;
  const assistantMessageCount = nodes.filter((node) => node.role === 'assistant').length;

  return {
    isChatGPTPage: chatgptAdapter.isSupportedPage(),
    conversationId: chatgptAdapter.getConversationId(),
    conversationTitle: chatgptAdapter.getConversationTitle(),
    userMessageCount,
    assistantMessageCount,
    totalMessageCount: userMessageCount + assistantMessageCount,
  };
}

function registerMessageListener(): void {
  if (listenerRegistered) return;
  listenerRegistered = true;

  chrome.runtime?.onMessage?.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'gv.chatgpt.getStatus' || message?.type === 'gv.page.getStatus') {
      sendResponse({ ok: true, data: getChatGPTPageStatus() });
      return false;
    }

    if (message?.type === 'gv.chatgpt.timeline.get') {
      const nodes = getMergedChatGPTTimelineNodes();
      sendResponse({
        ok: true,
        data: {
          isChatGPTPage: chatgptAdapter.isSupportedPage(),
          nodes,
          source: hasCapturedChatGPTConversationData() ? 'captured' : 'dom',
          captured: hasCapturedChatGPTConversationData(),
        },
      });
      return false;
    }

    if (message?.type === 'gv.chatgpt.timeline.scroll') {
      const payload = message?.payload || {};
      const nodes = getMergedChatGPTTimelineNodes();
      void seekAndScrollToTimelineNode(
        {
          role: payload.role === 'assistant' ? 'assistant' : payload.role === 'user' ? 'user' : undefined,
          turnId: typeof payload.turnId === 'string' ? payload.turnId : undefined,
          messageId: typeof payload.messageId === 'string' ? payload.messageId : undefined,
          messageAnchor: typeof payload.messageAnchor === 'string' ? payload.messageAnchor : '',
          snippet: typeof payload.snippet === 'string' ? payload.snippet : undefined,
          fingerprint: typeof payload.fingerprint === 'string' ? payload.fingerprint : undefined,
        },
        nodes,
        { highlightQuery: typeof payload.snippet === 'string' ? payload.snippet : undefined },
      )
        .then((scrolled) =>
          sendResponse({
            ok: true,
            scrolled,
            error: scrolled ? undefined : '未能自动定位消息',
          }),
        )
        .catch(() => sendResponse({ ok: false, scrolled: false, error: '定位请求处理失败' }));
      return true;
    }

    if (message?.type === 'gv.chatgpt.timeline.visibility.get') {
      void getChatGPTSettings()
        .then((settings) =>
          sendResponse({
            ok: true,
            data: {
              isChatGPTPage: chatgptAdapter.isSupportedPage(),
              visible: settings.timelineVisible,
            },
          }),
        )
        .catch(() => sendResponse({ ok: false }));
      return true;
    }

    if (message?.type === 'gv.chatgpt.timeline.visibility.set') {
      const visible = message?.payload?.visible !== false;
      void updateChatGPTSettings({ timelineVisible: visible })
        .then((settings) =>
          sendResponse({
            ok: true,
            data: {
              isChatGPTPage: chatgptAdapter.isSupportedPage(),
              visible: settings.timelineVisible,
            },
          }),
        )
        .catch(() => sendResponse({ ok: false }));
      return true;
    }

    if (message?.type === 'gv.chatgpt.quota.refresh') {
      requestChatGPTQuotaRefresh(message?.payload?.force === true);
      sendResponse({ ok: true });
      return false;
    }

    if (message?.type === 'gv.chatgpt.insertPrompt') {
      const content = typeof message?.payload?.content === 'string' ? message.payload.content : '';
      if (!content.trim()) {
        sendResponse({ ok: false, error: 'Prompt 内容为空。' });
        return false;
      }

      try {
        const result = insertPromptIntoChatGPTInput(content, { mode: 'append-or-cursor' });
        sendResponse(result);
      } catch (error) {
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : '插入失败。',
        });
      }
      return false;
    }

    return false;
  });
}

function initializeChatGPT(): void {
  registerMessageListener();
  startChatGPTConversationCapture();
  requestCurrentChatGPTConversationCapture(false);
  mountShadowApp();
}

(function bootstrap() {
  try {
    if (!hasValidExtensionContext()) return;

    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      if (isExtensionContextInvalidatedError(event.reason)) {
        event.preventDefault();
      }
    };
    const onWindowError = (event: ErrorEvent) => {
      if (isExtensionContextInvalidatedError(event.error ?? event.message)) {
        event.preventDefault();
      }
    };
    window.addEventListener('unhandledrejection', onUnhandledRejection);
    window.addEventListener('error', onWindowError);

    if (location.hostname.toLowerCase() === 'chatgpt.com') {
      initializeChatGPT();
    }

    window.addEventListener('beforeunload', () => {
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
      window.removeEventListener('error', onWindowError);
      reactRoot?.unmount();
      reactRoot = null;
    });
  } catch (error) {
    if (isExtensionContextInvalidatedError(error)) return;
    console.error('[ChatGPT Ether] Fatal initialization error:', error);
  }
})();
