import browser from 'webextension-polyfill';

import type {
  ChatGPTLocalSentRecord,
  ChatGPTQuotaCredits,
  ChatGPTQuotaLimitItem,
  ChatGPTQuotaLocalActivity,
  ChatGPTQuotaRateLimitAlert,
  ChatGPTQuotaSnapshot,
  ChatGPTQuotaWindow,
} from '@/core/types/quota';

export const CHATGPT_QUOTA_SNAPSHOT_STORAGE_KEY = 'chatgptEther.quotaSnapshot';
export const CHATGPT_LOCAL_SENT_RECORDS_STORAGE_KEY = 'chatgptEther.localSentRecords';

const SEVEN_DAYS_MS = 7 * 86_400_000;
const THREE_HOURS_MS = 3 * 3_600_000;
const FIVE_HOURS_MS = 5 * 3_600_000;
const TWENTY_FOUR_HOURS_MS = 24 * 3_600_000;
const MAX_LOCAL_SENT_RECORDS = 2000;

type StoredQuotaSnapshot = Omit<ChatGPTQuotaSnapshot, 'localActivity'>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function asFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeResetAt(
  resetAtRaw: unknown,
  resetAfterSecondsRaw: unknown,
  nowMs: number,
): { resetAt: number | null; resetAfterSeconds: number | null } {
  const rawResetAt = asFiniteNumber(resetAtRaw);
  const rawResetAfter = asFiniteNumber(resetAfterSecondsRaw);

  if (rawResetAt !== null && rawResetAt > 0) {
    const resetAtMs = rawResetAt < 1_000_000_000_000 ? Math.round(rawResetAt * 1000) : Math.round(rawResetAt);
    const resetAfterSeconds = Math.max(0, Math.round((resetAtMs - nowMs) / 1000));
    return { resetAt: resetAtMs, resetAfterSeconds };
  }

  if (rawResetAfter !== null && rawResetAfter >= 0) {
    const resetAfterSeconds = Math.round(rawResetAfter);
    return {
      resetAt: nowMs + resetAfterSeconds * 1000,
      resetAfterSeconds,
    };
  }

  return { resetAt: null, resetAfterSeconds: null };
}

export function formatWindowDuration(seconds: number | null | undefined): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) {
    return 'Window';
  }
  if (seconds % 86400 === 0) {
    const days = seconds / 86400;
    return `${days}d`;
  }
  if (seconds >= 86400) {
    const days = Math.round(seconds / 86400);
    return `${days}d`;
  }
  if (seconds >= 3600) {
    const hours = Math.round(seconds / 3600);
    return `${hours}h`;
  }
  const minutes = Math.max(1, Math.round(seconds / 60));
  return `${minutes}m`;
}

export function parseQuotaWindow(raw: unknown, nowMs = Date.now()): ChatGPTQuotaWindow | null {
  if (!isRecord(raw)) return null;
  const usedRaw = asFiniteNumber(raw.used_percent ?? raw.usedPercent);
  if (usedRaw === null) return null;

  const usedPercent = Math.min(100, Math.max(0, Math.round(usedRaw)));
  const remainingPercent = Math.max(0, 100 - usedPercent);
  const limitWindowSeconds = asFiniteNumber(
    raw.limit_window_seconds ?? raw.window_seconds ?? raw.limitWindowSeconds,
  );
  const { resetAt, resetAfterSeconds } = normalizeResetAt(
    raw.reset_at ?? raw.resetAt,
    raw.reset_after_seconds ?? raw.resetAfterSeconds,
    nowMs,
  );

  return {
    usedPercent,
    remainingPercent,
    limitWindowSeconds,
    resetAt,
    resetAfterSeconds,
    windowLabel: formatWindowDuration(limitWindowSeconds),
  };
}

function parseLimitItem(
  raw: unknown,
  fallbackId: string,
  fallbackTitle: string,
  nowMs: number,
): ChatGPTQuotaLimitItem | null {
  if (!isRecord(raw)) return null;
  const nestedRateLimit = isRecord(raw.rate_limit) ? raw.rate_limit : null;
  const source = nestedRateLimit ?? raw;

  const primaryWindow = parseQuotaWindow(
    source.primary_window ?? source.primaryWindow ?? raw.primary_window ?? raw.primaryWindow,
    nowMs,
  );
  const secondaryWindow = parseQuotaWindow(
    source.secondary_window ?? source.secondaryWindow ?? raw.secondary_window ?? raw.secondaryWindow,
    nowMs,
  );

  if (!primaryWindow && !secondaryWindow) return null;

  const id =
    asNonEmptyString(raw.id) ??
    asNonEmptyString(raw.metered_feature) ??
    asNonEmptyString(raw.limit_name) ??
    fallbackId;
  const title =
    asNonEmptyString(raw.title) ??
    asNonEmptyString(raw.limit_name) ??
    asNonEmptyString(raw.metered_feature) ??
    fallbackTitle;
  const limitReached = Boolean(source.limit_reached ?? source.limitReached ?? raw.limit_reached);
  const allowed =
    typeof source.allowed === 'boolean'
      ? source.allowed
      : typeof raw.allowed === 'boolean'
        ? raw.allowed
        : !limitReached;

  return {
    id,
    title,
    allowed,
    limitReached,
    primaryWindow,
    secondaryWindow,
  };
}

function parseCredits(raw: unknown): ChatGPTQuotaCredits | null {
  if (!isRecord(raw)) return null;
  const hasCredits = Boolean(raw.has_credits ?? raw.hasCredits);
  const unlimited = Boolean(raw.unlimited);
  const balance = asFiniteNumber(raw.balance);
  const overageLimitReached = Boolean(raw.overage_limit_reached ?? raw.overageLimitReached);

  if (!hasCredits && !unlimited && balance === null && !overageLimitReached) {
    return null;
  }

  return {
    hasCredits,
    unlimited,
    balance,
    overageLimitReached,
  };
}

export function parseWhamUsageResponse(
  raw: unknown,
  nowMs = Date.now(),
): StoredQuotaSnapshot | null {
  if (!isRecord(raw)) return null;

  const planType = asNonEmptyString(raw.plan_type ?? raw.planType);
  const mainLimit = parseLimitItem(raw.rate_limit ?? raw.rateLimit, 'main', 'ChatGPT / Codex', nowMs);

  const additionalRaw = Array.isArray(raw.additional_rate_limits)
    ? raw.additional_rate_limits
    : Array.isArray(raw.additionalRateLimits)
      ? raw.additionalRateLimits
      : [];

  const additionalLimits = additionalRaw
    .map((item, idx) => parseLimitItem(item, `additional_${idx + 1}`, `Limit ${idx + 1}`, nowMs))
    .filter((item): item is ChatGPTQuotaLimitItem => Boolean(item));

  const codeReviewLimit = parseLimitItem(
    raw.code_review_rate_limit ?? raw.codeReviewRateLimit,
    'code_review',
    'Code Review',
    nowMs,
  );

  const credits = parseCredits(raw.credits);

  if (!planType && !mainLimit && additionalLimits.length === 0 && !codeReviewLimit && !credits) {
    return null;
  }

  return {
    planType,
    mainLimit,
    additionalLimits,
    codeReviewLimit,
    credits,
    rateLimitAlert: null,
    updatedAt: nowMs,
    source: 'wham',
  };
}

export function parseMessageCapPayload(
  raw: unknown,
  nowMs = Date.now(),
): {
  mainLimit: ChatGPTQuotaLimitItem | null;
  alert: ChatGPTQuotaRateLimitAlert | null;
  planType: string | null;
} | null {
  if (!isRecord(raw)) return null;

  const cap = isRecord(raw.message_cap) ? raw.message_cap : null;
  const rateLimits = isRecord(raw.rate_limits) ? raw.rate_limits : null;
  const detailRecord = isRecord(cap?.details) ? cap.details : isRecord(raw.detail) ? raw.detail : null;

  const mainLimit = rateLimits
    ? parseLimitItem(rateLimits, 'main', 'ChatGPT', nowMs)
    : cap
      ? parseLimitItem(
          {
            allowed: cap.allowed,
            limit_reached: cap.limit_reached,
            primary_window:
              cap.limit_reached === true || cap.allowed === false
                ? {
                    used_percent: 100,
                    limit_window_seconds: cap.window_seconds ?? cap.limit_window_seconds ?? null,
                    reset_after_seconds: cap.reset_after_seconds ?? null,
                    reset_at: cap.reset_at ?? null,
                  }
                : null,
          },
          'main',
          asNonEmptyString(detailRecord?.model) || 'ChatGPT',
          nowMs,
        )
      : null;

  const resetInfo = normalizeResetAt(
    cap?.reset_at ?? raw.reset_at,
    cap?.reset_after_seconds ?? raw.reset_after_seconds,
    nowMs,
  );
  const message =
    asNonEmptyString(cap?.message) ??
    asNonEmptyString(raw.message) ??
    (typeof raw.detail === 'string' ? asNonEmptyString(raw.detail) : null);
  const model = asNonEmptyString(detailRecord?.model ?? raw.model);
  const planType = asNonEmptyString(detailRecord?.tier ?? raw.plan_type);

  const isLimited =
    cap?.limit_reached === true ||
    cap?.allowed === false ||
    raw.code === 'rate_limit_exceeded' ||
    Boolean(message);

  const alert: ChatGPTQuotaRateLimitAlert | null = isLimited
    ? {
        model: model ?? undefined,
        message: message ?? undefined,
        resetAt: resetInfo.resetAt,
        recordedAt: nowMs,
      }
    : null;

  if (!mainLimit && !alert) return null;

  return { mainLimit, alert, planType };
}

function hydrateWindowForNow(
  window: ChatGPTQuotaWindow | null,
  nowMs: number,
): ChatGPTQuotaWindow | null {
  if (!window) return null;
  if (window.resetAt !== null) {
    const remainingSec = Math.round((window.resetAt - nowMs) / 1000);
    if (remainingSec <= 0) {
      return {
        ...window,
        usedPercent: 0,
        remainingPercent: 100,
        resetAfterSeconds: 0,
      };
    }
    return {
      ...window,
      resetAfterSeconds: remainingSec,
    };
  }
  return window;
}

function hydrateLimitForNow(
  limit: ChatGPTQuotaLimitItem | null,
  nowMs: number,
): ChatGPTQuotaLimitItem | null {
  if (!limit) return null;
  const primaryWindow = hydrateWindowForNow(limit.primaryWindow, nowMs);
  const secondaryWindow = hydrateWindowForNow(limit.secondaryWindow, nowMs);
  const expiredPrimary =
    limit.primaryWindow?.resetAt !== null &&
    limit.primaryWindow?.resetAt !== undefined &&
    limit.primaryWindow.resetAt <= nowMs;

  return {
    ...limit,
    primaryWindow,
    secondaryWindow,
    limitReached: expiredPrimary ? false : limit.limitReached,
    allowed: expiredPrimary ? true : limit.allowed,
  };
}

function computeLocalActivity(
  records: ChatGPTLocalSentRecord[],
  nowMs: number,
): ChatGPTQuotaLocalActivity {
  let last3h = 0;
  let last5h = 0;
  let last24h = 0;

  for (const record of records) {
    const age = nowMs - record.timestamp;
    if (age < 0) continue;
    if (age <= TWENTY_FOUR_HOURS_MS) last24h += 1;
    if (age <= FIVE_HOURS_MS) last5h += 1;
    if (age <= THREE_HOURS_MS) last3h += 1;
  }

  return { last3h, last5h, last24h };
}

async function readLocalSentRecords(): Promise<ChatGPTLocalSentRecord[]> {
  try {
    const result = await browser.storage.local.get([CHATGPT_LOCAL_SENT_RECORDS_STORAGE_KEY]);
    const raw = result[CHATGPT_LOCAL_SENT_RECORDS_STORAGE_KEY];
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (item): item is ChatGPTLocalSentRecord =>
        isRecord(item) && typeof item.timestamp === 'number' && Number.isFinite(item.timestamp),
    );
  } catch {
    return [];
  }
}

async function readStoredQuotaSnapshot(): Promise<StoredQuotaSnapshot | null> {
  try {
    const result = await browser.storage.local.get([CHATGPT_QUOTA_SNAPSHOT_STORAGE_KEY]);
    const raw = result[CHATGPT_QUOTA_SNAPSHOT_STORAGE_KEY];
    if (!isRecord(raw)) return null;
    return raw as unknown as StoredQuotaSnapshot;
  } catch {
    return null;
  }
}

export async function recordLocalMessageSent(
  model?: string,
  nowMs = Date.now(),
): Promise<ChatGPTQuotaLocalActivity> {
  const existing = await readLocalSentRecords();
  const cutoff = nowMs - SEVEN_DAYS_MS;
  const pruned = existing.filter((item) => item.timestamp >= cutoff);
  pruned.push({
    timestamp: nowMs,
    model: model ? model.slice(0, 64) : undefined,
  });
  const trimmed =
    pruned.length > MAX_LOCAL_SENT_RECORDS ? pruned.slice(-MAX_LOCAL_SENT_RECORDS) : pruned;

  await browser.storage.local.set({ [CHATGPT_LOCAL_SENT_RECORDS_STORAGE_KEY]: trimmed });
  return computeLocalActivity(trimmed, nowMs);
}

export async function saveChatGPTQuotaFromWham(
  raw: unknown,
  nowMs = Date.now(),
): Promise<ChatGPTQuotaSnapshot | null> {
  const parsed = parseWhamUsageResponse(raw, nowMs);
  if (!parsed) return null;

  const existing = await readStoredQuotaSnapshot();
  const nextStored: StoredQuotaSnapshot = {
    ...parsed,
    rateLimitAlert:
      parsed.mainLimit?.limitReached === false ? null : (existing?.rateLimitAlert ?? null),
  };

  await browser.storage.local.set({ [CHATGPT_QUOTA_SNAPSHOT_STORAGE_KEY]: nextStored });
  return getChatGPTQuotaSnapshot(nowMs);
}

export async function saveChatGPTQuotaAlert(
  raw: unknown,
  nowMs = Date.now(),
): Promise<ChatGPTQuotaSnapshot | null> {
  const parsed = parseMessageCapPayload(raw, nowMs);
  if (!parsed) return null;

  const existing = await readStoredQuotaSnapshot();
  const nextStored: StoredQuotaSnapshot = {
    planType: parsed.planType ?? existing?.planType ?? null,
    mainLimit: parsed.mainLimit ?? existing?.mainLimit ?? null,
    additionalLimits: existing?.additionalLimits ?? [],
    codeReviewLimit: existing?.codeReviewLimit ?? null,
    credits: existing?.credits ?? null,
    rateLimitAlert: parsed.alert ?? existing?.rateLimitAlert ?? null,
    updatedAt: nowMs,
    source: existing?.source === 'wham' && !parsed.mainLimit ? 'wham' : 'rate_limit',
  };

  await browser.storage.local.set({ [CHATGPT_QUOTA_SNAPSHOT_STORAGE_KEY]: nextStored });
  return getChatGPTQuotaSnapshot(nowMs);
}

export async function getChatGPTQuotaSnapshot(
  nowMs = Date.now(),
): Promise<ChatGPTQuotaSnapshot> {
  const [stored, records] = await Promise.all([
    readStoredQuotaSnapshot(),
    readLocalSentRecords(),
  ]);
  const localActivity = computeLocalActivity(records, nowMs);

  if (!stored) {
    return {
      planType: null,
      mainLimit: null,
      additionalLimits: [],
      codeReviewLimit: null,
      credits: null,
      rateLimitAlert: null,
      localActivity,
      updatedAt: null,
      source: localActivity.last24h > 0 ? 'local' : 'empty',
    };
  }

  const alertExpired =
    stored.rateLimitAlert?.resetAt !== null &&
    stored.rateLimitAlert?.resetAt !== undefined &&
    stored.rateLimitAlert.resetAt <= nowMs;

  return {
    planType: stored.planType ?? null,
    mainLimit: hydrateLimitForNow(stored.mainLimit ?? null, nowMs),
    additionalLimits: (stored.additionalLimits ?? [])
      .map((item) => hydrateLimitForNow(item, nowMs))
      .filter((item): item is ChatGPTQuotaLimitItem => Boolean(item)),
    codeReviewLimit: hydrateLimitForNow(stored.codeReviewLimit ?? null, nowMs),
    credits: stored.credits ?? null,
    rateLimitAlert: alertExpired ? null : (stored.rateLimitAlert ?? null),
    localActivity,
    updatedAt: stored.updatedAt ?? null,
    source: stored.source ?? 'wham',
  };
}

export function formatQuotaCountdown(
  resetAt: number | null,
  lang: 'zh' | 'en',
  nowMs = Date.now(),
): string {
  if (resetAt === null || !Number.isFinite(resetAt)) return '';
  const diffSeconds = Math.round((resetAt - nowMs) / 1000);
  if (diffSeconds <= 0) {
    return lang === 'zh' ? '即将重置' : 'Resetting soon';
  }

  const days = Math.floor(diffSeconds / 86400);
  const hours = Math.floor((diffSeconds % 86400) / 3600);
  const minutes = Math.max(1, Math.floor((diffSeconds % 3600) / 60));

  if (days >= 1) {
    return lang === 'zh'
      ? `${days}天${hours > 0 ? ` ${hours}小时` : ''}`
      : `${days}d${hours > 0 ? ` ${hours}h` : ''}`;
  }
  if (hours >= 1) {
    return lang === 'zh'
      ? `${hours}小时${minutes > 0 ? ` ${minutes}分` : ''}`
      : `${hours}h ${minutes}m`;
  }
  return lang === 'zh' ? `${minutes}分钟` : `${minutes}m`;
}
