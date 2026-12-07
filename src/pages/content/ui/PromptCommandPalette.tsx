import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  chatgptAdapter,
  detectChatGPTSlashTrigger,
  insertPromptIntoChatGPTInput,
  isInsideChatGPTInput,
  seekAndScrollToTimelineNode,
  type ChatGPTSlashTrigger,
} from '@/core/adapters/chatgptAdapter';
import {
  deleteChatGPTPrompt,
  extractPromptVariables,
  interpolatePromptVariables,
  markChatGPTPromptUsed,
  saveChatGPTPrompt,
} from '@/core/services/ChatGPTPromptVaultService';
import {
  removeChatGPTStarredMessage,
  setPendingChatGPTLocate,
} from '@/core/services/ChatGPTStarredService';
import type { ChatGPTPromptVaultItem } from '@/core/types/prompt';
import type { ChatGPTStarredMessage } from '@/core/types/starred';
import type { ChatGPTTimelineNode } from '@/core/types/timeline';
import { useLanguage } from '@/contexts/LanguageContext';

export type CommandPaletteTab = 'prompts' | 'starred';

type PromptCommandPaletteProps = {
  open: boolean;
  initialTab?: CommandPaletteTab;
  prefillPromptContent?: string | null;
  slashEnabled: boolean;
  prompts: ChatGPTPromptVaultItem[];
  starredMessages: ChatGPTStarredMessage[];
  timelineNodes: ChatGPTTimelineNode[];
  onClose: () => void;
  onPromptsChanged: (next: ChatGPTPromptVaultItem[]) => void;
  onStarredChanged: (next: ChatGPTStarredMessage[]) => void;
  onNotify: (message: string) => void;
};

type DraftPrompt = {
  id?: string;
  title: string;
  content: string;
  tagsText: string;
  favorite: boolean;
};

const EMPTY_DRAFT: DraftPrompt = {
  title: '',
  content: '',
  tagsText: '',
  favorite: false,
};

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

function matchesPrompt(prompt: ChatGPTPromptVaultItem, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return `${prompt.title} ${prompt.content} ${prompt.tags.join(' ')}`.toLowerCase().includes(q);
}

export function PromptCommandPalette({
  open,
  initialTab = 'prompts',
  prefillPromptContent,
  slashEnabled,
  prompts,
  starredMessages,
  timelineNodes,
  onClose,
  onPromptsChanged,
  onStarredChanged,
  onNotify,
}: PromptCommandPaletteProps) {
  const { language, t } = useLanguage();
  const [tab, setTab] = useState<CommandPaletteTab>(initialTab);
  const [query, setQuery] = useState('');
  const [starredFilter, setStarredFilter] = useState<'all' | 'assistant' | 'user'>('all');
  const [showEditor, setShowEditor] = useState(false);
  const [draft, setDraft] = useState<DraftPrompt>(EMPTY_DRAFT);

  // Variable fill state
  const [pendingPrompt, setPendingPrompt] = useState<{
    prompt: ChatGPTPromptVaultItem;
    variables: string[];
    values: Record<string, string>;
    mode: 'append-or-cursor' | 'replace-slash';
    slashTriggerLength?: number;
  } | null>(null);

  // Inline Slash Menu state
  const [slashTrigger, setSlashTrigger] = useState<ChatGPTSlashTrigger | null>(null);
  const [slashDismissedText, setSlashDismissedText] = useState<string | null>(null);
  const [slashSelectedIndex, setSlashSelectedIndex] = useState(0);
  const [slashPosition, setSlashPosition] = useState<{ bottom: number; left: number } | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      if (prefillPromptContent) {
        setDraft({
          title: prefillPromptContent.slice(0, 32),
          content: prefillPromptContent,
          tagsText: '',
          favorite: false,
        });
        setShowEditor(true);
      } else {
        setShowEditor(false);
      }
      window.setTimeout(() => searchInputRef.current?.focus(), 40);
    } else {
      setPendingPrompt(null);
    }
  }, [initialTab, open, prefillPromptContent]);

  const slashMatches = useMemo(() => {
    if (!slashTrigger) return [];
    return prompts.filter((prompt) => matchesPrompt(prompt, slashTrigger.query)).slice(0, 8);
  }, [prompts, slashTrigger]);

  useEffect(() => {
    setSlashSelectedIndex(0);
  }, [slashTrigger?.query]);

  // Listen to ChatGPT composer input for "/" or "//" trigger
  useEffect(() => {
    if (!slashEnabled) {
      setSlashTrigger(null);
      return;
    }

    const updateSlashState = () => {
      const input = chatgptAdapter.getInputElement();
      if (!input || !isInsideChatGPTInput(document.activeElement)) {
        setSlashTrigger(null);
        return;
      }
      const detected = detectChatGPTSlashTrigger(input);
      if (!detected) {
        setSlashTrigger(null);
        setSlashDismissedText(null);
        return;
      }
      const signature = `${detected.mode}:${detected.query}`;
      if (slashDismissedText === signature) return;

      const rect = input.getBoundingClientRect();
      setSlashPosition({
        bottom: Math.max(84, window.innerHeight - rect.top + 10),
        left: Math.max(16, Math.min(window.innerWidth - 456, rect.left)),
      });
      setSlashTrigger(detected);
    };

    const handleInput = (event: Event) => {
      if (!isInsideChatGPTInput(event.target)) return;
      updateSlashState();
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (!isInsideChatGPTInput(event.target)) return;
      if (['ArrowUp', 'ArrowDown', 'Enter', 'Tab', 'Escape'].includes(event.key)) return;
      updateSlashState();
    };

    const handleBlur = () => {
      window.setTimeout(() => {
        if (!isInsideChatGPTInput(document.activeElement)) {
          setSlashTrigger(null);
        }
      }, 160);
    };

    document.addEventListener('input', handleInput, true);
    document.addEventListener('keyup', handleKeyUp, true);
    document.addEventListener('focusout', handleBlur, true);
    return () => {
      document.removeEventListener('input', handleInput, true);
      document.removeEventListener('keyup', handleKeyUp, true);
      document.removeEventListener('focusout', handleBlur, true);
    };
  }, [slashDismissedText, slashEnabled]);

  const executeInsert = useCallback(
    async (
      prompt: ChatGPTPromptVaultItem,
      mode: 'append-or-cursor' | 'replace-slash',
      slashTriggerLength?: number,
    ) => {
      const vars = extractPromptVariables(prompt.content);
      if (vars.length > 0) {
        const initialValues: Record<string, string> = {};
        for (const v of vars) initialValues[v] = '';
        setSlashTrigger(null);
        setPendingPrompt({ prompt, variables: vars, values: initialValues, mode, slashTriggerLength });
        return;
      }

      const result = insertPromptIntoChatGPTInput(prompt.content, { mode, slashTriggerLength });
      if (result.ok) {
        const updated = await markChatGPTPromptUsed(prompt.id);
        onPromptsChanged(updated);
        setSlashTrigger(null);
        onClose();
        onNotify(language === 'zh' ? '已插入提示词' : 'Prompt inserted');
      } else {
        onNotify(result.error || t('pvInsertFailed'));
      }
    },
    [language, onClose, onNotify, onPromptsChanged, t],
  );

  // Capture ArrowUp/Down/Enter/Tab/Escape when inline Slash Menu is visible
  useEffect(() => {
    if (!slashTrigger || slashMatches.length === 0) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing) return;
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        event.stopPropagation();
        setSlashSelectedIndex((prev) => (prev + 1) % slashMatches.length);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        event.stopPropagation();
        setSlashSelectedIndex((prev) => (prev - 1 + slashMatches.length) % slashMatches.length);
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        event.stopPropagation();
        const chosen = slashMatches[slashSelectedIndex] || slashMatches[0];
        if (chosen) {
          void executeInsert(chosen, 'replace-slash', slashTrigger.triggerLength);
        }
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setSlashDismissedText(`${slashTrigger.mode}:${slashTrigger.query}`);
        setSlashTrigger(null);
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [executeInsert, slashMatches, slashSelectedIndex, slashTrigger]);

  const filteredPrompts = useMemo(
    () => prompts.filter((prompt) => matchesPrompt(prompt, query)),
    [prompts, query],
  );

  const filteredStarred = useMemo(() => {
    const q = query.trim().toLowerCase();
    return starredMessages.filter((item) => {
      if (starredFilter !== 'all' && item.role !== starredFilter) return false;
      if (!q) return true;
      return `${item.conversationTitle} ${item.snippet}`.toLowerCase().includes(q);
    });
  }, [query, starredFilter, starredMessages]);

  const handleSaveDraft = async () => {
    if (!draft.content.trim()) {
      onNotify(t('pvContentRequired'));
      return;
    }
    const next = await saveChatGPTPrompt({
      id: draft.id,
      title: draft.title,
      content: draft.content,
      tags: parseTags(draft.tagsText),
      favorite: draft.favorite,
    });
    onPromptsChanged(next);
    setDraft(EMPTY_DRAFT);
    setShowEditor(false);
    onNotify(t('saved'));
  };

  const handleDeletePrompt = async (prompt: ChatGPTPromptVaultItem) => {
    if (!window.confirm(t('pvDeleteConfirm').replace('{title}', prompt.title))) return;
    const next = await deleteChatGPTPrompt(prompt.id);
    onPromptsChanged(next);
    onNotify(t('deleted'));
  };

  const handleConfirmVariables = async () => {
    if (!pendingPrompt) return;
    const finalContent = interpolatePromptVariables(
      pendingPrompt.prompt.content,
      pendingPrompt.values,
    );
    const result = insertPromptIntoChatGPTInput(finalContent, {
      mode: pendingPrompt.mode,
      slashTriggerLength: pendingPrompt.slashTriggerLength,
    });
    if (result.ok) {
      const updated = await markChatGPTPromptUsed(pendingPrompt.prompt.id);
      onPromptsChanged(updated);
      setPendingPrompt(null);
      onClose();
      onNotify(language === 'zh' ? '已插入提示词' : 'Prompt inserted');
    } else {
      onNotify(result.error || t('pvInsertFailed'));
    }
  };

  const handleJumpStarred = async (item: ChatGPTStarredMessage) => {
    const currentId = chatgptAdapter.getConversationId();
    if (currentId !== item.conversationId) {
      await setPendingChatGPTLocate({
        conversationId: item.conversationId,
        url: item.url,
        role: item.role,
        turnId: item.turnId,
        messageId: item.messageId,
        messageAnchor: item.messageAnchor,
        snippet: item.snippet,
        fingerprint: item.fingerprint,
      });
      onClose();
      location.assign(item.url);
      return;
    }

    onClose();
    const ok = await seekAndScrollToTimelineNode(
      {
        role: item.role,
        turnId: item.turnId,
        messageId: item.messageId,
        messageAnchor: item.messageAnchor,
        fingerprint: item.fingerprint,
        snippet: item.snippet,
      },
      timelineNodes,
      { highlightQuery: item.snippet },
    );
    if (!ok) {
      onNotify(t('starredLocateFailed'));
    }
  };

  const showModal = open || Boolean(pendingPrompt);

  return (
    <>
      {/* Inline Slash Menu above ChatGPT Composer */}
      {slashTrigger && slashMatches.length > 0 && slashPosition && !showModal && (
        <div
          className="ce-slash-menu"
          style={{ bottom: `${slashPosition.bottom}px`, left: `${slashPosition.left}px` }}
        >
          <div className="ce-slash-list">
            {slashMatches.map((prompt, index) => (
              <button
                key={prompt.id}
                type="button"
                className={`ce-slash-item ${index === slashSelectedIndex ? 'selected' : ''}`}
                onMouseEnter={() => setSlashSelectedIndex(index)}
                onMouseDown={(event) => {
                  event.preventDefault();
                  void executeInsert(prompt, 'replace-slash', slashTrigger.triggerLength);
                }}
              >
                <span className="ce-slash-item-title">
                  {prompt.favorite ? <span>★</span> : null}
                  <span>{prompt.title}</span>
                </span>
                <span className="ce-slash-item-preview">{prompt.content}</span>
              </button>
            ))}
          </div>
          <div className="ce-slash-foot">
            <span>
              {language === 'zh'
                ? '↑↓ 选择 · Enter 插入 · Esc 关闭'
                : '↑↓ Select · Enter Insert · Esc Close'}
            </span>
            <span>Alt+K</span>
          </div>
        </div>
      )}

      {/* Full Command Palette / Variable Fill Modal */}
      {showModal && (
        <div
          className="ce-modal-backdrop"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) {
              setPendingPrompt(null);
              onClose();
            }
          }}
        >
          <div
            className="ce-modal"
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation();
                setPendingPrompt(null);
                onClose();
              }
            }}
          >
            {pendingPrompt ? (
              <>
                <div className="ce-modal-header">
                  <span className="ce-card-title">
                    {language === 'zh' ? '填写提示词变量' : 'Fill prompt variables'} ·{' '}
                    {pendingPrompt.prompt.title}
                  </span>
                  <button
                    type="button"
                    className="ce-btn-icon"
                    onClick={() => setPendingPrompt(null)}
                  >
                    ×
                  </button>
                </div>
                <div className="ce-modal-body">
                  {pendingPrompt.variables.map((varName, idx) => (
                    <div key={varName} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <label style={{ fontSize: 12, fontWeight: 500 }}>{varName}</label>
                      <input
                        autoFocus={idx === 0}
                        className="ce-input"
                        value={pendingPrompt.values[varName] || ''}
                        onChange={(event) =>
                          setPendingPrompt((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  values: { ...prev.values, [varName]: event.target.value },
                                }
                              : null,
                          )
                        }
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            void handleConfirmVariables();
                          }
                        }}
                        placeholder={`{{${varName}}}`}
                      />
                    </div>
                  ))}
                  <div className="ce-actions">
                    <button
                      type="button"
                      className="ce-btn ce-btn-primary"
                      onClick={() => void handleConfirmVariables()}
                    >
                      {t('insert')}
                    </button>
                    <button
                      type="button"
                      className="ce-btn"
                      onClick={() => setPendingPrompt(null)}
                    >
                      {t('cancel')}
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="ce-modal-header">
                  <div className="ce-tabs">
                    <button
                      type="button"
                      className={`ce-tab ${tab === 'prompts' ? 'active' : ''}`}
                      onClick={() => setTab('prompts')}
                    >
                      {t('cgEntryPromptVault')} ({prompts.length})
                    </button>
                    <button
                      type="button"
                      className={`ce-tab ${tab === 'starred' ? 'active' : ''}`}
                      onClick={() => setTab('starred')}
                    >
                      {t('cgEntryStarred')} ({starredMessages.length})
                    </button>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {tab === 'prompts' && (
                      <button
                        type="button"
                        className="ce-btn ce-btn-primary"
                        onClick={() => {
                          setDraft(EMPTY_DRAFT);
                          setShowEditor((prev) => !prev);
                        }}
                      >
                        + {t('pvNewPrompt')}
                      </button>
                    )}
                    <button type="button" className="ce-btn-icon" onClick={onClose}>
                      ×
                    </button>
                  </div>
                </div>

                <div className="ce-modal-body">
                  <input
                    ref={searchInputRef}
                    type="search"
                    className="ce-input"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={
                      tab === 'prompts'
                        ? t('pvSearchPlaceholder')
                        : language === 'zh'
                          ? '搜索收藏的回答或提问...'
                          : 'Search starred answers or questions...'
                    }
                  />

                  {tab === 'prompts' ? (
                    <>
                      {showEditor && (
                        <div className="ce-form">
                          <input
                            className="ce-input"
                            value={draft.title}
                            onChange={(event) =>
                              setDraft((prev) => ({ ...prev, title: event.target.value }))
                            }
                            placeholder={t('pvTitlePlaceholder')}
                          />
                          <textarea
                            className="ce-textarea"
                            value={draft.content}
                            onChange={(event) =>
                              setDraft((prev) => ({ ...prev, content: event.target.value }))
                            }
                            placeholder={
                              language === 'zh'
                                ? '提示词内容（支持 {{变量名}} 模板占位符）'
                                : 'Prompt content (supports {{variable}} placeholders)'
                            }
                          />
                          <input
                            className="ce-input"
                            value={draft.tagsText}
                            onChange={(event) =>
                              setDraft((prev) => ({ ...prev, tagsText: event.target.value }))
                            }
                            placeholder={t('pvTagsPlaceholder')}
                          />
                          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                            <input
                              type="checkbox"
                              checked={draft.favorite}
                              onChange={(event) =>
                                setDraft((prev) => ({ ...prev, favorite: event.target.checked }))
                              }
                            />
                            {t('pvFavoritePinned')}
                          </label>
                          <div className="ce-actions">
                            <button
                              type="button"
                              className="ce-btn ce-btn-primary"
                              onClick={() => void handleSaveDraft()}
                            >
                              {t('save')}
                            </button>
                            <button
                              type="button"
                              className="ce-btn"
                              onClick={() => {
                                setDraft(EMPTY_DRAFT);
                                setShowEditor(false);
                              }}
                            >
                              {t('cancel')}
                            </button>
                          </div>
                        </div>
                      )}

                      {filteredPrompts.length === 0 ? (
                        <div className="ce-empty">{t('pvNoMatches')}</div>
                      ) : (
                        filteredPrompts.map((prompt) => (
                          <div key={prompt.id} className="ce-card">
                            <div className="ce-card-head">
                              <span className="ce-card-title">
                                {prompt.favorite ? <span>★</span> : null}
                                <span>{prompt.title}</span>
                              </span>
                            </div>
                            <p className="ce-card-preview">{prompt.content}</p>
                            {prompt.tags.length > 0 && (
                              <div className="ce-tags">
                                {prompt.tags.map((tag) => (
                                  <span key={tag} className="ce-tag">
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            )}
                            <div className="ce-actions">
                              <button
                                type="button"
                                className="ce-btn ce-btn-primary"
                                onClick={() => void executeInsert(prompt, 'append-or-cursor')}
                              >
                                {t('insert')}
                              </button>
                              <button
                                type="button"
                                className="ce-btn"
                                onClick={() => {
                                  void navigator.clipboard.writeText(prompt.content);
                                  onNotify(language === 'zh' ? '已复制' : 'Copied');
                                }}
                              >
                                {t('copy')}
                              </button>
                              <button
                                type="button"
                                className="ce-btn"
                                onClick={() => {
                                  setDraft({
                                    id: prompt.id,
                                    title: prompt.title,
                                    content: prompt.content,
                                    tagsText: prompt.tags.join(', '),
                                    favorite: prompt.favorite,
                                  });
                                  setShowEditor(true);
                                }}
                              >
                                {t('edit')}
                              </button>
                              <button
                                type="button"
                                className="ce-btn ce-btn-danger"
                                onClick={() => void handleDeletePrompt(prompt)}
                              >
                                {t('delete')}
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </>
                  ) : (
                    <>
                      <div className="ce-filter-row">
                        <button
                          type="button"
                          className={`ce-filter-chip ${starredFilter === 'all' ? 'active' : ''}`}
                          onClick={() => setStarredFilter('all')}
                        >
                          {language === 'zh' ? '全部' : 'All'}
                        </button>
                        <button
                          type="button"
                          className={`ce-filter-chip ${starredFilter === 'assistant' ? 'active' : ''}`}
                          onClick={() => setStarredFilter('assistant')}
                        >
                          {language === 'zh' ? 'AI 回答' : 'AI Answers'}
                        </button>
                        <button
                          type="button"
                          className={`ce-filter-chip ${starredFilter === 'user' ? 'active' : ''}`}
                          onClick={() => setStarredFilter('user')}
                        >
                          {language === 'zh' ? '我的提问' : 'My Questions'}
                        </button>
                      </div>

                      {filteredStarred.length === 0 ? (
                        <div className="ce-empty">{t('starredEmpty')}</div>
                      ) : (
                        filteredStarred.map((item) => (
                          <div key={item.id} className="ce-card">
                            <div className="ce-card-head">
                              <span className="ce-card-title">
                                <span className={`ce-role-pill ${item.role}`}>
                                  {item.role === 'assistant' ? 'AI' : language === 'zh' ? '我' : 'You'}
                                </span>
                                <span>{item.conversationTitle}</span>
                              </span>
                            </div>
                            <p className="ce-card-preview">{item.snippet}</p>
                            <div className="ce-actions">
                              <button
                                type="button"
                                className="ce-btn ce-btn-primary"
                                onClick={() => void handleJumpStarred(item)}
                              >
                                {t('starredOpenJump')}
                              </button>
                              <button
                                type="button"
                                className="ce-btn ce-btn-danger"
                                onClick={async () => {
                                  const next = await removeChatGPTStarredMessage(item.id);
                                  onStarredChanged(next);
                                  onNotify(t('starredRemoved'));
                                }}
                              >
                                {t('starredRemove')}
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
