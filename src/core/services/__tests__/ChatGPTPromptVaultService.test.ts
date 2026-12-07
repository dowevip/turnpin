import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  buildChatGPTPromptExport,
  deleteChatGPTPrompt,
  extractPromptVariables,
  importChatGPTPromptsFromJson,
  interpolatePromptVariables,
  markChatGPTPromptUsed,
  saveChatGPTPrompt,
} from '../ChatGPTPromptVaultService';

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
      },
    },
  },
}));

describe('ChatGPTPromptVaultService', () => {
  beforeEach(() => {
    for (const key of Object.keys(storageState)) delete storageState[key];
  });

  it('extracts and interpolates {{variable}} placeholders', () => {
    const template = 'Translate to {{ language }}:\n{{text}}\nKeep tone {{ language }}.';
    expect(extractPromptVariables(template)).toEqual(['language', 'text']);
    expect(
      interpolatePromptVariables(template, { language: 'English', text: '你好世界' }),
    ).toBe('Translate to English:\n你好世界\nKeep tone English.');
  });

  it('supports CRUD, usage tracking, and JSON export/import', async () => {
    const saved = await saveChatGPTPrompt({
      title: 'Code Review',
      content: 'Review {{code}} for edge cases',
      tags: ['dev', 'review'],
      favorite: true,
    });
    expect(saved).toHaveLength(1);

    const used = await markChatGPTPromptUsed(saved[0].id);
    expect(used[0].usageCount).toBe(1);
    expect(used[0].lastUsedAt).toBeTypeOf('number');

    const exported = JSON.stringify(buildChatGPTPromptExport(used));
    const afterDelete = await deleteChatGPTPrompt(saved[0].id);
    expect(afterDelete).toHaveLength(0);

    const reimported = await importChatGPTPromptsFromJson(exported);
    expect(reimported).toHaveLength(1);
    expect(reimported[0].title).toBe('Code Review');
  });
});
