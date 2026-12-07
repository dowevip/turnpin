import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  exportChatGPTSyncPayload,
  importChatGPTSyncPayload,
  validateChatGPTSyncPayload,
} from '../ChatGPTSyncPayloadService';
import { saveChatGPTPrompt } from '../ChatGPTPromptVaultService';
import { toggleChatGPTStarredMessage } from '../ChatGPTStarredService';

const storageState: Record<string, unknown> = {};

vi.mock('webextension-polyfill', () => ({
  default: {
    storage: {
      local: {
        get: vi.fn(async (keys: string[]) => {
          const out: Record<string, unknown> = {};
          for (const key of keys) {
            if (key in storageState) out[key] = storageState[key];
          }
          return out;
        }),
        set: vi.fn(async (update: Record<string, unknown>) => {
          Object.assign(storageState, update);
        }),
        remove: vi.fn(async (key: string) => {
          delete storageState[key];
        }),
      },
    },
  },
}));

describe('ChatGPTSyncPayloadService', () => {
  beforeEach(() => {
    for (const key of Object.keys(storageState)) delete storageState[key];
  });

  it('exports prompts, user/assistant starred messages, and settings without transcript fields', async () => {
    await saveChatGPTPrompt({
      title: 'Explain simply',
      content: 'Explain {{topic}} clearly.',
      tags: ['study'],
      favorite: true,
    });
    await toggleChatGPTStarredMessage({
      conversationId: 'conv-1',
      conversationTitle: 'Physics',
      url: 'https://chatgpt.com/c/conv-1',
      messageId: 'msg-ai-1',
      messageAnchor: 'chatgpt-msg:assistant:msg-ai-1',
      role: 'assistant',
      snippet: 'Entropy measures the number of microstates.',
    });

    const payload = await exportChatGPTSyncPayload();
    expect(validateChatGPTSyncPayload(payload)).toBe(true);
    expect(payload.data.prompts).toHaveLength(1);
    expect(payload.data.starredMessages).toHaveLength(1);
    expect(payload.data.starredMessages[0].role).toBe('assistant');
  });

  it('rejects payloads containing forbidden transcript keys', () => {
    expect(() =>
      validateChatGPTSyncPayload({
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        source: 'chatgpt-ether',
        data: {
          prompts: [],
          starredMessages: [],
          settings: {},
          timeMetadata: {},
          messages: [{ text: 'leaked chat' }],
        },
      }),
    ).toThrow(/不允许/);
  });

  it('imports legacy v1 payloads containing folders/conversations gracefully', async () => {
    const legacyPayload = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      source: 'chatgpt-ether',
      data: {
        prompts: [
          {
            id: 'p1',
            title: 'Legacy Prompt',
            content: 'Hello',
            tags: [],
            favorite: false,
            createdAt: 1000,
            updatedAt: 2000,
          },
        ],
        folders: [{ id: 'f1', name: 'Old Folder' }],
        conversations: [{ conversationId: 'c1', title: 'Old Conv', url: 'https://chatgpt.com/c/c1' }],
        starredMessages: [
          {
            id: 's1',
            conversationId: 'c1',
            conversationTitle: 'Old Conv',
            url: 'https://chatgpt.com/c/c1',
            messageAnchor: 'chatgpt-msg:assistant:m1',
            role: 'assistant',
            snippet: 'Great AI answer',
            createdAt: 1000,
            updatedAt: 2000,
          },
        ],
        settings: { timelineVisible: true },
        timeMetadata: {},
      },
    };

    const result = await importChatGPTSyncPayload(legacyPayload, { mode: 'merge' });
    expect(result.ok).toBe(true);
    expect(result.restoredCounts).toEqual({ prompts: 1, starredMessages: 1 });
  });
});
