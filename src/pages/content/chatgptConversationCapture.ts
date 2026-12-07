import { chatgptAdapter } from '@/core/adapters/chatgptAdapter';
import {
  recordLocalMessageSent,
  saveChatGPTQuotaAlert,
  saveChatGPTQuotaFromWham,
} from '@/core/services/ChatGPTQuotaService';
import type { ChatGPTTimelineNode } from '@/core/types/timeline';

type CapturedPayload = {
  conversationId: string | null;
  url: string;
  nodes: Array<{
    conversationId: string | null;
    turnId?: string;
    messageId?: string;
    parentId?: string | null;
    role: 'user' | 'assistant';
    summary: string;
    searchText?: string;
    fingerprint: string;
    createdAt?: number | null;
    order: number;
  }>;
};

const CHATGPT_CAPTURE_SOURCE = 'chatgpt-ether';
const MAX_SUMMARY_LENGTH = 96;

let currentConversationId: string | null = null;
let capturedNodes: ChatGPTTimelineNode[] = [];
let listenerStarted = false;

function getConversationIdFromUrl(url = location.href): string | null {
  const match = url.match(/\/c\/([^/?#]+)/);
  return match?.[1] || null;
}

function summarize(text: string): string {
  const normalized = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  return normalized.length > MAX_SUMMARY_LENGTH
    ? `${normalized.slice(0, MAX_SUMMARY_LENGTH - 3)}...`
    : normalized;
}

function normalizeConversationState(): void {
  const nextConversationId = getConversationIdFromUrl();
  if (nextConversationId === currentConversationId) return;
  currentConversationId = nextConversationId;
  capturedNodes = [];
}

function toTimelineNodes(payload: CapturedPayload): ChatGPTTimelineNode[] {
  const sorted = [...payload.nodes].sort((left, right) => {
    const leftTime = typeof left.createdAt === 'number' ? left.createdAt : Number.POSITIVE_INFINITY;
    const rightTime =
      typeof right.createdAt === 'number' ? right.createdAt : Number.POSITIVE_INFINITY;
    if (leftTime !== rightTime) return leftTime - rightTime;
    return left.order - right.order;
  });

  const roleCounts = { user: 0, assistant: 0 };
  return sorted.map((node, index) => {
    roleCounts[node.role] += 1;
    return {
      index: index + 1,
      roleIndex: roleCounts[node.role],
      role: node.role,
      summary: node.summary,
      snippet: node.summary,
      searchText: node.searchText || node.summary,
      turnId: node.turnId || node.messageId,
      messageAnchor: `chatgpt-captured:${node.role}:${node.messageId || 'no-message-id'}:${node.fingerprint}`,
      messageId: node.messageId,
      parentId: node.parentId ?? null,
      createdAt: node.createdAt ?? null,
      fingerprint: node.fingerprint,
      source: 'captured' as const,
    };
  });
}

export function startChatGPTConversationCapture(): void {
  if (listenerStarted) return;
  listenerStarted = true;
  currentConversationId = getConversationIdFromUrl();

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const data = event.data as {
      type?: string;
      source?: string;
      payload?: unknown;
    };
    if (data?.source !== CHATGPT_CAPTURE_SOURCE) return;

    if (data.type === 'cg-voyager-chatgpt-conversation-captured' && data.payload) {
      const payload = data.payload as CapturedPayload;
      normalizeConversationState();
      const payloadConversationId =
        payload.conversationId || getConversationIdFromUrl(payload.url);
      if (
        payloadConversationId &&
        currentConversationId &&
        payloadConversationId !== currentConversationId
      ) {
        return;
      }

      const nextNodes = toTimelineNodes(payload);
      if (nextNodes.length === 0) return;
      capturedNodes = nextNodes;
      window.dispatchEvent(new CustomEvent('ce-conversation-captured'));
      return;
    }

    if (data.type === 'cg-voyager-chatgpt-quota-captured' && data.payload) {
      const quotaPayload = data.payload as { kind?: 'wham' | 'message_cap'; data?: unknown };
      const persist =
        quotaPayload.kind === 'wham'
          ? saveChatGPTQuotaFromWham(quotaPayload.data)
          : saveChatGPTQuotaAlert(quotaPayload.data);
      void persist.then(() => {
        window.dispatchEvent(new CustomEvent('ce-quota-updated'));
      });
      return;
    }

    if (data.type === 'cg-voyager-chatgpt-message-sent' && data.payload) {
      const sentPayload = data.payload as { model?: string; timestamp?: number };
      void recordLocalMessageSent(sentPayload.model, sentPayload.timestamp).then(() => {
        window.dispatchEvent(new CustomEvent('ce-quota-updated'));
      });
      return;
    }

    if (data.type === 'cg-voyager-chatgpt-url-changed') {
      normalizeConversationState();
      window.dispatchEvent(new CustomEvent('ce-url-changed'));
    }
  });
}

export function requestCurrentChatGPTConversationCapture(force = false): void {
  window.postMessage(
    {
      type: 'cg-voyager-chatgpt-fetch-current-conversation',
      source: CHATGPT_CAPTURE_SOURCE,
      payload: { force },
    },
    window.location.origin,
  );
}

export function requestChatGPTQuotaRefresh(force = false): void {
  window.postMessage(
    {
      type: 'cg-voyager-chatgpt-fetch-quota',
      source: CHATGPT_CAPTURE_SOURCE,
      payload: { force },
    },
    window.location.origin,
  );
}

export function getCapturedChatGPTTimelineNodes(): ChatGPTTimelineNode[] {
  normalizeConversationState();
  return capturedNodes;
}

export function hasCapturedChatGPTConversationData(): boolean {
  normalizeConversationState();
  return capturedNodes.length > 0;
}

/**
 * Merges full captured conversation nodes with any live DOM turns that haven't been
 * committed to the backend snapshot yet (e.g. a brand-new message currently streaming).
 */
export function getMergedChatGPTTimelineNodes(): ChatGPTTimelineNode[] {
  normalizeConversationState();
  const domNodes = chatgptAdapter.getMessageNodes();

  if (capturedNodes.length === 0) {
    const roleCounts = { user: 0, assistant: 0 };
    return domNodes.map((node, index) => {
      roleCounts[node.role] += 1;
      const typed = node as typeof node & {
        turnId?: string;
        messageId?: string;
        fingerprint?: string;
        normalizedText?: string;
      };
      return {
        index: index + 1,
        roleIndex: roleCounts[node.role],
        role: node.role,
        summary: summarize(node.snippet),
        snippet: node.snippet,
        searchText: typed.normalizedText || node.snippet,
        turnId: typed.turnId,
        messageId: typed.messageId,
        messageAnchor: node.anchor,
        fingerprint: typed.fingerprint,
        source: 'dom' as const,
      };
    });
  }

  const knownMessageIds = new Set(
    capturedNodes.map((node) => node.messageId).filter((id): id is string => Boolean(id)),
  );
  const knownTurnIds = new Set(
    capturedNodes.flatMap((node) => (node.turnId ? [`${node.role}:${node.turnId}`] : [])),
  );
  const knownFingerprints = new Set(
    capturedNodes.map((node) => `${node.role}:${node.fingerprint || ''}`),
  );

  const appended: ChatGPTTimelineNode[] = [];
  for (const domNode of domNodes) {
    const typed = domNode as typeof domNode & {
      turnId?: string;
      messageId?: string;
      fingerprint?: string;
      normalizedText?: string;
    };
    const alreadyCaptured =
      (typed.messageId && knownMessageIds.has(typed.messageId)) ||
      (typed.turnId && knownTurnIds.has(`${domNode.role}:${typed.turnId}`)) ||
      (typed.fingerprint && knownFingerprints.has(`${domNode.role}:${typed.fingerprint}`));
    if (alreadyCaptured) continue;

    appended.push({
      index: capturedNodes.length + appended.length + 1,
      role: domNode.role,
      summary: summarize(domNode.snippet),
      snippet: domNode.snippet,
      searchText: typed.normalizedText || domNode.snippet,
      turnId: typed.turnId,
      messageId: typed.messageId,
      messageAnchor: domNode.anchor,
      fingerprint: typed.fingerprint,
      source: 'dom' as const,
    });
  }

  if (appended.length === 0) return capturedNodes;

  const combined = [...capturedNodes, ...appended];
  const roleCounts = { user: 0, assistant: 0 };
  return combined.map((node, index) => {
    roleCounts[node.role] += 1;
    return {
      ...node,
      index: index + 1,
      roleIndex: roleCounts[node.role],
    };
  });
}
