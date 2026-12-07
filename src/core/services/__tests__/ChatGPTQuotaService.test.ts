import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  formatQuotaCountdown,
  getChatGPTQuotaSnapshot,
  parseMessageCapPayload,
  parseWhamUsageResponse,
  recordLocalMessageSent,
  saveChatGPTQuotaAlert,
  saveChatGPTQuotaFromWham,
} from '../ChatGPTQuotaService';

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

describe('ChatGPTQuotaService', () => {
  beforeEach(() => {
    for (const key of Object.keys(storageState)) delete storageState[key];
  });

  it('parses wham/usage primary, secondary, additional limits, and credits', () => {
    const now = 1_780_000_000_000;
    const parsed = parseWhamUsageResponse(
      {
        plan_type: 'plus',
        rate_limit: {
          allowed: true,
          limit_reached: false,
          primary_window: {
            used_percent: 24,
            limit_window_seconds: 18000,
            reset_after_seconds: 7200,
            reset_at: Math.floor((now + 7200_000) / 1000),
          },
          secondary_window: {
            used_percent: 40,
            limit_window_seconds: 604800,
            reset_after_seconds: 400000,
            reset_at: Math.floor((now + 400000_000) / 1000),
          },
        },
        additional_rate_limits: [
          {
            id: 'codex-spark',
            title: 'Codex Spark',
            primary_window: {
              used_percent: 10,
              limit_window_seconds: 18000,
              reset_after_seconds: 10000,
            },
          },
          {
            limit_name: 'Deep Research',
            rate_limit: {
              allowed: false,
              limit_reached: true,
              primary_window: {
                used_percent: 100,
                limit_window_seconds: 86400,
                reset_after_seconds: 3600,
              },
            },
          },
        ],
        credits: {
          has_credits: true,
          unlimited: false,
          balance: 120,
          overage_limit_reached: false,
        },
      },
      now,
    );

    expect(parsed).not.toBeNull();
    expect(parsed?.planType).toBe('plus');
    expect(parsed?.mainLimit?.primaryWindow?.remainingPercent).toBe(76);
    expect(parsed?.mainLimit?.primaryWindow?.windowLabel).toBe('5h');
    expect(parsed?.mainLimit?.secondaryWindow?.remainingPercent).toBe(60);
    expect(parsed?.mainLimit?.secondaryWindow?.windowLabel).toBe('7d');
    expect(parsed?.additionalLimits).toHaveLength(2);
    expect(parsed?.additionalLimits[0].primaryWindow?.remainingPercent).toBe(90);
    expect(parsed?.additionalLimits[1].limitReached).toBe(true);
    expect(parsed?.credits?.balance).toBe(120);
  });

  it('auto-heals expired quota windows when reading snapshot', async () => {
    const start = 1_780_000_000_000;
    await saveChatGPTQuotaFromWham(
      {
        plan_type: 'team',
        rate_limit: {
          allowed: false,
          limit_reached: true,
          primary_window: {
            used_percent: 100,
            limit_window_seconds: 18000,
            reset_at: Math.floor((start + 60_000) / 1000),
          },
        },
      },
      start,
    );

    const afterReset = await getChatGPTQuotaSnapshot(start + 120_000);
    expect(afterReset.mainLimit?.limitReached).toBe(false);
    expect(afterReset.mainLimit?.primaryWindow?.remainingPercent).toBe(100);
    expect(afterReset.mainLimit?.primaryWindow?.usedPercent).toBe(0);
  });

  it('parses 429 message_cap alerts and tracks local rolling activity', async () => {
    const now = 1_780_000_000_000;
    const cap = parseMessageCapPayload(
      {
        message_cap: {
          allowed: false,
          limit_reached: true,
          message: 'Cap reached',
          reset_after_seconds: 3600,
          window_seconds: 10800,
          details: { model: 'gpt-5', tier: 'plus' },
        },
      },
      now,
    );
    expect(cap?.alert?.model).toBe('gpt-5');
    expect(cap?.mainLimit?.primaryWindow?.remainingPercent).toBe(0);

    await saveChatGPTQuotaAlert(
      {
        message_cap: {
          allowed: false,
          limit_reached: true,
          message: 'Cap reached',
          reset_after_seconds: 3600,
        },
      },
      now,
    );

    await recordLocalMessageSent('gpt-5', now - 2 * 3_600_000);
    await recordLocalMessageSent('gpt-5', now - 4 * 3_600_000);
    await recordLocalMessageSent('gpt-5', now - 10 * 3_600_000);
    await recordLocalMessageSent('gpt-5', now - 8 * 86_400_000); // older than 7d, pruned

    const snapshot = await getChatGPTQuotaSnapshot(now);
    expect(snapshot.localActivity).toEqual({
      last3h: 1,
      last5h: 2,
      last24h: 3,
    });
    expect(snapshot.rateLimitAlert?.message).toBe('Cap reached');
  });

  it('formats countdowns cleanly in zh and en', () => {
    const now = 1_780_000_000_000;
    expect(formatQuotaCountdown(now + 2 * 3_600_000 + 15 * 60_000, 'zh', now)).toBe('2小时 15分');
    expect(formatQuotaCountdown(now + 2 * 3_600_000 + 15 * 60_000, 'en', now)).toBe('2h 15m');
    expect(formatQuotaCountdown(now - 1000, 'zh', now)).toBe('即将重置');
  });
});
