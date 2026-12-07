import browser from 'webextension-polyfill';

import type { ChatGPTPromptVaultItem } from '@/core/types/prompt';
import type { ChatGPTStarredMessage } from '@/core/types/starred';
import type {
  ChatGPTSyncImportOptions,
  ChatGPTSyncImportResult,
  ChatGPTSyncPayload,
  ChatGPTSyncSettings,
} from '@/core/types/sync';

import {
  CHATGPT_PROMPT_VAULT_STORAGE_KEY,
  listChatGPTPrompts,
} from './ChatGPTPromptVaultService';
import {
  clampTimelineWidth,
  getChatGPTSettings,
  normalizeThemeMode,
  updateChatGPTSettings,
} from './ChatGPTSettingsService';
import {
  CHATGPT_STARRED_MESSAGES_STORAGE_KEY,
  MAX_STARRED_SNIPPET_LENGTH,
  listChatGPTStarredMessages,
} from './ChatGPTStarredService';

export const CHATGPT_SYNC_SCHEMA_VERSION = 1;
const CHATGPT_SYNC_SOURCE = 'chatgpt-ether';
export const CHATGPT_SYNC_BACKUP_STORAGE_KEY = 'chatgptEther.sync.localBackup';
export const CHATGPT_SCHEMA_VERSION_STORAGE_KEY = 'chatgptEther.schemaVersion';

const SUSPICIOUS_TRANSCRIPT_KEYS = new Set([
  'messages',
  'body',
  'rawConversation',
  'conversationJson',
  'mapping',
  'transcript',
  'chatBody',
  'fullText',
  'assistantReplies',
  'attachments',
  'images',
  'screenshots',
  'canvas',
  'factCheckFullText',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function numberOrNow(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : Date.now();
}

function stringValue(value: unknown, limit = 200): string {
  return typeof value === 'string' ? value.trim().slice(0, limit) : '';
}

function stringArray(value: unknown, limit = 40): string[] {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(
      value
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim().slice(0, limit))
        .filter(Boolean),
    ),
  );
}

function truncateSnippet(value: unknown): string {
  const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  return text.length > MAX_STARRED_SNIPPET_LENGTH
    ? `${text.slice(0, MAX_STARRED_SNIPPET_LENGTH - 3)}...`
    : text;
}

function sanitizePrompt(value: unknown): ChatGPTPromptVaultItem | null {
  if (!isRecord(value)) return null;
  const id = stringValue(value.id, 160);
  const title = stringValue(value.title, 120);
  const content = typeof value.content === 'string' ? value.content : '';
  if (!id || !title || !content) return null;

  return {
    id,
    title,
    content,
    tags: stringArray(value.tags),
    favorite: Boolean(value.favorite),
    usageCount:
      typeof value.usageCount === 'number' && Number.isFinite(value.usageCount) && value.usageCount > 0
        ? Math.round(value.usageCount)
        : undefined,
    lastUsedAt:
      typeof value.lastUsedAt === 'number' && Number.isFinite(value.lastUsedAt) && value.lastUsedAt > 0
        ? value.lastUsedAt
        : undefined,
    createdAt: numberOrNow(value.createdAt),
    updatedAt: numberOrNow(value.updatedAt),
  };
}

function sanitizeStarredMessage(value: unknown): ChatGPTStarredMessage | null {
  if (!isRecord(value)) return null;
  const id = stringValue(value.id, 200);
  const conversationId = stringValue(value.conversationId, 200);
  const conversationTitle = stringValue(value.conversationTitle, 240);
  const url = stringValue(value.url, 500);
  const messageAnchor = stringValue(value.messageAnchor, 300);
  const snippet = truncateSnippet(value.snippet);
  if (!id || !conversationId || !conversationTitle || !url || !messageAnchor || !snippet) {
    return null;
  }

  return {
    id,
    conversationId,
    conversationTitle,
    url,
    turnId: stringValue(value.turnId, 200) || undefined,
    messageId: stringValue(value.messageId, 200) || undefined,
    messageAnchor,
    role: value.role === 'assistant' ? 'assistant' : 'user',
    snippet,
    fingerprint: stringValue(value.fingerprint, 120) || undefined,
    createdAt: numberOrNow(value.createdAt),
    updatedAt: numberOrNow(value.updatedAt),
  };
}

function sanitizeSettings(value: unknown): ChatGPTSyncSettings {
  if (!isRecord(value)) return {};
  return {
    timelineVisible:
      typeof value.timelineVisible === 'boolean' ? value.timelineVisible : undefined,
    timelineWidth:
      typeof value.timelineWidth === 'number' && Number.isFinite(value.timelineWidth)
        ? clampTimelineWidth(value.timelineWidth)
        : undefined,
    timelinePinned:
      typeof value.timelinePinned === 'boolean' ? value.timelinePinned : undefined,
    quotaPillVisible:
      typeof value.quotaPillVisible === 'boolean' ? value.quotaPillVisible : undefined,
    slashTriggerEnabled:
      typeof value.slashTriggerEnabled === 'boolean' ? value.slashTriggerEnabled : undefined,
    hoverActionsEnabled:
      typeof value.hoverActionsEnabled === 'boolean' ? value.hoverActionsEnabled : undefined,
    themeMode:
      value.themeMode === 'auto' || value.themeMode === 'light' || value.themeMode === 'dark'
        ? normalizeThemeMode(value.themeMode)
        : undefined,
  };
}

function isPresent<T>(value: T | null | undefined): value is T {
  return value != null;
}

function mergeById<T>(
  localItems: T[],
  incomingItems: T[],
  getId: (item: T) => string,
  getUpdatedAt: (item: T) => number | undefined,
): T[] {
  const byId = new Map<string, T>();
  for (const item of localItems) byId.set(getId(item), item);
  for (const item of incomingItems) {
    const id = getId(item);
    const existing = byId.get(id);
    if (!existing || (getUpdatedAt(item) || 0) >= (getUpdatedAt(existing) || 0)) {
      byId.set(id, item);
    }
  }
  return Array.from(byId.values());
}

function hasSuspiciousTranscriptField(value: unknown, path = ''): string | null {
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      const found = hasSuspiciousTranscriptField(value[index], `${path}[${index}]`);
      if (found) return found;
    }
    return null;
  }

  if (!isRecord(value)) return null;
  for (const [key, child] of Object.entries(value)) {
    if (SUSPICIOUS_TRANSCRIPT_KEYS.has(key)) return path ? `${path}.${key}` : key;
    const found = hasSuspiciousTranscriptField(child, path ? `${path}.${key}` : key);
    if (found) return found;
  }
  return null;
}

function sanitizePayload(payload: ChatGPTSyncPayload): ChatGPTSyncPayload {
  const rawPrompts = Array.isArray(payload.data.prompts) ? payload.data.prompts : [];
  const rawStarred = Array.isArray(payload.data.starredMessages)
    ? payload.data.starredMessages
    : [];

  return {
    schemaVersion: payload.schemaVersion,
    exportedAt: payload.exportedAt,
    source: CHATGPT_SYNC_SOURCE,
    data: {
      prompts: rawPrompts.map(sanitizePrompt).filter(isPresent),
      folders: [],
      conversations: [],
      starredMessages: rawStarred.map(sanitizeStarredMessage).filter(isPresent),
      settings: sanitizeSettings(payload.data.settings),
      timeMetadata: {},
    },
  };
}

export function validateChatGPTSyncPayload(payload: unknown): payload is ChatGPTSyncPayload {
  if (!isRecord(payload)) throw new Error('同步数据格式无效。');
  if (typeof payload.schemaVersion !== 'number') throw new Error('缺少 schemaVersion。');
  if (payload.source !== CHATGPT_SYNC_SOURCE) {
    throw new Error('同步数据来源不正确。');
  }
  if (!isRecord(payload.data)) throw new Error('同步数据 data 不是对象。');

  const suspiciousField = hasSuspiciousTranscriptField(payload);
  if (suspiciousField) {
    throw new Error(`同步数据包含不允许的聊天正文字段：${suspiciousField}`);
  }

  return true;
}

export async function exportChatGPTSyncPayload(): Promise<ChatGPTSyncPayload> {
  const [prompts, starredMessages, settings] = await Promise.all([
    listChatGPTPrompts(),
    listChatGPTStarredMessages(),
    getChatGPTSettings(),
  ]);

  return {
    schemaVersion: CHATGPT_SYNC_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    source: CHATGPT_SYNC_SOURCE,
    data: {
      prompts,
      folders: [],
      conversations: [],
      starredMessages: starredMessages.map((message) => ({
        ...message,
        snippet: truncateSnippet(message.snippet),
      })),
      settings: {
        timelineVisible: settings.timelineVisible,
        timelineWidth: settings.timelineWidth,
        timelinePinned: settings.timelinePinned,
        quotaPillVisible: settings.quotaPillVisible,
        slashTriggerEnabled: settings.slashTriggerEnabled,
        hoverActionsEnabled: settings.hoverActionsEnabled,
        themeMode: settings.themeMode,
      },
      timeMetadata: {},
    },
  };
}

async function createLocalBackup(): Promise<string> {
  const backup = await exportChatGPTSyncPayload();
  const backupKey = `${CHATGPT_SYNC_BACKUP_STORAGE_KEY}.${Date.now()}`;
  await browser.storage.local.set({ [backupKey]: backup });
  return backupKey;
}

export async function importChatGPTSyncPayload(
  payload: unknown,
  options: ChatGPTSyncImportOptions,
): Promise<ChatGPTSyncImportResult> {
  validateChatGPTSyncPayload(payload);
  const sanitized = sanitizePayload(payload as ChatGPTSyncPayload);
  const mode = options.mode;
  const backupKey = mode === 'overwrite' ? await createLocalBackup() : undefined;

  const [localPrompts, localStarredMessages] = await Promise.all([
    listChatGPTPrompts(),
    listChatGPTStarredMessages(),
  ]);

  const nextPrompts =
    mode === 'overwrite'
      ? sanitized.data.prompts
      : mergeById(localPrompts, sanitized.data.prompts, (item) => item.id, (item) => item.updatedAt);
  const nextStarredMessages =
    mode === 'overwrite'
      ? sanitized.data.starredMessages
      : mergeById(
          localStarredMessages,
          sanitized.data.starredMessages,
          (item) => item.id,
          (item) => item.updatedAt,
        );

  await browser.storage.local.set({
    [CHATGPT_PROMPT_VAULT_STORAGE_KEY]: nextPrompts,
    [CHATGPT_STARRED_MESSAGES_STORAGE_KEY]: nextStarredMessages,
    [CHATGPT_SCHEMA_VERSION_STORAGE_KEY]: sanitized.schemaVersion,
  });

  await updateChatGPTSettings(sanitized.data.settings);

  return {
    ok: true,
    mode,
    backupKey,
    restoredCounts: {
      prompts: nextPrompts.length,
      starredMessages: nextStarredMessages.length,
    },
  };
}
