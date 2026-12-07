import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  consumePendingChatGPTLocate,
  listChatGPTStarredMessages,
  setPendingChatGPTLocate,
  toggleChatGPTStarredMessage,
} from '../ChatGPTStarredService';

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

describe('ChatGPTStarredService', () => {
  beforeEach(() => {
    for (const key of Object.keys(storageState)) delete storageState[key];
  });

  it('stars and unstars both user questions and assistant answers with 280-char snippets', async () => {
    const longAnswer = 'A'.repeat(320);

    const starredAi = await toggleChatGPTStarredMessage({
      conversationId: 'conv-1',
      conversationTitle: 'Architecture Review',
      url: 'https://chatgpt.com/c/conv-1',
      messageId: 'msg-ai-1',
      messageAnchor: 'chatgpt-msg:assistant:msg-ai-1',
      role: 'assistant',
      snippet: longAnswer,
    });

    expect(starredAi.starred).toBe(true);
    expect(starredAi.messages).toHaveLength(1);
    expect(starredAi.messages[0].role).toBe('assistant');
    expect(starredAi.messages[0].snippet.length).toBe(280);

    const starredUser = await toggleChatGPTStarredMessage({
      conversationId: 'conv-1',
      conversationTitle: 'Architecture Review',
      url: 'https://chatgpt.com/c/conv-1',
      messageId: 'msg-user-1',
      messageAnchor: 'chatgpt-msg:user:msg-user-1',
      role: 'user',
      snippet: 'How should I design the Shadow DOM?',
    });

    expect(starredUser.starred).toBe(true);
    expect(starredUser.messages).toHaveLength(2);

    const unstarredAi = await toggleChatGPTStarredMessage({
      conversationId: 'conv-1',
      conversationTitle: 'Architecture Review',
      url: 'https://chatgpt.com/c/conv-1',
      messageId: 'msg-ai-1',
      messageAnchor: 'chatgpt-msg:assistant:msg-ai-1',
      role: 'assistant',
      snippet: longAnswer,
    });

    expect(unstarredAi.starred).toBe(false);
    expect(await listChatGPTStarredMessages()).toHaveLength(1);
  });

  it('stores and consumes pending cross-conversation locate targets once', async () => {
    const now = 1_780_000_000_000;
    await setPendingChatGPTLocate({
      conversationId: 'conv-42',
      url: 'https://chatgpt.com/c/conv-42',
      role: 'assistant',
      messageId: 'msg-99',
      messageAnchor: 'chatgpt-msg:assistant:msg-99',
      snippet: 'Exact answer snippet',
      expiresAt: now + 30_000,
    });

    expect(await consumePendingChatGPTLocate('conv-other', now)).toBeNull();
    const consumed = await consumePendingChatGPTLocate('conv-42', now + 5_000);
    expect(consumed?.messageId).toBe('msg-99');
    expect(consumed?.role).toBe('assistant');
    expect(await consumePendingChatGPTLocate('conv-42', now + 6_000)).toBeNull();
  });
});
