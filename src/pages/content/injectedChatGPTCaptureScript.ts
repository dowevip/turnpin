type CapturedRole = 'user' | 'assistant';

type CapturedNode = {
  conversationId: string | null;
  turnId?: string;
  messageId?: string;
  parentId?: string | null;
  role: CapturedRole;
  summary: string;
  searchText: string;
  fingerprint: string;
  createdAt?: number | null;
  order: number;
};

type CapturedPayload = {
  conversationId: string | null;
  url: string;
  nodes: CapturedNode[];
};

const CHATGPT_CAPTURE_SOURCE = 'chatgpt-ether';
const POST_CONVERSATION_TYPE = 'cg-voyager-chatgpt-conversation-captured';
const FETCH_CONVERSATION_REQUEST_TYPE = 'cg-voyager-chatgpt-fetch-current-conversation';
const POST_QUOTA_TYPE = 'cg-voyager-chatgpt-quota-captured';
const FETCH_QUOTA_REQUEST_TYPE = 'cg-voyager-chatgpt-fetch-quota';
const POST_MESSAGE_SENT_TYPE = 'cg-voyager-chatgpt-message-sent';
const POST_URL_CHANGED_TYPE = 'cg-voyager-chatgpt-url-changed';

const MAX_SUMMARY_LENGTH = 96;
const MAX_SEARCH_TEXT_LENGTH = 12_000;
const AUTH_TOKEN_TTL_MS = 15 * 60_000;
const AUTH_SESSION_FAILURE_COOLDOWN_MS = 20_000;
const CONVERSATION_FETCH_COOLDOWN_MS = 8_000;
const CONVERSATION_FORCE_COOLDOWN_MS = 3_000;
const QUOTA_FETCH_COOLDOWN_MS = 60_000;
const QUOTA_FORCE_COOLDOWN_MS = 10_000;
const QUOTA_POLL_INTERVAL_MS = 5 * 60_000;

const capturedCache = new Map<string, CapturedPayload>();
const lastConversationFetchAt = new Map<string, number>();

const authHeaders = {
  authorization: null as string | null,
  accountId: null as string | null,
  deviceId: null as string | null,
  expiresAt: 0,
  lastSessionAttemptAt: 0,
};

let lastQuotaFetchAt = 0;
let lastKnownUrl = location.href;

function scheduleIdleTask(callback: () => void, timeout = 1400): void {
  const idleCallback = (
    window as typeof window & {
      requestIdleCallback?: (cb: IdleRequestCallback, options?: IdleRequestOptions) => number;
    }
  ).requestIdleCallback;

  if (idleCallback) {
    idleCallback(() => callback(), { timeout });
    return;
  }

  window.setTimeout(callback, Math.min(timeout, 400));
}

function currentConversationId(url = location.href): string | null {
  try {
    const parsed = new URL(url, location.href);
    const match = parsed.pathname.match(/\/(?:c|backend-api\/(?:f\/)?conversation)\/([^/?#]+)/);
    return match?.[1] || null;
  } catch {
    const match = String(url).match(/\/(?:c|backend-api\/(?:f\/)?conversation)\/([^/?#]+)/);
    return match?.[1] || null;
  }
}

function normalizeText(value: unknown): string {
  if (typeof value === 'string') return value.replace(/\s+/g, ' ').trim();
  if (Array.isArray(value)) return value.map(normalizeText).filter(Boolean).join(' ').trim();
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (Array.isArray(record.parts)) return normalizeText(record.parts);
    if (typeof record.text === 'string') return normalizeText(record.text);
    if (typeof record.content === 'string') return normalizeText(record.content);
  }
  return '';
}

function summarize(text: string): string {
  return text.length > MAX_SUMMARY_LENGTH ? `${text.slice(0, MAX_SUMMARY_LENGTH - 3)}...` : text;
}

function fingerprint(text: string): string {
  const normalized = text.slice(0, 160).toLowerCase();
  let hash = 2166136261;
  for (let index = 0; index < normalized.length; index += 1) {
    hash ^= normalized.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function roleFromMessage(message: Record<string, unknown>): CapturedRole | null {
  const author = message.author as Record<string, unknown> | undefined;
  const role = author?.role || message.role;
  return role === 'user' || role === 'assistant' ? role : null;
}

function textFromMessage(message: Record<string, unknown>): string {
  const content = message.content as Record<string, unknown> | undefined;
  return normalizeText(content || message);
}

function hasMultimodalOrAttachmentContent(message: Record<string, unknown>): boolean {
  const content = message.content as Record<string, unknown> | undefined;
  const metadata = message.metadata as Record<string, unknown> | undefined;
  const contentType = String(content?.content_type || message.content_type || '').toLowerCase();

  if (contentType === 'multimodal_text') return true;
  if (Array.isArray(metadata?.attachments) && metadata.attachments.length > 0) return true;

  if (Array.isArray(content?.parts)) {
    return content.parts.some(
      (part) =>
        Boolean(part && typeof part === 'object') &&
        ['image_asset_pointer', 'audio_asset_pointer', 'real_time_user_audio_video_asset_pointer'].includes(
          String((part as Record<string, unknown>).content_type || ''),
        ),
    );
  }

  return false;
}

function shouldSkipMessage(message: Record<string, unknown>, role: CapturedRole | null): boolean {
  if (!role) return true;
  if (role !== 'user' && role !== 'assistant') return true;

  const metadata = message.metadata as Record<string, unknown> | undefined;
  const content = message.content as Record<string, unknown> | undefined;
  const contentType = String(content?.content_type || message.content_type || '').toLowerCase();
  const recipient = String(message.recipient || '').toLowerCase();

  if (metadata?.is_visually_hidden_from_conversation === true) return true;
  if (metadata?.is_complete === false && role === 'assistant') return true;
  if (recipient && recipient !== 'all') return true;
  if (/system|tool|code|execution|thought|reasoning|tether_quote/.test(contentType)) return true;

  return false;
}

function cleanAssistantText(text: string): string {
  return normalizeText(text)
    .replace(/^已思考\s*\d+\s*秒\s*/i, '')
    .replace(/^思考中[。.．…\s]*/i, '')
    .replace(/^thought for \d+\s*(?:s|sec|seconds?)\s*/i, '')
    .trim();
}

function nodeFromMessage(
  message: Record<string, unknown>,
  parentId: string | null | undefined,
  order: number,
  conversationId: string | null,
): CapturedNode | null {
  const role = roleFromMessage(message);
  if (!role || shouldSkipMessage(message, role)) return null;

  let text =
    role === 'assistant' ? cleanAssistantText(textFromMessage(message)) : textFromMessage(message);
  if (!text) {
    if (hasMultimodalOrAttachmentContent(message)) {
      text = '[图片 / 附件]';
    } else {
      return null;
    }
  }

  const messageId =
    typeof message.id === 'string'
      ? message.id
      : typeof message.message_id === 'string'
        ? message.message_id
        : undefined;

  const createdAt =
    typeof message.create_time === 'number'
      ? message.create_time
      : typeof message.createTime === 'number'
        ? message.createTime
        : null;

  const searchText =
    text.length > MAX_SEARCH_TEXT_LENGTH ? text.slice(0, MAX_SEARCH_TEXT_LENGTH) : text;

  return {
    conversationId,
    turnId: messageId,
    messageId,
    parentId: parentId || (typeof message.parent === 'string' ? message.parent : null),
    role,
    summary: summarize(text),
    searchText,
    fingerprint: fingerprint(text),
    createdAt,
    order,
  };
}

function extractFromMapping(
  data: Record<string, unknown>,
  conversationId: string | null,
): CapturedNode[] {
  const mapping = data.mapping as Record<string, unknown> | undefined;
  if (!mapping || typeof mapping !== 'object') return [];

  const entries = Object.entries(mapping);
  const currentNode = typeof data.current_node === 'string' ? data.current_node : null;
  const orderedIds: string[] = [];

  if (currentNode) {
    const seen = new Set<string>();
    let cursor: string | null = currentNode;
    while (cursor && !seen.has(cursor)) {
      seen.add(cursor);
      orderedIds.push(cursor);
      const rawNode: unknown = mapping[cursor];
      cursor =
        rawNode && typeof rawNode === 'object'
          ? ((rawNode as Record<string, unknown>).parent as string | null) || null
          : null;
    }
    orderedIds.reverse();
  } else {
    orderedIds.push(...entries.map(([nodeId]) => nodeId));
  }

  return orderedIds
    .map((nodeId, index) => {
      const rawNode = mapping[nodeId];
      if (!rawNode || typeof rawNode !== 'object') return null;
      const node = rawNode as Record<string, unknown>;
      const message = node.message as Record<string, unknown> | null | undefined;
      if (!message || typeof message !== 'object') return null;
      return nodeFromMessage(
        { ...message, id: typeof message.id === 'string' ? message.id : nodeId },
        typeof node.parent === 'string' ? node.parent : null,
        index,
        conversationId,
      );
    })
    .filter((node): node is CapturedNode => Boolean(node));
}

function extractTimeline(data: unknown, fallbackUrl: string): {
  conversationId: string | null;
  nodes: CapturedNode[];
} {
  if (!data || typeof data !== 'object') {
    return { conversationId: null, nodes: [] };
  }
  const record = data as Record<string, unknown>;
  const conversationId =
    (typeof record.conversation_id === 'string' && record.conversation_id) ||
    currentConversationId(fallbackUrl) ||
    currentConversationId();

  const mapped = extractFromMapping(record, conversationId);
  return { conversationId, nodes: mapped };
}

function postMessageToIsolated(type: string, payload: unknown): void {
  window.postMessage(
    {
      type,
      source: CHATGPT_CAPTURE_SOURCE,
      payload,
    },
    window.location.origin,
  );
}

function publishCapturedConversation(payload: CapturedPayload): void {
  if (payload.nodes.length === 0) return;
  if (payload.conversationId) {
    capturedCache.set(payload.conversationId, payload);
  }
  postMessageToIsolated(POST_CONVERSATION_TYPE, payload);
}

function sniffHeadersFromRecord(headers: HeadersInit | undefined): void {
  if (!headers) return;
  try {
    const normalized = new Headers(headers);
    const auth = normalized.get('authorization');
    if (auth && /^Bearer\s+\S+/i.test(auth)) {
      authHeaders.authorization = auth;
      authHeaders.expiresAt = Date.now() + AUTH_TOKEN_TTL_MS;
    }
    const accountId = normalized.get('chatgpt-account-id');
    if (accountId) authHeaders.accountId = accountId;
    const deviceId = normalized.get('oai-device-id');
    if (deviceId) authHeaders.deviceId = deviceId;
  } catch {
    // Ignore malformed HeadersInit
  }
}

function buildBackendHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (authHeaders.authorization) headers.Authorization = authHeaders.authorization;
  if (authHeaders.accountId) headers['ChatGPT-Account-Id'] = authHeaders.accountId;
  if (authHeaders.deviceId) headers['oai-device-id'] = authHeaders.deviceId;
  return headers;
}

const originalFetch = window.fetch.bind(window);

async function ensureAuthHeaders(): Promise<boolean> {
  const now = Date.now();
  if (authHeaders.authorization && now < authHeaders.expiresAt) {
    return true;
  }
  if (now - authHeaders.lastSessionAttemptAt < AUTH_SESSION_FAILURE_COOLDOWN_MS) {
    return Boolean(authHeaders.authorization);
  }

  authHeaders.lastSessionAttemptAt = now;
  try {
    const response = await originalFetch(`${location.origin}/api/auth/session`, {
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return Boolean(authHeaders.authorization);
    const data = (await response.json()) as {
      accessToken?: string;
      account?: { id?: string };
    };
    if (typeof data?.accessToken === 'string' && data.accessToken.trim()) {
      authHeaders.authorization = `Bearer ${data.accessToken.trim()}`;
      authHeaders.expiresAt = Date.now() + AUTH_TOKEN_TTL_MS;
      return true;
    }
  } catch {
    // Session unavailable or offline
  }

  return Boolean(authHeaders.authorization);
}

async function fetchCurrentConversation(force = false): Promise<void> {
  const conversationId = currentConversationId();
  if (!conversationId) return;

  if (!force) {
    const cached = capturedCache.get(conversationId);
    if (cached && cached.nodes.length > 0) {
      postMessageToIsolated(POST_CONVERSATION_TYPE, cached);
      return;
    }
  }

  const now = Date.now();
  const lastFetched = lastConversationFetchAt.get(conversationId) || 0;
  const cooldown = force ? CONVERSATION_FORCE_COOLDOWN_MS : CONVERSATION_FETCH_COOLDOWN_MS;
  if (now - lastFetched < cooldown) return;

  lastConversationFetchAt.set(conversationId, now);
  const hasAuth = await ensureAuthHeaders();
  if (!hasAuth) return;

  const url = `${location.origin}/backend-api/conversation/${encodeURIComponent(conversationId)}`;
  try {
    const response = await originalFetch(url, {
      credentials: 'include',
      headers: buildBackendHeaders(),
    });
    if (!response.ok) return;
    const data = await response.json();
    const extracted = extractTimeline(data, url);
    if (extracted.nodes.length > 0) {
      publishCapturedConversation({
        conversationId: extracted.conversationId || conversationId,
        url,
        nodes: extracted.nodes,
      });
    }
  } catch {
    // Silent fallback to DOM scanning
  }
}

async function fetchQuotaUsage(force = false): Promise<void> {
  const now = Date.now();
  const cooldown = force ? QUOTA_FORCE_COOLDOWN_MS : QUOTA_FETCH_COOLDOWN_MS;
  if (now - lastQuotaFetchAt < cooldown) return;

  const hasAuth = await ensureAuthHeaders();
  if (!hasAuth) return;

  lastQuotaFetchAt = now;
  const url = `${location.origin}/backend-api/wham/usage`;
  try {
    const response = await originalFetch(url, {
      credentials: 'include',
      headers: buildBackendHeaders(),
    });
    if (!response.ok) return;
    const data = await response.json();
    postMessageToIsolated(POST_QUOTA_TYPE, { kind: 'wham', data });
  } catch {
    // Silent ignore when endpoint is unavailable
  }
}

function isSameOriginBackendUrl(url: string): boolean {
  try {
    const parsed = new URL(url, location.href);
    return parsed.origin === location.origin && parsed.pathname.startsWith('/backend-api/');
  } catch {
    return false;
  }
}

function isSingleConversationGetUrl(url: string): boolean {
  try {
    const parsed = new URL(url, location.href);
    return /^\/backend-api\/(?:f\/)?conversation\/[^/?#]+$/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

function isConversationSendUrl(url: string): boolean {
  try {
    const parsed = new URL(url, location.href);
    return /^\/backend-api\/(?:f\/)?conversation$/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

function isWhamUsageUrl(url: string): boolean {
  try {
    const parsed = new URL(url, location.href);
    return /\/backend-api\/wham\/usage/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

function isLimitEndpointUrl(url: string): boolean {
  try {
    const parsed = new URL(url, location.href);
    return /\/backend-api\/(?:conversation_limit|rate_limits)/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

function extractModelFromRequestBody(body: BodyInit | null | undefined): string | undefined {
  if (typeof body !== 'string') return undefined;
  try {
    const parsed = JSON.parse(body) as { model?: unknown };
    return typeof parsed.model === 'string' ? parsed.model : undefined;
  } catch {
    return undefined;
  }
}

function watchStreamCompletion(response: Response): void {
  try {
    const cloned = response.clone();
    const reader = cloned.body?.getReader();
    if (!reader) {
      window.setTimeout(() => {
        void fetchCurrentConversation(true);
        void fetchQuotaUsage(false);
      }, 2500);
      return;
    }

    void (async () => {
      try {
        while (true) {
          const { done } = await reader.read();
          if (done) break;
        }
      } catch {
        // Ignore aborted stream
      } finally {
        window.setTimeout(() => {
          void fetchCurrentConversation(true);
          void fetchQuotaUsage(false);
        }, 1200);
      }
    })();
  } catch {
    // Ignore clone/stream errors
  }
}

window.fetch = async (...args: Parameters<typeof fetch>) => {
  const input = args[0];
  const init = args[1];
  const url =
    typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
  const method = (
    init?.method ||
    (input instanceof Request ? input.method : 'GET') ||
    'GET'
  ).toUpperCase();

  if (isSameOriginBackendUrl(url)) {
    if (input instanceof Request) sniffHeadersFromRecord(input.headers);
    if (init?.headers) sniffHeadersFromRecord(init.headers);
  }

  if (method === 'POST' && isConversationSendUrl(url)) {
    const model = extractModelFromRequestBody(init?.body);
    postMessageToIsolated(POST_MESSAGE_SENT_TYPE, { model, timestamp: Date.now() });
  }

  const response = await originalFetch(...args);

  if (!isSameOriginBackendUrl(url)) {
    return response;
  }

  if (method === 'POST' && isConversationSendUrl(url)) {
    if (response.status === 429) {
      response
        .clone()
        .json()
        .then((data) => postMessageToIsolated(POST_QUOTA_TYPE, { kind: 'message_cap', data }))
        .catch(() => {});
    } else if (response.ok) {
      watchStreamCompletion(response);
    }
    return response;
  }

  const contentType = response.headers.get('content-type') || '';
  const looksJson = contentType.includes('application/json');

  if (response.status === 429 && looksJson) {
    response
      .clone()
      .json()
      .then((data) => postMessageToIsolated(POST_QUOTA_TYPE, { kind: 'message_cap', data }))
      .catch(() => {});
    return response;
  }

  if (!response.ok || !looksJson) {
    return response;
  }

  if (isWhamUsageUrl(url)) {
    response
      .clone()
      .json()
      .then((data) => postMessageToIsolated(POST_QUOTA_TYPE, { kind: 'wham', data }))
      .catch(() => {});
  } else if (isLimitEndpointUrl(url)) {
    response
      .clone()
      .json()
      .then((data) => postMessageToIsolated(POST_QUOTA_TYPE, { kind: 'message_cap', data }))
      .catch(() => {});
  } else if (method === 'GET' && isSingleConversationGetUrl(url)) {
    response
      .clone()
      .json()
      .then((data) => {
        scheduleIdleTask(() => {
          const extracted = extractTimeline(data, url);
          if (extracted.nodes.length > 0) {
            publishCapturedConversation({
              conversationId: extracted.conversationId,
              url,
              nodes: extracted.nodes,
            });
          }
        });
      })
      .catch(() => {});
  }

  return response;
};

function handleUrlMaybeChanged(): void {
  if (location.href === lastKnownUrl) return;
  lastKnownUrl = location.href;
  const conversationId = currentConversationId();
  postMessageToIsolated(POST_URL_CHANGED_TYPE, {
    url: location.href,
    conversationId,
  });
  if (conversationId) {
    scheduleIdleTask(() => void fetchCurrentConversation(false), 900);
  }
}

const originalPushState = history.pushState.bind(history);
const originalReplaceState = history.replaceState.bind(history);

history.pushState = function pushState(...args: Parameters<History['pushState']>) {
  const result = originalPushState(...args);
  handleUrlMaybeChanged();
  return result;
};

history.replaceState = function replaceState(...args: Parameters<History['replaceState']>) {
  const result = originalReplaceState(...args);
  handleUrlMaybeChanged();
  return result;
};

window.addEventListener('popstate', handleUrlMaybeChanged);

window.addEventListener('message', (event) => {
  if (event.source !== window || event.origin !== window.location.origin) return;
  const data = event.data as {
    type?: string;
    source?: string;
    payload?: { force?: boolean };
  };
  if (data?.source !== CHATGPT_CAPTURE_SOURCE) return;

  if (data.type === FETCH_CONVERSATION_REQUEST_TYPE) {
    const force = data.payload?.force === true;
    void fetchCurrentConversation(force);
    return;
  }

  if (data.type === FETCH_QUOTA_REQUEST_TYPE) {
    const force = data.payload?.force === true;
    void fetchQuotaUsage(force);
  }
});

window.setTimeout(() => {
  scheduleIdleTask(() => {
    void fetchCurrentConversation(false);
    void fetchQuotaUsage(false);
  }, 1600);
}, 1400);

window.setInterval(() => {
  if (document.visibilityState === 'visible') {
    void fetchQuotaUsage(false);
  }
}, QUOTA_POLL_INTERVAL_MS);

export {};
