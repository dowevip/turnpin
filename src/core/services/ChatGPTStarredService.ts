import browser from 'webextension-polyfill';

import type {
  ChatGPTPendingLocateTarget,
  ChatGPTStarredMessage,
  ChatGPTStarredMessageInput,
  ChatGPTStarredMessageRole,
} from '@/core/types/starred';

export const CHATGPT_STARRED_MESSAGES_STORAGE_KEY = 'chatgptEther.starredMessages';
export const CHATGPT_PENDING_LOCATE_STORAGE_KEY = 'chatgptEther.pendingLocate';
export const MAX_STARRED_SNIPPET_LENGTH = 280;
const PENDING_LOCATE_TTL_MS = 45_000;

function now(): number {
  return Date.now();
}

function createId(): string {
  const random =
    globalThis.crypto && 'randomUUID' in globalThis.crypto
      ? globalThis.crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `cgv_starred_${random}`;
}

function normalizeRole(value: unknown): ChatGPTStarredMessageRole {
  return value === 'assistant' ? 'assistant' : 'user';
}

function normalizeSnippet(snippet: string): string {
  const normalized = String(snippet || '')
    .replace(/\s+/g, ' ')
    .trim();
  return normalized.length > MAX_STARRED_SNIPPET_LENGTH
    ? `${normalized.slice(0, MAX_STARRED_SNIPPET_LENGTH - 3)}...`
    : normalized;
}

function isStarredMessageLike(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  const validRole =
    record.role === undefined || record.role === 'user' || record.role === 'assistant';
  return (
    typeof record.id === 'string' &&
    typeof record.conversationId === 'string' &&
    typeof record.conversationTitle === 'string' &&
    typeof record.url === 'string' &&
    typeof record.messageAnchor === 'string' &&
    validRole &&
    typeof record.snippet === 'string'
  );
}

function matchesMessage(item: ChatGPTStarredMessage, input: ChatGPTStarredMessageInput): boolean {
  if (item.conversationId !== input.conversationId) return false;
  if (item.role !== normalizeRole(input.role)) return false;
  if (input.messageId && item.messageId === input.messageId) return true;
  if (input.turnId && item.turnId === input.turnId) return true;
  if (input.messageAnchor && item.messageAnchor === input.messageAnchor) return true;
  if (input.fingerprint && item.fingerprint === input.fingerprint) return true;
  return false;
}

function sortStarredMessages(items: ChatGPTStarredMessage[]): ChatGPTStarredMessage[] {
  return [...items].sort((left, right) => right.createdAt - left.createdAt);
}

export async function listChatGPTStarredMessages(): Promise<ChatGPTStarredMessage[]> {
  const result = await browser.storage.local.get([CHATGPT_STARRED_MESSAGES_STORAGE_KEY]);
  const raw = result[CHATGPT_STARRED_MESSAGES_STORAGE_KEY];
  if (!Array.isArray(raw)) return [];

  const messages = sortStarredMessages(
    raw.filter(isStarredMessageLike).map((record) => ({
      id: String(record.id),
      conversationId: String(record.conversationId),
      conversationTitle: String(record.conversationTitle),
      url: String(record.url),
      turnId: typeof record.turnId === 'string' ? record.turnId : undefined,
      messageId: typeof record.messageId === 'string' ? record.messageId : undefined,
      messageAnchor: String(record.messageAnchor),
      role: normalizeRole(record.role),
      snippet: normalizeSnippet(String(record.snippet)),
      fingerprint: typeof record.fingerprint === 'string' ? record.fingerprint : undefined,
      createdAt: typeof record.createdAt === 'number' ? record.createdAt : now(),
      updatedAt: typeof record.updatedAt === 'number' ? record.updatedAt : now(),
    })),
  );
  return messages;
}

export async function toggleChatGPTStarredMessage(
  input: ChatGPTStarredMessageInput,
): Promise<{ starred: boolean; messages: ChatGPTStarredMessage[] }> {
  const messages = await listChatGPTStarredMessages();
  const normalizedRole = normalizeRole(input.role);
  const normalizedInput: ChatGPTStarredMessageInput = {
    ...input,
    role: normalizedRole,
  };
  const existing = messages.find((item) => matchesMessage(item, normalizedInput));

  if (existing) {
    const nextMessages = messages.filter((item) => item.id !== existing.id);
    await browser.storage.local.set({ [CHATGPT_STARRED_MESSAGES_STORAGE_KEY]: nextMessages });
    return { starred: false, messages: nextMessages };
  }

  const timestamp = now();
  const nextMessage: ChatGPTStarredMessage = {
    id: createId(),
    conversationId: normalizedInput.conversationId,
    conversationTitle: normalizedInput.conversationTitle.trim() || 'Untitled conversation',
    url: normalizedInput.url,
    turnId: normalizedInput.turnId,
    messageId: normalizedInput.messageId,
    messageAnchor: normalizedInput.messageAnchor,
    role: normalizedRole,
    snippet: normalizeSnippet(normalizedInput.snippet),
    fingerprint: normalizedInput.fingerprint,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  const nextMessages = sortStarredMessages([nextMessage, ...messages]);
  await browser.storage.local.set({ [CHATGPT_STARRED_MESSAGES_STORAGE_KEY]: nextMessages });
  return { starred: true, messages: nextMessages };
}

export async function removeChatGPTStarredMessage(id: string): Promise<ChatGPTStarredMessage[]> {
  const messages = await listChatGPTStarredMessages();
  const nextMessages = messages.filter((item) => item.id !== id);
  await browser.storage.local.set({ [CHATGPT_STARRED_MESSAGES_STORAGE_KEY]: nextMessages });
  return nextMessages;
}

export async function setPendingChatGPTLocate(
  target: Omit<ChatGPTPendingLocateTarget, 'expiresAt'> & { expiresAt?: number },
): Promise<ChatGPTPendingLocateTarget> {
  const payload: ChatGPTPendingLocateTarget = {
    ...target,
    role: normalizeRole(target.role),
    expiresAt: target.expiresAt ?? now() + PENDING_LOCATE_TTL_MS,
  };
  await browser.storage.local.set({ [CHATGPT_PENDING_LOCATE_STORAGE_KEY]: payload });
  return payload;
}

export async function consumePendingChatGPTLocate(
  conversationId: string | null,
  nowMs = now(),
): Promise<ChatGPTPendingLocateTarget | null> {
  if (!conversationId) return null;
  const result = await browser.storage.local.get([CHATGPT_PENDING_LOCATE_STORAGE_KEY]);
  const raw = result[CHATGPT_PENDING_LOCATE_STORAGE_KEY] as
    | Partial<ChatGPTPendingLocateTarget>
    | undefined;
  if (!raw || typeof raw !== 'object') return null;

  if (typeof raw.expiresAt !== 'number' || raw.expiresAt <= nowMs) {
    await browser.storage.local.remove(CHATGPT_PENDING_LOCATE_STORAGE_KEY);
    return null;
  }

  if (raw.conversationId !== conversationId) return null;

  await browser.storage.local.remove(CHATGPT_PENDING_LOCATE_STORAGE_KEY);
  return {
    conversationId: raw.conversationId,
    url: typeof raw.url === 'string' ? raw.url : '',
    role: normalizeRole(raw.role),
    turnId: typeof raw.turnId === 'string' ? raw.turnId : undefined,
    messageId: typeof raw.messageId === 'string' ? raw.messageId : undefined,
    messageAnchor: typeof raw.messageAnchor === 'string' ? raw.messageAnchor : '',
    snippet: typeof raw.snippet === 'string' ? raw.snippet : undefined,
    fingerprint: typeof raw.fingerprint === 'string' ? raw.fingerprint : undefined,
    expiresAt: raw.expiresAt,
  };
}
