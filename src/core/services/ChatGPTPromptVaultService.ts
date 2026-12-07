import browser from 'webextension-polyfill';

import type { ChatGPTPromptVaultExport, ChatGPTPromptVaultItem } from '@/core/types/prompt';

export const CHATGPT_PROMPT_VAULT_STORAGE_KEY = 'chatgptEther.prompts';

const PROMPT_VARIABLE_PATTERN = /\{\{\s*([^{}\n]{1,40}?)\s*\}\}/g;

type PromptInput = {
  id?: string;
  title: string;
  content: string;
  tags: string[];
  favorite: boolean;
};

function now(): number {
  return Date.now();
}

function normalizeTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];

  return Array.from(
    new Set(
      tags
        .map((tag) => String(tag || '').trim())
        .filter(Boolean)
        .map((tag) => tag.slice(0, 40)),
    ),
  );
}

function createId(): string {
  const random =
    globalThis.crypto && 'randomUUID' in globalThis.crypto
      ? globalThis.crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `cgv_prompt_${random}`;
}

function isPromptLike(value: unknown): value is Partial<ChatGPTPromptVaultItem> {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return typeof record.title === 'string' && typeof record.content === 'string';
}

function sanitizePrompt(
  value: Partial<ChatGPTPromptVaultItem>,
  fallbackId?: string,
): ChatGPTPromptVaultItem {
  const timestamp = now();
  const createdAt = typeof value.createdAt === 'number' ? value.createdAt : timestamp;
  const updatedAt = typeof value.updatedAt === 'number' ? value.updatedAt : timestamp;
  const usageCount =
    typeof value.usageCount === 'number' && Number.isFinite(value.usageCount) && value.usageCount > 0
      ? Math.round(value.usageCount)
      : undefined;
  const lastUsedAt =
    typeof value.lastUsedAt === 'number' && Number.isFinite(value.lastUsedAt) && value.lastUsedAt > 0
      ? value.lastUsedAt
      : undefined;

  return {
    id:
      typeof value.id === 'string' && value.id.trim() ? value.id.trim() : fallbackId || createId(),
    title:
      String(value.title || '')
        .trim()
        .slice(0, 120) || 'Untitled prompt',
    content: String(value.content || ''),
    tags: normalizeTags(value.tags),
    favorite: Boolean(value.favorite),
    usageCount,
    lastUsedAt,
    createdAt,
    updatedAt,
  };
}

function sortPrompts(prompts: ChatGPTPromptVaultItem[]): ChatGPTPromptVaultItem[] {
  return [...prompts].sort((left, right) => {
    if (left.favorite !== right.favorite) return left.favorite ? -1 : 1;
    const leftRecency = Math.max(left.lastUsedAt ?? 0, left.updatedAt);
    const rightRecency = Math.max(right.lastUsedAt ?? 0, right.updatedAt);
    return rightRecency - leftRecency;
  });
}

export function extractPromptVariables(content: string): string[] {
  const variables: string[] = [];
  const seen = new Set<string>();
  const text = String(content || '');

  for (const match of text.matchAll(PROMPT_VARIABLE_PATTERN)) {
    const name = match[1]?.trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    variables.push(name);
  }

  return variables;
}

export function interpolatePromptVariables(
  content: string,
  values: Record<string, string>,
): string {
  return String(content || '').replace(PROMPT_VARIABLE_PATTERN, (_full, rawName: string) => {
    const key = rawName.trim();
    return Object.prototype.hasOwnProperty.call(values, key) ? (values[key] ?? '') : '';
  });
}

export async function listChatGPTPrompts(): Promise<ChatGPTPromptVaultItem[]> {
  const result = await browser.storage.local.get([CHATGPT_PROMPT_VAULT_STORAGE_KEY]);
  const raw = result[CHATGPT_PROMPT_VAULT_STORAGE_KEY];
  if (!Array.isArray(raw)) return [];

  return sortPrompts(raw.filter(isPromptLike).map((item) => sanitizePrompt(item)));
}

export async function saveChatGPTPrompt(input: PromptInput): Promise<ChatGPTPromptVaultItem[]> {
  const prompts = await listChatGPTPrompts();
  const timestamp = now();
  const existing = input.id ? prompts.find((prompt) => prompt.id === input.id) : undefined;
  const nextPrompt: ChatGPTPromptVaultItem = {
    id: existing?.id || input.id || createId(),
    title: input.title.trim().slice(0, 120) || 'Untitled prompt',
    content: input.content,
    tags: normalizeTags(input.tags),
    favorite: input.favorite,
    usageCount: existing?.usageCount,
    lastUsedAt: existing?.lastUsedAt,
    createdAt: existing?.createdAt || timestamp,
    updatedAt: timestamp,
  };
  const nextPrompts = existing
    ? prompts.map((prompt) => (prompt.id === existing.id ? nextPrompt : prompt))
    : [nextPrompt, ...prompts];

  const sorted = sortPrompts(nextPrompts);
  await browser.storage.local.set({ [CHATGPT_PROMPT_VAULT_STORAGE_KEY]: sorted });
  return sorted;
}

export async function markChatGPTPromptUsed(id: string): Promise<ChatGPTPromptVaultItem[]> {
  const prompts = await listChatGPTPrompts();
  const timestamp = now();
  const nextPrompts = prompts.map((prompt) =>
    prompt.id === id
      ? {
          ...prompt,
          usageCount: (prompt.usageCount ?? 0) + 1,
          lastUsedAt: timestamp,
        }
      : prompt,
  );
  const sorted = sortPrompts(nextPrompts);
  await browser.storage.local.set({ [CHATGPT_PROMPT_VAULT_STORAGE_KEY]: sorted });
  return sorted;
}

export async function deleteChatGPTPrompt(id: string): Promise<ChatGPTPromptVaultItem[]> {
  const prompts = await listChatGPTPrompts();
  const nextPrompts = prompts.filter((prompt) => prompt.id !== id);
  await browser.storage.local.set({ [CHATGPT_PROMPT_VAULT_STORAGE_KEY]: nextPrompts });
  return nextPrompts;
}

export function buildChatGPTPromptExport(
  prompts: ChatGPTPromptVaultItem[],
): ChatGPTPromptVaultExport {
  return {
    format: 'chatgpt-ether.prompt-vault.v1',
    exportedAt: new Date().toISOString(),
    prompts: sortPrompts(prompts),
  };
}

export async function importChatGPTPromptsFromJson(
  jsonText: string,
): Promise<ChatGPTPromptVaultItem[]> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('Invalid JSON file.');
  }

  const promptList = Array.isArray(parsed)
    ? parsed
    : Array.isArray((parsed as Record<string, unknown>)?.prompts)
      ? ((parsed as Record<string, unknown>).prompts as unknown[])
      : null;

  if (!promptList) {
    throw new Error('Prompt list not found.');
  }

  const existing = await listChatGPTPrompts();
  const usedIds = new Set(existing.map((prompt) => prompt.id));
  const imported: ChatGPTPromptVaultItem[] = [];

  for (const item of promptList) {
    if (!isPromptLike(item)) continue;
    const prompt = sanitizePrompt(item);
    if (usedIds.has(prompt.id)) {
      prompt.id = createId();
    }
    prompt.updatedAt = now();
    usedIds.add(prompt.id);
    imported.push(prompt);
  }

  if (imported.length === 0) {
    throw new Error('No valid prompts found.');
  }

  const nextPrompts = sortPrompts([...imported, ...existing]);
  await browser.storage.local.set({ [CHATGPT_PROMPT_VAULT_STORAGE_KEY]: nextPrompts });
  return nextPrompts;
}
