import type { ChatGPTTimelineNode } from '@/core/types/timeline';
import { hashString } from '@/core/utils/hash';

import type { ConversationInfo, MessageNodeRef, MessageRole, PageAdapter } from './types';

const CHATGPT_HOSTS = new Set(['chatgpt.com']);

const CHATGPT_TITLE_SELECTORS = [
  '[data-testid="conversation-title"]',
  '[aria-label="Conversation title"]',
  '[data-testid="chat-title"]',
];

const CHATGPT_INPUT_SELECTORS = [
  '#prompt-textarea[contenteditable="true"]',
  'div.ProseMirror[contenteditable="true"]',
  '[contenteditable="true"][data-testid="prompt-textarea"]',
  'textarea#prompt-textarea',
  'textarea[data-testid="prompt-textarea"]',
  'textarea[placeholder*="Message"]',
  '[role="textbox"][contenteditable="true"]',
  '[contenteditable="true"].ProseMirror',
  'div[contenteditable="true"]',
  '[role="textbox"]',
];

const CHATGPT_MESSAGE_ANCHOR_ATTR = 'data-cg-voyager-anchor';
const CHATGPT_TURN_ID_ATTR = 'data-cg-voyager-turn-id';
const CHATGPT_MESSAGE_ID_ATTR = 'data-cg-voyager-message-id';
const CHATGPT_MESSAGE_FINGERPRINT_ATTR = 'data-cg-voyager-fingerprint';
const CHATGPT_MESSAGE_ROLE_ATTR = 'data-cg-voyager-role';
const CHATGPT_SEARCH_UNIT_SELECTOR = '[data-chatgpt-search-unit-key]';
const CHATGPT_SEARCH_TURN_SELECTOR = '[data-content-search-turn-key]';
const CHATGPT_TRANSCRIPT_SELECTOR = '[data-app-action-timeline-scroll]';
const HIGHLIGHT_CLASS = 'ce-target-highlight';
const REGISTRY_CACHE_TTL_MS = 80;
const SEEK_CHECK_INTERVAL_MS = 130;
const SEEK_STALL_TIMEOUT_MS = 3500;

type ChatGPTInsertMethod = 'textarea' | 'contenteditable' | 'fallback';

export type ChatGPTInsertPromptMode = 'append-or-cursor' | 'replace-slash' | 'replace-all';

export type ChatGPTInsertPromptOptions = {
  mode?: ChatGPTInsertPromptMode;
  slashTriggerLength?: number;
};

export type ChatGPTInsertPromptResult = {
  ok: boolean;
  method?: ChatGPTInsertMethod;
  message?: string;
  error?: string;
  debug?: {
    url: string;
    candidateCount: number;
    activeElement: string | null;
    inputTag?: string;
    inputId?: string;
    inputRole?: string | null;
    inputContentEditable?: string;
    contentLength: number;
  };
};

export type ChatGPTSlashTrigger = {
  query: string;
  triggerLength: number;
  mode: 'leading' | 'double-slash';
};

export type ChatGPTTimelineTarget = {
  role?: MessageRole;
  index?: number;
  domIndexGlobal?: number;
  roleIndex?: number;
  turnId?: string;
  messageAnchor?: string;
  messageId?: string;
  fingerprint?: string;
  summary?: string;
  snippet?: string;
  searchText?: string;
};

export type ChatGPTDomMessageIndexEntry = {
  element: HTMLElement;
  turnElement: HTMLElement;
  role: MessageRole;
  turnId?: string;
  anchor: string;
  messageId?: string;
  allMessageIds: string[];
  fingerprint: string;
  index: number;
  roleIndex: number;
  domIndexGlobal: number;
  normalizedText: string;
  snippet: string;
};

export type ChatGPTScrollContainerInfo = {
  element: HTMLElement;
  debug: {
    tagName: string;
    className: string;
    scrollTop: number;
    scrollHeight: number;
    clientHeight: number;
  };
};

export type ChatGPTLocateMethod =
  | 'messageId'
  | 'turnId'
  | 'anchor'
  | 'fingerprint'
  | 'text';

export type ChatGPTMessageLocateRequest = {
  role?: MessageRole;
  turnId?: string;
  messageId?: string;
  anchor?: string;
  messageAnchor?: string;
  fingerprint?: string;
  snippet?: string;
  summary?: string;
  searchText?: string;
  index?: number;
};

export type ChatGPTMessageLocateResult = {
  ok: boolean;
  reason: string;
  targetElement?: HTMLElement;
  method?: ChatGPTLocateMethod;
  ambiguous?: boolean;
  debug: {
    domIndexCount: number;
    matchedCount: number;
    hasTurnId: boolean;
    hasMessageId: boolean;
    hasAnchor: boolean;
    hasFingerprint: boolean;
    hasSnippet: boolean;
  };
};

type MessageRegistryCache = {
  createdAt: number;
  url: string;
  entries: ChatGPTDomMessageIndexEntry[];
};

let messageRegistryCache: MessageRegistryCache | null = null;

function getCurrentUrl(): string {
  return typeof location === 'undefined' ? '' : location.href;
}

function getCurrentHostname(): string {
  return typeof location === 'undefined' ? '' : location.hostname.toLowerCase();
}

function getSafeDocument(): Document | null {
  return typeof document === 'undefined' ? null : document;
}

function cssEscape(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/["\\]/g, '\\$&');
}

function normalizeMessageText(text: string | null | undefined): string {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeSnippet(text: string | null | undefined, limit = 280): string {
  const normalized = normalizeMessageText(text);
  return normalized.length > limit ? `${normalized.slice(0, limit - 3)}...` : normalized;
}

function classNameSummary(element: Element | null): string {
  if (!element || typeof element.className !== 'string') return '';
  return element.className.trim().split(/\s+/).slice(0, 4).join(' ');
}

function extractConversationIdFromChatGPTUrl(input: string): string | null {
  try {
    const url = new URL(input);
    const match = url.pathname.match(/\/c\/([^/?#]+)/);
    return match?.[1] || null;
  } catch {
    const match = String(input || '').match(/\/c\/([^/?#]+)/);
    return match?.[1] || null;
  }
}

function stripChatGPTTitleSuffix(title: string): string {
  return title
    .replace(/\s*[-|]\s*ChatGPT\s*$/i, '')
    .replace(/^ChatGPT\s*[-|]\s*/i, '')
    .trim();
}

function isUsableConversationTitle(title: string): boolean {
  const normalized = title.trim().toLowerCase();
  if (!normalized) return false;
  return !['chatgpt', 'chattrail', 'chatgpt ether', 'chatgpt voyager'].includes(normalized);
}

function queryFirst(selectors: string[]): HTMLElement | null {
  const doc = getSafeDocument();
  if (!doc) return null;

  for (const selector of selectors) {
    try {
      const found = doc.querySelector<HTMLElement>(selector);
      if (found) return found;
    } catch {
      // Ignore unsupported selector
    }
  }
  return null;
}

function describeElement(element: Element | null): string | null {
  if (!element) return null;
  const id = element.id ? `#${element.id}` : '';
  const className =
    typeof element.className === 'string' && element.className.trim()
      ? `.${element.className.trim().split(/\s+/).slice(0, 3).join('.')}`
      : '';
  return `${element.tagName.toLowerCase()}${id}${className}`;
}

function uniqueElements(elements: HTMLElement[]): HTMLElement[] {
  return Array.from(new Set(elements));
}

function getInputCandidates(): HTMLElement[] {
  const doc = getSafeDocument();
  if (!doc) return [];

  const candidates: HTMLElement[] = [];
  for (const selector of CHATGPT_INPUT_SELECTORS) {
    try {
      candidates.push(...Array.from(doc.querySelectorAll<HTMLElement>(selector)));
    } catch {
      // Ignore invalid selector
    }
  }

  return uniqueElements(candidates).filter((element) => {
    const style = window.getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    const rect = element.getBoundingClientRect();
    // In jsdom rect is 0x0, so allow if not hidden and connected when running in test environment
    const isJsdom = typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent);
    if (!isJsdom && (rect.width === 0 || rect.height === 0)) return false;

    if (element instanceof HTMLTextAreaElement) return !element.disabled && !element.readOnly;
    if (element.isContentEditable || element.getAttribute('contenteditable') === 'true') {
      return element.getAttribute('aria-disabled') !== 'true';
    }
    return false;
  });
}

function buildInsertDebug(
  content: string,
  input?: HTMLElement | null,
): ChatGPTInsertPromptResult['debug'] {
  return {
    url: getCurrentUrl(),
    candidateCount: getInputCandidates().length,
    activeElement: describeElement(getSafeDocument()?.activeElement ?? null),
    inputTag: input?.tagName.toLowerCase(),
    inputId: input?.id,
    inputRole: input?.getAttribute('role'),
    inputContentEditable: input?.getAttribute('contenteditable') ?? undefined,
    contentLength: content.length,
  };
}

function dispatchInputEvents(element: HTMLElement, content: string): void {
  const inputEvents: Array<Event | InputEvent> = [];

  try {
    inputEvents.push(
      new InputEvent('input', {
        bubbles: true,
        cancelable: true,
        data: content,
        inputType: 'insertText',
      }),
    );
  } catch {
    inputEvents.push(new Event('input', { bubbles: true, cancelable: true }));
  }

  inputEvents.push(new Event('change', { bubbles: true, cancelable: true }));

  for (const event of inputEvents) {
    try {
      element.dispatchEvent(event);
    } catch {
      // Ignore dispatch errors
    }
  }
}

function setTextAreaValue(element: HTMLTextAreaElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
  if (setter) {
    setter.call(element, value);
  } else {
    element.value = value;
  }
}

export function getChatGPTInputText(
  input: HTMLElement | null = chatgptAdapter.getInputElement(),
): string {
  if (!input) return '';
  if (input instanceof HTMLTextAreaElement) return input.value;
  const raw = input.innerText ?? input.textContent ?? '';
  // ProseMirror empty editor often contains a single trailing newline from <p><br></p>
  return raw === '\n' ? '' : raw;
}

export function isInsideChatGPTInput(target: EventTarget | null): boolean {
  const input = chatgptAdapter.getInputElement();
  return Boolean(input && target instanceof Node && (input === target || input.contains(target)));
}

function getTextBeforeCursor(input: HTMLElement): string | null {
  if (input instanceof HTMLTextAreaElement) {
    const start = input.selectionStart ?? input.value.length;
    return input.value.slice(0, start);
  }

  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || !selection.anchorNode) {
    return getChatGPTInputText(input);
  }
  if (!input.contains(selection.anchorNode)) {
    return null;
  }

  try {
    const range = document.createRange();
    range.setStart(input, 0);
    range.setEnd(selection.anchorNode, selection.anchorOffset);
    return range.toString();
  } catch {
    return getChatGPTInputText(input);
  }
}

export function detectChatGPTSlashTrigger(
  input: HTMLElement | null = chatgptAdapter.getInputElement(),
): ChatGPTSlashTrigger | null {
  if (!input) return null;
  const beforeCursor = getTextBeforeCursor(input);
  if (beforeCursor === null) return null;

  const fullText = getChatGPTInputText(input);
  const trimmedFull = fullText.replace(/\r?\n$/, '');
  const trimmedBefore = beforeCursor.replace(/\r?\n$/, '');

  // Leading single slash when the editor only contains "/query"
  const leadingMatch = trimmedBefore.match(/^\/([^\s/]{0,40})$/);
  if (leadingMatch && trimmedBefore === trimmedFull) {
    return {
      query: leadingMatch[1] || '',
      triggerLength: trimmedBefore.length,
      mode: 'leading',
    };
  }

  // Mid-text double slash "//query" preceded by start-of-string or whitespace (never matches https://)
  const doubleSlashMatch = beforeCursor.match(/(?:^|\s)(\/\/([^\s/]{0,40}))$/);
  if (doubleSlashMatch) {
    const query = doubleSlashMatch[2] || '';
    return {
      query,
      triggerLength: query.length + 2,
      mode: 'double-slash',
    };
  }

  return null;
}

function tryExecInsertText(content: string): boolean {
  try {
    return typeof document.execCommand === 'function'
      ? document.execCommand('insertText', false, content)
      : false;
  } catch {
    return false;
  }
}

function selectTrailingCharsInContentEditable(input: HTMLElement, count: number): boolean {
  if (count <= 0) return false;
  const selection = window.getSelection();
  if (!selection) return false;

  if (
    selection.rangeCount > 0 &&
    selection.anchorNode &&
    input.contains(selection.anchorNode) &&
    selection.anchorNode.nodeType === Node.TEXT_NODE
  ) {
    const textNode = selection.anchorNode as Text;
    const endOffset = selection.anchorOffset;
    if (endOffset >= count) {
      const range = document.createRange();
      range.setStart(textNode, endOffset - count);
      range.setEnd(textNode, endOffset);
      selection.removeAllRanges();
      selection.addRange(range);
      return true;
    }
  }

  // Fallback: locate the last text node inside input
  const walker = document.createTreeWalker(input, NodeFilter.SHOW_TEXT);
  let lastTextNode: Text | null = null;
  while (walker.nextNode()) {
    lastTextNode = walker.currentNode as Text;
  }
  if (lastTextNode && lastTextNode.data.length >= count) {
    const end = lastTextNode.data.length;
    const range = document.createRange();
    range.setStart(lastTextNode, end - count);
    range.setEnd(lastTextNode, end);
    selection.removeAllRanges();
    selection.addRange(range);
    return true;
  }

  return false;
}

function insertIntoContentEditableFallback(
  input: HTMLElement,
  content: string,
  mode: ChatGPTInsertPromptMode,
  slashTriggerLength: number,
): void {
  const existing = getChatGPTInputText(input);
  if (mode === 'replace-all' || !existing.trim()) {
    input.textContent = content;
    return;
  }

  if (mode === 'replace-slash' && slashTriggerLength > 0) {
    const selection = window.getSelection();
    if (selectTrailingCharsInContentEditable(input, slashTriggerLength) && selection?.rangeCount) {
      const range = selection.getRangeAt(0);
      range.deleteContents();
      const textNode = document.createTextNode(content);
      range.insertNode(textNode);
      range.setStartAfter(textNode);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
      return;
    }
    const base = existing.slice(0, Math.max(0, existing.length - slashTriggerLength));
    input.textContent = `${base}${content}`;
    return;
  }

  // append-or-cursor fallback without wiping existing draft
  const separator = existing.endsWith('\n') || existing.endsWith(' ') ? '' : '\n\n';
  input.textContent = `${existing}${separator}${content}`;
}

export function insertPromptIntoChatGPTInput(
  content: string,
  options: ChatGPTInsertPromptOptions = {},
): ChatGPTInsertPromptResult {
  const mode = options.mode ?? 'append-or-cursor';
  const slashTriggerLength = options.slashTriggerLength ?? 0;

  if (!chatgptAdapter.isSupportedPage()) {
    return {
      ok: false,
      error: '当前页面不是 ChatGPT。',
      debug: buildInsertDebug(content),
    };
  }

  const input = chatgptAdapter.getInputElement();
  if (!input) {
    return {
      ok: false,
      error: '没有找到 ChatGPT 输入框。',
      debug: buildInsertDebug(content),
    };
  }

  const wasFocused = document.activeElement === input || input.contains(document.activeElement);
  const existingText = getChatGPTInputText(input);
  const hasExistingText = existingText.trim().length > 0;

  if (input instanceof HTMLTextAreaElement) {
    input.focus();
    const start = wasFocused ? (input.selectionStart ?? existingText.length) : existingText.length;
    const end = wasFocused ? (input.selectionEnd ?? existingText.length) : existingText.length;
    let nextValue: string;
    let nextCursor: number;

    if (mode === 'replace-all' || !hasExistingText) {
      nextValue = content;
      nextCursor = content.length;
    } else if (mode === 'replace-slash' && slashTriggerLength > 0) {
      const replaceStart = Math.max(0, start - slashTriggerLength);
      nextValue = `${existingText.slice(0, replaceStart)}${content}${existingText.slice(end)}`;
      nextCursor = replaceStart + content.length;
    } else if (wasFocused) {
      nextValue = `${existingText.slice(0, start)}${content}${existingText.slice(end)}`;
      nextCursor = start + content.length;
    } else {
      const sep = existingText.endsWith('\n') ? '' : '\n\n';
      nextValue = `${existingText}${sep}${content}`;
      nextCursor = nextValue.length;
    }

    setTextAreaValue(input, nextValue);
    input.setSelectionRange(nextCursor, nextCursor);
    dispatchInputEvents(input, content);

    return {
      ok: true,
      method: 'textarea',
      message: 'Text inserted into textarea.',
      debug: buildInsertDebug(content, input),
    };
  }

  if (input.isContentEditable || input.getAttribute('contenteditable') === 'true') {
    let method: ChatGPTInsertMethod = 'contenteditable';
    input.focus();

    const selection = window.getSelection();
    const selectionInsideInput = Boolean(
      selection &&
        selection.rangeCount > 0 &&
        selection.anchorNode &&
        input.contains(selection.anchorNode),
    );

    let inserted = false;
    try {
      if (mode === 'replace-all' || !hasExistingText) {
        const range = document.createRange();
        range.selectNodeContents(input);
        selection?.removeAllRanges();
        selection?.addRange(range);
        inserted = tryExecInsertText(content);
      } else if (mode === 'replace-slash' && slashTriggerLength > 0) {
        if (slashTriggerLength >= existingText.trim().length) {
          const range = document.createRange();
          range.selectNodeContents(input);
          selection?.removeAllRanges();
          selection?.addRange(range);
          inserted = tryExecInsertText(content);
        } else if (selectTrailingCharsInContentEditable(input, slashTriggerLength)) {
          inserted = tryExecInsertText(content);
        }
      } else if (selectionInsideInput) {
        inserted = tryExecInsertText(content);
      } else {
        const range = document.createRange();
        range.selectNodeContents(input);
        range.collapse(false);
        selection?.removeAllRanges();
        selection?.addRange(range);
        const sep = existingText.endsWith('\n') ? '' : '\n\n';
        inserted = tryExecInsertText(`${sep}${content}`);
      }
    } catch {
      inserted = false;
    }

    if (!inserted) {
      method = 'fallback';
      insertIntoContentEditableFallback(input, content, mode, slashTriggerLength);
    }

    dispatchInputEvents(input, content);
    return {
      ok: true,
      method,
      message: 'Text inserted into contenteditable input.',
      debug: buildInsertDebug(content, input),
    };
  }

  return {
    ok: false,
    error: 'ChatGPT 输入框暂不支持写入。',
    debug: buildInsertDebug(content, input),
  };
}

function closestTurnContainer(element: HTMLElement): HTMLElement {
  return (
    element.closest<HTMLElement>(CHATGPT_SEARCH_TURN_SELECTOR) ||
    element.closest<HTMLElement>('[data-turn][data-turn-id]') ||
    element.closest<HTMLElement>('article[data-testid^="conversation-turn-"]') ||
    element.closest<HTMLElement>('[data-testid^="conversation-turn-"]') ||
    element.closest<HTMLElement>('article') ||
    element
  );
}

function getTurnIdFromElement(element: HTMLElement): string | undefined {
  return (
    element.closest('[data-turn-id]')?.getAttribute('data-turn-id') ||
    element.closest(CHATGPT_SEARCH_TURN_SELECTOR)?.getAttribute('data-content-search-turn-key') ||
    undefined
  );
}

function getSearchMessageIds(element: HTMLElement): string[] {
  return (element.getAttribute('data-chatgpt-search-message-ids') || '')
    .split(/\s+/)
    .filter(Boolean);
}

function getAllMessageIdsInElement(element: HTMLElement): string[] {
  const ids: string[] = [];
  const ownId = element.getAttribute('data-message-id');
  if (ownId) ids.push(ownId);
  for (const child of Array.from(element.querySelectorAll<HTMLElement>('[data-message-id]'))) {
    const id = child.getAttribute('data-message-id');
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

function getMessageIdFromElement(element: HTMLElement): string | undefined {
  const own =
    element.getAttribute('data-message-id') || element.getAttribute(CHATGPT_MESSAGE_ID_ATTR);
  if (own) return own;

  if (element.matches(CHATGPT_SEARCH_UNIT_SELECTOR)) {
    return (
      element.querySelector('[data-response-body]')?.getAttribute('data-response-body') ||
      getSearchMessageIds(element)[0]
    );
  }

  const all = getAllMessageIdsInElement(element);
  // In multi-message assistant turns (thinking + reply), the final visible reply is usually last
  return all[all.length - 1] || getTurnIdFromElement(element) || undefined;
}

function getRoleFromElement(element: HTMLElement): MessageRole | null {
  const searchRole = element.getAttribute('data-chatgpt-search-unit-key')?.split(':').at(-1);
  if (searchRole === 'user' || searchRole === 'assistant') return searchRole;

  const authorRole =
    element.getAttribute('data-message-author-role') ||
    element.closest<HTMLElement>('[data-message-author-role]')?.getAttribute('data-message-author-role');
  if (authorRole === 'user') return 'user';
  if (authorRole === 'assistant') return 'assistant';

  const turnRole =
    element.getAttribute('data-turn') ||
    element.closest<HTMLElement>('[data-turn]')?.getAttribute('data-turn');
  if (turnRole === 'user') return 'user';
  if (turnRole === 'assistant') return 'assistant';

  const childAuthor = element
    .querySelector<HTMLElement>('[data-message-author-role]')
    ?.getAttribute('data-message-author-role');
  if (childAuthor === 'user') return 'user';
  if (childAuthor === 'assistant') return 'assistant';

  return null;
}

function extractCleanText(element: HTMLElement, role: MessageRole): string {
  if (role === 'user') {
    return normalizeMessageText(
      (element.querySelector('[data-user-message-bubble]') || element).textContent,
    );
  }

  const response = element.querySelector('[data-response-body]') || element;
  const clone = response.cloneNode(true) as HTMLElement;
  for (const removable of Array.from(
    clone.querySelectorAll(
      [
        'button',
        'svg',
        'script',
        'style',
        '[hidden]',
        '[aria-hidden="true"]',
        '[role="toolbar"]',
        'h4[data-conversation-role]',
      ].join(','),
    ),
  )) {
    removable.remove();
  }

  const preferred = Array.from(
    clone.querySelectorAll<HTMLElement>('.markdown, .prose, [data-message-author-role="assistant"]'),
  )
    .map((node) => normalizeMessageText(node.textContent))
    .filter(Boolean)
    .sort((left, right) => right.length - left.length)[0];

  const text = normalizeMessageText(preferred || clone.textContent)
    .replace(/^已思考\s*\d+\s*秒\s*/i, '')
    .replace(/^思考中[。.．…\s]*/i, '')
    .replace(/^thought for \d+\s*(?:s|sec|seconds?)\s*/i, '')
    .trim();

  return text;
}

export function fingerprintText(text: string): string {
  const normalized = normalizeMessageText(text).slice(0, 160).toLowerCase();
  let hash = 2166136261;
  for (let index = 0; index < normalized.length; index += 1) {
    hash ^= normalized.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function sortByDocumentPosition<T extends { element: HTMLElement }>(items: T[]): T[] {
  return [...items].sort((left, right) => {
    if (left.element === right.element) return 0;
    const position = left.element.compareDocumentPosition(right.element);
    return position & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
  });
}

function isRendered(element: HTMLElement): boolean {
  return (
    element.isConnected && !element.closest('[hidden]') && (element.checkVisibility?.() ?? true)
  );
}

function collectDomMessageElements(): Array<{
  element: HTMLElement;
  turnElement: HTMLElement;
  role: MessageRole;
}> {
  const doc = getSafeDocument();
  if (!doc) return [];

  const result: Array<{ element: HTMLElement; turnElement: HTMLElement; role: MessageRole }> = [];
  const seenElements = new Set<HTMLElement>();
  const coveredTurns = new Set<HTMLElement>();

  const authorNodes = Array.from(
    doc.querySelectorAll<HTMLElement>(
      `${CHATGPT_SEARCH_UNIT_SELECTOR}, [data-message-author-role="user"], [data-message-author-role="assistant"]`,
    ),
  );

  for (const el of authorNodes) {
    const searchUnit = el.closest(CHATGPT_SEARCH_UNIT_SELECTOR);
    if ((searchUnit && searchUnit !== el) || !isRendered(el)) continue;
    const role = getRoleFromElement(el);
    if (!role) continue;
    const turnElement = closestTurnContainer(el);
    seenElements.add(el);
    coveredTurns.add(turnElement);
    result.push({ element: el, turnElement, role });
  }

  // 2. Fallback: turns without inner [data-message-author-role]
  const fallbackTurns = Array.from(
    doc.querySelectorAll<HTMLElement>(
      '[data-turn="user"], [data-turn="assistant"], article[data-testid^="conversation-turn-"]',
    ),
  );
  for (const turn of fallbackTurns) {
    if (coveredTurns.has(turn) || seenElements.has(turn) || !isRendered(turn)) continue;
    const role = getRoleFromElement(turn);
    if (!role) continue;
    seenElements.add(turn);
    coveredTurns.add(turn);
    result.push({ element: turn, turnElement: turn, role });
  }

  return sortByDocumentPosition(result);
}

export function buildChatGPTMessageRegistry(
  _capturedNodes: ChatGPTTimelineTarget[] = [],
  bypassCache = false,
): ChatGPTDomMessageIndexEntry[] {
  if (
    !bypassCache &&
    messageRegistryCache &&
    messageRegistryCache.url === getCurrentUrl() &&
    performance.now() - messageRegistryCache.createdAt < REGISTRY_CACHE_TTL_MS
  ) {
    return messageRegistryCache.entries;
  }

  const roleCounts: Record<MessageRole, number> = { user: 0, assistant: 0 };
  const rawItems = collectDomMessageElements();
  const entries: ChatGPTDomMessageIndexEntry[] = [];

  for (let globalIndex = 0; globalIndex < rawItems.length; globalIndex += 1) {
    const { element, turnElement, role } = rawItems[globalIndex];
    const normalizedText = extractCleanText(element, role);
    const turnId = getTurnIdFromElement(turnElement) || getTurnIdFromElement(element);
    const messageId = getMessageIdFromElement(element);
    const allMessageIds = uniqueStrings([
      ...(messageId ? [messageId] : []),
      ...(element.matches(CHATGPT_SEARCH_UNIT_SELECTOR)
        ? getSearchMessageIds(element)
        : getAllMessageIdsInElement(turnElement)),
    ]);

    if (!normalizedText && !messageId && !turnId) continue;

    roleCounts[role] += 1;
    const roleIndex = roleCounts[role];
    const fingerprint = fingerprintText(normalizedText);
    const existingAnchor = element.getAttribute(CHATGPT_MESSAGE_ANCHOR_ATTR);
    const anchor =
      existingAnchor ||
      (messageId
        ? `chatgpt-msg:${role}:${messageId}`
        : turnId
          ? `chatgpt-turn:${turnId}`
          : `chatgpt:${role}:${hashString(fingerprint || String(globalIndex))}`);

    entries.push({
      element,
      turnElement,
      role,
      turnId,
      anchor,
      messageId,
      allMessageIds,
      fingerprint,
      index: roleIndex,
      roleIndex,
      domIndexGlobal: globalIndex + 1,
      normalizedText,
      snippet: normalizeSnippet(normalizedText),
    });
  }

  messageRegistryCache = {
    createdAt: performance.now(),
    url: getCurrentUrl(),
    entries,
  };

  return entries;
}

function uniqueStrings(values: string[]): string[] {
  return Array.from(new Set(values.filter(Boolean)));
}

function textSimilarity(left: string, right: string): number {
  const leftTokens = new Set(
    left
      .toLowerCase()
      .split(/\s+/)
      .filter((token) => token.length > 1),
  );
  const rightTokens = new Set(
    right
      .toLowerCase()
      .split(/\s+/)
      .filter((token) => token.length > 1),
  );
  if (leftTokens.size === 0 || rightTokens.size === 0) return 0;

  let overlap = 0;
  for (const token of leftTokens) {
    if (rightTokens.has(token)) overlap += 1;
  }
  return overlap / Math.min(leftTokens.size, rightTokens.size);
}

function locateDebug(
  request: ChatGPTMessageLocateRequest,
  entries: ChatGPTDomMessageIndexEntry[],
  matchedCount: number,
): ChatGPTMessageLocateResult['debug'] {
  return {
    domIndexCount: entries.length,
    matchedCount,
    hasTurnId: Boolean(request.turnId),
    hasMessageId: Boolean(request.messageId),
    hasAnchor: Boolean(request.anchor || request.messageAnchor),
    hasFingerprint: Boolean(request.fingerprint),
    hasSnippet: Boolean(request.snippet || request.summary || request.searchText),
  };
}

function foundMatch(
  request: ChatGPTMessageLocateRequest,
  entries: ChatGPTDomMessageIndexEntry[],
  targetElement: HTMLElement,
  method: ChatGPTLocateMethod,
): ChatGPTMessageLocateResult {
  return {
    ok: true,
    reason: '已定位',
    targetElement,
    method,
    debug: locateDebug(request, entries, 1),
  };
}

/**
 * Pinpoint message locating. NEVER falls back to ordinal roleIndex/domIndexGlobal
 * so virtualized/unmounted turns never jump to the wrong message.
 */
export function locateMessageTurn(
  request: ChatGPTMessageLocateRequest,
  capturedNodes: ChatGPTTimelineTarget[] = [],
  bypassCache = false,
): ChatGPTMessageLocateResult {
  const doc = getSafeDocument();
  const role = request.role;
  const { messageId } = request;
  const allEntries = buildChatGPTMessageRegistry(capturedNodes, bypassCache);
  const entries = role ? allEntries.filter((entry) => entry.role === role) : allEntries;

  // 1. Direct native [data-message-id] match (exact 1:1 UUID)
  if (messageId) {
    if (doc) {
      const exactEl = Array.from(
        doc.querySelectorAll<HTMLElement>(`[data-message-id="${cssEscape(messageId)}"]`),
      ).find(isRendered);
      if (exactEl) {
        return foundMatch(request, entries, exactEl, 'messageId');
      }
    }
    const byMsgId = entries.filter(
      (entry) => entry.messageId === messageId || entry.allMessageIds.includes(messageId),
    );
    if (byMsgId.length === 1) {
      return foundMatch(request, entries, byMsgId[0].element, 'messageId');
    }
  }

  // A mounted search unit with its own IDs cannot stand in for an unmounted message.
  const fallbackEntries = !messageId
    ? entries
    : entries.filter(
        (entry) =>
          !entry.element.matches(CHATGPT_SEARCH_UNIT_SELECTOR) || !entry.allMessageIds.length,
      );

  // 2. Native turn ID or current transcript turn key
  if (request.turnId) {
    if (doc) {
      const turnEl = Array.from(
        doc.querySelectorAll<HTMLElement>(`[data-turn-id="${cssEscape(request.turnId)}"]`),
      ).find(isRendered);
      if (turnEl) {
        const innerRoleEl = role
          ? turnEl.querySelector<HTMLElement>(`[data-message-author-role="${role}"]`)
          : null;
        return foundMatch(request, entries, innerRoleEl || turnEl, 'turnId');
      }
    }
    const byTurnId = fallbackEntries.filter((entry) => entry.turnId === request.turnId);
    if (byTurnId.length === 1) {
      return foundMatch(request, entries, byTurnId[0].element, 'turnId');
    }
  }

  // 3. Exact anchor match
  const anchor = request.anchor || request.messageAnchor || '';
  if (anchor) {
    const byAnchor = entries.filter((entry) => entry.anchor === anchor);
    if (byAnchor.length === 1) {
      return foundMatch(request, entries, byAnchor[0].element, 'anchor');
    }
  }

  // 4. Unique fingerprint match among mounted entries of the same role
  const rawTargetText = normalizeMessageText(
    request.searchText || request.snippet || request.summary || '',
  ).replace(/\.\.\.$/, '');
  const targetFingerprint =
    request.fingerprint || (rawTargetText ? fingerprintText(rawTargetText) : '');

  if (targetFingerprint) {
    const byFp = fallbackEntries.filter((entry) => entry.fingerprint === targetFingerprint);
    if (byFp.length === 1) {
      return foundMatch(request, entries, byFp[0].element, 'fingerprint');
    }
  }

  // 4b. Prefix containment fallback (works for CJK text without spaces)
  if (rawTargetText.length >= 4) {
    const prefix = rawTargetText.slice(0, 32).toLowerCase();
    const byPrefix = fallbackEntries.filter((entry) =>
      entry.normalizedText.toLowerCase().includes(prefix),
    );
    if (byPrefix.length === 1) {
      return foundMatch(request, entries, byPrefix[0].element, 'text');
    }
  }

  // 5. Strong normalized text match among mounted entries of the same role
  if (rawTargetText && rawTargetText.length >= 6) {
    const lowerTarget = rawTargetText.toLowerCase();
    const threshold = role === 'assistant' ? 0.8 : 0.7;
    const scored = fallbackEntries
      .map((entry) => {
        const lowerEntry = entry.normalizedText.toLowerCase();
        const contains =
          lowerEntry.includes(lowerTarget) ||
          (lowerEntry.length >= 16 && lowerTarget.includes(lowerEntry));
        const score = contains ? 1 : textSimilarity(lowerTarget, lowerEntry);
        return { entry, score };
      })
      .filter((item) => item.score >= threshold)
      .sort((left, right) => right.score - left.score);

    const best = scored[0];
    const second = scored[1];
    if (best && (!second || best.score - second.score >= 0.12)) {
      return foundMatch(request, entries, best.entry.element, 'text');
    }
  }

  return {
    ok: false,
    reason: '未在当前已渲染区域找到匹配消息',
    debug: locateDebug(request, entries, 0),
  };
}

/**
 * Inside a tall message (especially a multi-screen AI response), locate the exact
 * paragraph/list-item/code-block matching the user's search query or starred snippet.
 */
export function findBestMatchingBlock(
  container: HTMLElement,
  queryOrSnippet?: string,
): HTMLElement {
  const normalizedQuery = normalizeMessageText(queryOrSnippet).replace(/\.\.\.$/, '').toLowerCase();
  if (!normalizedQuery || normalizedQuery.length < 2) return container;

  const blocks = Array.from(
    container.querySelectorAll<HTMLElement>('p, li, pre, h1, h2, h3, h4, blockquote, tr'),
  );
  if (blocks.length === 0) return container;

  // Prefer exact substring match of the query (or first 60 chars of a long snippet)
  const probe = normalizedQuery.length > 60 ? normalizedQuery.slice(0, 60) : normalizedQuery;
  let bestBlock: HTMLElement | null = null;
  let bestScore = 0;

  for (const block of blocks) {
    const text = normalizeMessageText(block.textContent).toLowerCase();
    if (!text) continue;

    if (text.includes(probe)) {
      // Prefer the most specific (shortest) matching block
      const specificityBonus = 1 / Math.max(1, text.length);
      const score = 10 + specificityBonus;
      if (score > bestScore) {
        bestScore = score;
        bestBlock = block;
      }
      continue;
    }

    const sim = textSimilarity(probe, text);
    if (sim >= 0.65 && sim > bestScore) {
      bestScore = sim;
      bestBlock = block;
    }
  }

  return bestBlock || container;
}

function isScrollableElement(element: HTMLElement): boolean {
  const style = window.getComputedStyle(element);
  const overflowY = style.overflowY;
  return (
    (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') &&
    element.scrollHeight > element.clientHeight + 16
  );
}

function isDocumentScrollElement(element: HTMLElement): boolean {
  const doc = getSafeDocument();
  return Boolean(
    doc &&
      (element === doc.scrollingElement || element === doc.documentElement || element === doc.body),
  );
}

function getContainerScrollTop(element: HTMLElement): number {
  if (isDocumentScrollElement(element)) {
    return window.scrollY || element.scrollTop || document.documentElement.scrollTop || 0;
  }
  return element.scrollTop;
}

function scrollContainerTo(
  element: HTMLElement,
  top: number,
  behavior: ScrollBehavior = 'smooth',
): void {
  const nextTop = Math.max(0, top);
  if (isDocumentScrollElement(element)) {
    window.scrollTo({ top: nextTop, behavior });
    return;
  }
  if (typeof element.scrollTo === 'function') {
    element.scrollTo({ top: nextTop, behavior });
  } else {
    element.scrollTop = nextTop;
  }
}

export function getChatGPTMainScrollContainer(
  entries: ChatGPTDomMessageIndexEntry[] = buildChatGPTMessageRegistry(),
): ChatGPTScrollContainerInfo {
  const doc = getSafeDocument();
  const transcript = Array.from(
    doc?.querySelectorAll<HTMLElement>(CHATGPT_TRANSCRIPT_SELECTOR) ?? [],
  ).find((element) => element.clientHeight > 0 && isRendered(element));
  const seed =
    entries[0]?.turnElement ||
    entries[0]?.element ||
    Array.from(doc?.querySelectorAll<HTMLElement>('main') ?? []).find(isRendered) ||
    doc?.body ||
    null;

  const element =
    transcript ||
    (seed && (findScrollableAncestor(seed) || (isScrollableElement(seed) && seed))) ||
    (doc?.scrollingElement instanceof HTMLElement ? doc.scrollingElement : doc?.documentElement) ||
    document.documentElement;

  return {
    element,
    debug: {
      tagName: element.tagName.toLowerCase(),
      className: classNameSummary(element),
      scrollTop: Math.round(getContainerScrollTop(element)),
      scrollHeight: Math.round(element.scrollHeight),
      clientHeight: Math.round(element.clientHeight || window.innerHeight),
    },
  };
}

function getFocusOffset(container: HTMLElement): number {
  const scrollPaddingTop = Number.parseFloat(window.getComputedStyle(container).scrollPaddingTop);
  let stickyOffset = Number.isFinite(scrollPaddingTop) ? scrollPaddingTop : 0;

  try {
    for (const element of Array.from(
      document.querySelectorAll<HTMLElement>('header, [role="banner"], [data-testid*="header"]'),
    )) {
      const style = window.getComputedStyle(element);
      if (style.position !== 'fixed' && style.position !== 'sticky') continue;
      const rect = element.getBoundingClientRect();
      if (rect.top <= 8 && rect.bottom > 0 && rect.bottom < window.innerHeight / 2) {
        stickyOffset = Math.max(stickyOffset, rect.bottom + 16);
      }
    }
  } catch {
    // Ignore header inspection errors
  }

  return Math.max(stickyOffset, 84);
}

function getPreciseTargetTop(target: HTMLElement, container: HTMLElement): number {
  const targetRect = target.getBoundingClientRect();
  const containerTop = isDocumentScrollElement(container)
    ? 0
    : container.getBoundingClientRect().top;
  return (
    targetRect.top - containerTop + getContainerScrollTop(container) - getFocusOffset(container)
  );
}

export function highlightChatGPTMessageElement(element: HTMLElement): void {
  element.classList.remove(HIGHLIGHT_CLASS);
  // Force reflow so rapid consecutive jumps re-trigger the animation cleanly
  void element.offsetWidth;
  element.classList.add(HIGHLIGHT_CLASS);
  window.setTimeout(() => element.classList.remove(HIGHLIGHT_CLASS), 2000);
}

function findScrollableAncestor(element: HTMLElement): HTMLElement | null {
  let cursor = element.parentElement;
  while (cursor && cursor !== document.documentElement) {
    if (isScrollableElement(cursor)) return cursor;
    cursor = cursor.parentElement;
  }
  return null;
}

function isElementInViewport(element: HTMLElement): boolean {
  const rect = element.getBoundingClientRect();
  return rect.bottom > 40 && rect.top < window.innerHeight - 40;
}

export async function scrollChatGPTMessageIntoView(
  element: HTMLElement,
  cancelled = () => false,
): Promise<void> {
  // Prefer the real scroll parent of the target itself; fall back to heuristics
  const containerEl =
    findScrollableAncestor(element) ?? getChatGPTMainScrollContainer().element;
  const targetTop = getPreciseTargetTop(element, containerEl);
  scrollContainerTo(containerEl, targetTop, 'smooth');

  // 2-pass stabilization to counter lazy image / code-block height shifts
  for (const delayMs of [200, 460]) {
    await new Promise<void>((resolve) => window.setTimeout(resolve, delayMs));
    if (cancelled() || !element.isConnected) return;
    const correctedTop = getPreciseTargetTop(element, containerEl);
    if (Math.abs(correctedTop - getContainerScrollTop(containerEl)) > 16) {
      scrollContainerTo(containerEl, correctedTop, 'auto');
    }
  }

  // Last resort: native scrollIntoView if the computed scroll did not bring it into view
  if (element.isConnected && !isElementInViewport(element)) {
    console.warn('[ChatGPT Ether] computed scroll had no effect, using scrollIntoView', {
      container: describeElement(containerEl),
    });
    element.scrollIntoView({ block: 'start', behavior: 'auto' });
  }
}

function getMountedChronologicalRange(
  allNodes: ChatGPTTimelineNode[],
): { min: number; max: number } | null {
  if (allNodes.length === 0) return null;
  const byMessageId = new Map<string, number>();
  const byTurnId = new Map<string, number>();
  const byFingerprint = new Map<string, number>();
  const fpCount = new Map<string, number>();

  for (const node of allNodes) {
    if (node.messageId) byMessageId.set(node.messageId, node.index);
    if (node.turnId) byTurnId.set(node.turnId, node.index);
    if (node.fingerprint) {
      const key = `${node.role}:${node.fingerprint}`;
      fpCount.set(key, (fpCount.get(key) || 0) + 1);
    }
  }
  for (const node of allNodes) {
    if (node.fingerprint) {
      const key = `${node.role}:${node.fingerprint}`;
      if (fpCount.get(key) === 1) byFingerprint.set(key, node.index);
    }
  }

  const indices: number[] = [];
  for (const entry of buildChatGPTMessageRegistry([], true)) {
    const idx =
      (entry.messageId && byMessageId.get(entry.messageId)) ||
      entry.allMessageIds.map((id) => byMessageId.get(id)).find((v): v is number => v !== undefined) ||
      (entry.turnId && byTurnId.get(entry.turnId)) ||
      byFingerprint.get(`${entry.role}:${entry.fingerprint}`);
    if (typeof idx === 'number') indices.push(idx);
  }

  if (indices.length === 0) return null;
  return { min: Math.min(...indices), max: Math.max(...indices) };
}

export async function seekAndScrollToTimelineNode(
  target: ChatGPTMessageLocateRequest,
  allNodes: ChatGPTTimelineNode[] = [],
  options: {
    highlightQuery?: string;
    onProgress?: (direction: 'up' | 'down', waitingForPage: boolean) => void;
    signal?: AbortSignal;
  } = {},
): Promise<boolean> {
  const conversationPath = location.pathname;
  const cancelled = () => Boolean(options.signal?.aborted || location.pathname !== conversationPath);
  const focusAndHighlight = async (el: HTMLElement): Promise<boolean> => {
    const queryForBlock = options.highlightQuery || target.snippet || target.summary;
    const focusEl = findBestMatchingBlock(el, queryForBlock);
    await scrollChatGPTMessageIntoView(focusEl, cancelled);
    if (cancelled() || !focusEl.isConnected) return false;
    highlightChatGPTMessageElement(focusEl);
    return true;
  };

  if (cancelled()) return false;
  const direct = locateMessageTurn(target, allNodes, true);
  if (direct.targetElement && await focusAndHighlight(direct.targetElement)) return true;

  const { element: transcript } = getChatGPTMainScrollContainer();
  const range = getMountedChronologicalRange(allNodes);
  let direction: -1 | 1 = -1;
  let canReverse = true;
  if (range && target.index && (target.index < range.min || target.index > range.max)) {
    direction = target.index < range.min ? -1 : 1;
    canReverse = false;
  }

  let lastProgressAt = performance.now();
  while (transcript.isConnected && !cancelled()) {
    const top = getContainerScrollTop(transcript);
    const height = transcript.scrollHeight;
    const viewport = transcript.clientHeight || window.innerHeight;
    const maxTop = Math.max(0, height - viewport);
    const nextTop = Math.min(maxTop, Math.max(0, top + direction * Math.round(viewport * 0.85)));
    const atBoundary = Math.abs(nextTop - top) < 1;
    options.onProgress?.(direction < 0 ? 'up' : 'down', atBoundary);

    if (!atBoundary) scrollContainerTo(transcript, nextTop, 'instant');

    // At the current top ChatGPT can prepend a page and move scrollTop to preserve the view.
    // Keep checking in the same direction while the transcript is making progress.
    await new Promise<void>((resolve) => window.setTimeout(resolve, SEEK_CHECK_INTERVAL_MS));
    if (cancelled() || !transcript.isConnected) return false;
    const located = locateMessageTurn(target, allNodes, true);
    if (located.targetElement && await focusAndHighlight(located.targetElement)) return true;

    const moved = Math.abs(getContainerScrollTop(transcript) - top) > 1;
    const resized = Math.abs(transcript.scrollHeight - height) > 1;
    if (moved || resized) {
      lastProgressAt = performance.now();
    } else if (performance.now() - lastProgressAt >= SEEK_STALL_TIMEOUT_MS) {
      if (!canReverse) break;
      canReverse = false;
      direction = direction < 0 ? 1 : -1;
      lastProgressAt = performance.now();
    }
  }

  return false;
}

export const chatgptAdapter: PageAdapter = {
  platform: 'chatgpt',

  isSupportedPage(): boolean {
    return CHATGPT_HOSTS.has(getCurrentHostname());
  },

  getConversationId(): string | null {
    return extractConversationIdFromChatGPTUrl(getCurrentUrl());
  },

  getConversationTitle(): string | null {
    const documentTitle = normalizeSnippet(getSafeDocument()?.title, 160);
    const cleanedDocumentTitle = documentTitle ? stripChatGPTTitleSuffix(documentTitle) : '';
    if (isUsableConversationTitle(cleanedDocumentTitle)) return cleanedDocumentTitle;

    const titleEl = queryFirst(CHATGPT_TITLE_SELECTORS);
    const cleanedDomTitle = stripChatGPTTitleSuffix(normalizeSnippet(titleEl?.textContent, 160));
    return isUsableConversationTitle(cleanedDomTitle) ? cleanedDomTitle : null;
  },

  getConversationInfo(): ConversationInfo {
    return {
      platform: this.platform,
      conversationId: this.getConversationId(),
      title: this.getConversationTitle(),
      url: getCurrentUrl(),
    };
  },

  getUserMessageNodes(): HTMLElement[] {
    return buildChatGPTMessageRegistry()
      .filter((entry) => entry.role === 'user')
      .map((entry) => entry.element);
  },

  getAssistantMessageNodes(): HTMLElement[] {
    return buildChatGPTMessageRegistry()
      .filter((entry) => entry.role === 'assistant')
      .map((entry) => entry.element);
  },

  getMessageNodes(): MessageNodeRef[] {
    return buildChatGPTMessageRegistry().map((entry) => ({
      element: entry.element,
      role: entry.role,
      anchor: entry.anchor,
      snippet: entry.snippet,
      turnId: entry.turnId,
      messageId: entry.messageId,
      fingerprint: entry.fingerprint,
      roleIndex: entry.roleIndex,
      domIndexGlobal: entry.domIndexGlobal,
      normalizedText: entry.normalizedText,
    }));
  },

  getInputElement(): HTMLElement | null {
    return getInputCandidates()[0] || null;
  },

  getAssistantActionArea(_messageElement: HTMLElement): HTMLElement | null {
    return null;
  },

  scrollToMessage(anchor: string): boolean {
    const located = locateMessageTurn({ messageAnchor: anchor }, [], true);
    if (!located.ok || !located.targetElement) return false;
    void scrollChatGPTMessageIntoView(located.targetElement);
    highlightChatGPTMessageElement(located.targetElement);
    return true;
  },

  buildMessageAnchor(messageElement: HTMLElement, index: number, role: MessageRole): string {
    const existingAnchor = messageElement.getAttribute(CHATGPT_MESSAGE_ANCHOR_ATTR);
    if (existingAnchor) return existingAnchor;

    const turnId = getTurnIdFromElement(messageElement);
    const messageId = getMessageIdFromElement(messageElement);
    const fingerprint = fingerprintText(extractCleanText(messageElement, role));
    const anchor = messageId
      ? `chatgpt-msg:${role}:${messageId}`
      : turnId
        ? `chatgpt-turn:${turnId}`
        : `chatgpt:${role}:${hashString(fingerprint || String(index))}`;

    if (turnId) messageElement.setAttribute(CHATGPT_TURN_ID_ATTR, turnId);
    if (messageId) messageElement.setAttribute(CHATGPT_MESSAGE_ID_ATTR, messageId);
    messageElement.setAttribute(CHATGPT_MESSAGE_FINGERPRINT_ATTR, fingerprint);
    messageElement.setAttribute(CHATGPT_MESSAGE_ANCHOR_ATTR, anchor);
    messageElement.setAttribute(CHATGPT_MESSAGE_ROLE_ATTR, role);
    return anchor;
  },
};
