import React, { useEffect, useMemo, useRef, useState } from 'react';

import browser from 'webextension-polyfill';

import {
  buildChatGPTPromptExport,
  deleteChatGPTPrompt,
  extractPromptVariables,
  importChatGPTPromptsFromJson,
  interpolatePromptVariables,
  listChatGPTPrompts,
  markChatGPTPromptUsed,
  saveChatGPTPrompt,
} from '@/core/services/ChatGPTPromptVaultService';
import type { ChatGPTPromptVaultItem } from '@/core/types/prompt';
import { cn } from '@/lib/utils';
import { ActionBar, ListView, TextAreaField, TextField } from '@/ui/components';
import { uiTokens } from '@/ui/tokens';

import { Button } from '../../../components/ui/button';
import { useLanguage } from '../../../contexts/LanguageContext';

type PromptVaultPanelProps = {
  embedded?: boolean;
  mode?: 'quick-access' | 'manage';
};

type DraftState = {
  id?: string;
  title: string;
  content: string;
  tagsText: string;
  favorite: boolean;
};

const EMPTY_DRAFT: DraftState = {
  title: '',
  content: '',
  tagsText: '',
  favorite: false,
};

function toDraft(prompt: ChatGPTPromptVaultItem): DraftState {
  return {
    id: prompt.id,
    title: prompt.title,
    content: prompt.content,
    tagsText: prompt.tags.join(', '),
    favorite: prompt.favorite,
  };
}

function parseTags(tagsText: string): string[] {
  return Array.from(
    new Set(
      tagsText
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean),
    ),
  );
}

function matchesQuery(prompt: ChatGPTPromptVaultItem, query: string): boolean {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return true;

  return [prompt.title, prompt.content, ...prompt.tags]
    .join(' ')
    .toLowerCase()
    .includes(normalized);
}

async function insertPromptIntoActiveChatGPTTab(
  content: string,
  messages: {
    noCurrentTab: string;
    notChatGPTPage: string;
    contentScriptNoResponse: string;
    invalidInsertResult: string;
  },
): Promise<void> {
  const tabs = await browser.tabs.query({ active: true, currentWindow: true });
  const activeTab = tabs[0];
  const tabId = activeTab?.id;
  if (!tabId) throw new Error(messages.noCurrentTab);

  if (!activeTab.url?.startsWith('https://chatgpt.com/')) {
    throw new Error(messages.notChatGPTPage);
  }

  let response: { ok?: boolean; error?: string } | undefined;
  try {
    response = (await browser.tabs.sendMessage(tabId, {
      type: 'gv.chatgpt.insertPrompt',
      payload: { content },
    })) as { ok?: boolean; error?: string } | undefined;
  } catch {
    throw new Error(messages.contentScriptNoResponse);
  }

  if (!response?.ok) {
    throw new Error(response?.error || messages.invalidInsertResult);
  }
}

export function PromptVaultPanel({ embedded = true, mode = 'quick-access' }: PromptVaultPanelProps) {
  const { language, t } = useLanguage();
  const [prompts, setPrompts] = useState<ChatGPTPromptVaultItem[]>([]);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<DraftState>(EMPTY_DRAFT);
  const [showEditor, setShowEditor] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [variableFill, setVariableFill] = useState<{
    prompt: ChatGPTPromptVaultItem;
    variables: string[];
    values: Record<string, string>;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const managing = mode === 'manage';

  useEffect(() => {
    listChatGPTPrompts()
      .then((items) => {
        setPrompts(items);
        if (items.length === 0 && !managing) setShowEditor(true);
      })
      .catch(() => setMessage(t('pvLoadFailed')));
  }, [managing, t]);

  const filteredPrompts = useMemo(
    () => prompts.filter((prompt) => matchesQuery(prompt, query)),
    [prompts, query],
  );
  const noSavedPrompts = language === 'zh' ? '还没有提示词。' : 'No saved prompts yet.';

  const resetDraft = () => {
    setDraft(EMPTY_DRAFT);
    setIsEditing(false);
    setShowEditor(false);
  };

  const handleSave = async () => {
    if (!draft.content.trim()) {
      setMessage(t('pvContentRequired'));
      return;
    }

    try {
      const nextPrompts = await saveChatGPTPrompt({
        id: draft.id,
        title: draft.title,
        content: draft.content,
        tags: parseTags(draft.tagsText),
        favorite: draft.favorite,
      });
      setPrompts(nextPrompts);
      resetDraft();
      setMessage(t('saved'));
    } catch {
      setMessage(t('saveFailed'));
    }
  };

  const handleDelete = async (prompt: ChatGPTPromptVaultItem) => {
    if (!window.confirm(t('pvDeleteConfirm').replace('{title}', prompt.title))) return;

    try {
      const nextPrompts = await deleteChatGPTPrompt(prompt.id);
      setPrompts(nextPrompts);
      if (draft.id === prompt.id) resetDraft();
      setMessage(t('deleted'));
    } catch {
      setMessage(t('deleteFailed'));
    }
  };

  const doInsertText = async (promptId: string, finalContent: string) => {
    try {
      await insertPromptIntoActiveChatGPTTab(finalContent, {
        noCurrentTab: t('pvNoCurrentTab'),
        notChatGPTPage: t('pvNotChatGPTPage'),
        contentScriptNoResponse: t('pvContentScriptNoResponse'),
        invalidInsertResult: t('pvInvalidInsertResult'),
      });
      const updated = await markChatGPTPromptUsed(promptId);
      setPrompts(updated);
      setVariableFill(null);
      setMessage(t('pvInsertSuccess'));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t('pvInsertFailed'));
    }
  };

  const handleInsert = async (prompt: ChatGPTPromptVaultItem) => {
    const vars = extractPromptVariables(prompt.content);
    if (vars.length > 0) {
      const values: Record<string, string> = {};
      for (const v of vars) values[v] = '';
      setVariableFill({ prompt, variables: vars, values });
      return;
    }
    await doInsertText(prompt.id, prompt.content);
  };

  const handleExport = () => {
    const payload = buildChatGPTPromptExport(prompts);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `chatgpt-ether-prompts-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setMessage(t('pvExported'));
  };

  const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const nextPrompts = await importChatGPTPromptsFromJson(text);
      setPrompts(nextPrompts);
      setMessage(t('pvImported'));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t('pvImportFailed'));
    }
  };

  return (
    <div className={cn('space-y-3', !embedded && 'p-1')}>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <TextField
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('pvSearchPlaceholder')}
          />
        </div>
        {(!managing || !showEditor) && (
          <Button
            type="button"
            size="sm"
            onClick={() => {
              if (showEditor && !isEditing) {
                setShowEditor(false);
              } else {
                setDraft(EMPTY_DRAFT);
                setIsEditing(false);
                setShowEditor(true);
              }
            }}
          >
            {showEditor && !isEditing ? t('cancel') : `+ ${t('pvNewPrompt')}`}
          </Button>
        )}
      </div>

      {variableFill && (
        <div className="space-y-2 rounded-xl border border-border bg-secondary/50 p-3">
          <p className="text-xs font-semibold">
            {language === 'zh' ? '填写变量' : 'Fill variables'} · {variableFill.prompt.title}
          </p>
          {variableFill.variables.map((varName, idx) => (
            <TextField
              key={varName}
              autoFocus={idx === 0}
              value={variableFill.values[varName] || ''}
              onChange={(event) =>
                setVariableFill((prev) =>
                  prev
                    ? { ...prev, values: { ...prev.values, [varName]: event.target.value } }
                    : null,
                )
              }
              placeholder={`{{${varName}}}`}
            />
          ))}
          <ActionBar
            actions={[
              {
                id: 'confirm',
                label: t('insert'),
                tone: 'primary',
                onClick: () =>
                  void doInsertText(
                    variableFill.prompt.id,
                    interpolatePromptVariables(variableFill.prompt.content, variableFill.values),
                  ),
              },
              {
                id: 'cancel',
                label: t('cancel'),
                tone: 'secondary',
                onClick: () => setVariableFill(null),
              },
            ]}
          />
        </div>
      )}

      {showEditor && (
        <div className="space-y-2 rounded-xl border border-border bg-secondary/40 p-3">
          <p className="text-xs font-semibold">
            {isEditing ? t('pvEditPrompt') : t('pvNewPrompt')}
          </p>
          <TextField
            value={draft.title}
            onChange={(event) => setDraft((prev) => ({ ...prev, title: event.target.value }))}
            placeholder={t('pvTitlePlaceholder')}
          />
          <TextAreaField
            value={draft.content}
            onChange={(event) => setDraft((prev) => ({ ...prev, content: event.target.value }))}
            placeholder={t('pvContentPlaceholder')}
            rows={4}
          />
          <TextField
            value={draft.tagsText}
            onChange={(event) => setDraft((prev) => ({ ...prev, tagsText: event.target.value }))}
            placeholder={t('pvTagsPlaceholder')}
          />
          <label className={cn('flex items-center gap-2', uiTokens.typography.caption)}>
            <input
              type="checkbox"
              checked={draft.favorite}
              onChange={(event) => setDraft((prev) => ({ ...prev, favorite: event.target.checked }))}
            />
            {t('pvFavoritePinned')}
          </label>
          <ActionBar
            actions={[
              { id: 'save', label: t('save'), tone: 'primary', onClick: () => void handleSave() },
              { id: 'cancel', label: t('cancel'), tone: 'secondary', onClick: resetDraft },
            ]}
          />
        </div>
      )}

      {message && (
        <p className={cn(uiTokens.color.textMuted, uiTokens.typography.caption)}>{message}</p>
      )}

      <ListView
        emptyText={managing && prompts.length === 0 ? noSavedPrompts : t('pvNoMatches')}
        items={filteredPrompts.map((prompt) => ({
          id: prompt.id,
          title: `${prompt.favorite ? '★ ' : ''}${prompt.title}`,
          subtitle: <span className="line-clamp-2">{prompt.content}</span>,
          body:
            prompt.tags.length > 0 ? (
              <div className="flex flex-wrap gap-1">
                {prompt.tags.map((tag) => (
                  <span
                    key={tag}
                    className={cn(
                      uiTokens.color.surfaceMuted,
                      uiTokens.radius.control,
                      'px-1.5 py-0.5 text-[11px]',
                    )}
                  >
                    {tag}
                  </span>
                ))}
              </div>
            ) : null,
          actions: [
            ...(!managing
              ? [
                  {
                    id: 'insert',
                    label: t('insert'),
                    tone: 'primary' as const,
                    onClick: () => void handleInsert(prompt),
                  },
                ]
              : []),
            {
              id: 'copy',
              label: t('copy'),
              tone: 'secondary',
              onClick: () => {
                void navigator.clipboard.writeText(prompt.content);
                setMessage(language === 'zh' ? '已复制。' : 'Copied.');
              },
            },
            {
              id: 'edit',
              label: t('edit'),
              tone: 'secondary',
              onClick: () => {
                setDraft(toDraft(prompt));
                setIsEditing(true);
                setShowEditor(true);
              },
            },
            {
              id: 'delete',
              label: t('delete'),
              tone: 'danger',
              onClick: () => void handleDelete(prompt),
            },
          ],
        }))}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2">
        <span className="text-[11px] text-muted-foreground">
          {language === 'zh' ? '输入框敲 // 或按 Alt+K 速搜' : 'Type // in chat or press Alt+K'}
        </span>
        <div className="flex gap-1.5">
          <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={handleExport}>
            {t('pvExportJson')}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={() => fileInputRef.current?.click()}
          >
            {t('pvImportJson')}
          </Button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(event) => void handleImportFile(event)}
        />
      </div>
    </div>
  );
}
