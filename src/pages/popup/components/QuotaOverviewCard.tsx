import React, { useCallback, useEffect, useState } from 'react';

import { RefreshCw } from 'lucide-react';
import browser from 'webextension-polyfill';

import { useLanguage } from '@/contexts/LanguageContext';
import {
  CHATGPT_LOCAL_SENT_RECORDS_STORAGE_KEY,
  CHATGPT_QUOTA_SNAPSHOT_STORAGE_KEY,
  formatQuotaCountdown,
  getChatGPTQuotaSnapshot,
} from '@/core/services/ChatGPTQuotaService';
import type { ChatGPTQuotaLimitItem, ChatGPTQuotaSnapshot, ChatGPTQuotaWindow } from '@/core/types/quota';
import { cn } from '@/lib/utils';

const EMPTY_QUOTA: ChatGPTQuotaSnapshot = {
  planType: null,
  mainLimit: null,
  additionalLimits: [],
  codeReviewLimit: null,
  credits: null,
  rateLimitAlert: null,
  localActivity: { last3h: 0, last5h: 0, last24h: 0 },
  updatedAt: null,
  source: 'empty',
};

function barColorClass(remainingPercent: number, limitReached = false): string {
  if (limitReached || remainingPercent <= 15) return 'bg-rose-500';
  if (remainingPercent <= 40) return 'bg-amber-500';
  return 'bg-emerald-500';
}

function QuotaWindowBar({
  label,
  windowData,
  limitReached,
  lang,
}: {
  label: string;
  windowData: ChatGPTQuotaWindow;
  limitReached: boolean;
  lang: 'zh' | 'en';
}) {
  const countdown = formatQuotaCountdown(windowData.resetAt, lang);
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="truncate font-medium text-foreground">
          {label} ({windowData.windowLabel})
        </span>
        <span className="shrink-0 tabular-nums text-muted-foreground">
          {lang === 'zh'
            ? `剩余 ${windowData.remainingPercent}%`
            : `${windowData.remainingPercent}% left`}
          {countdown ? ` · ${countdown}` : ''}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
        <div
          className={cn(
            'h-full rounded-full transition-all duration-300',
            barColorClass(windowData.remainingPercent, limitReached),
          )}
          style={{ width: `${windowData.remainingPercent}%` }}
        />
      </div>
    </div>
  );
}

function renderLimitRows(item: ChatGPTQuotaLimitItem, lang: 'zh' | 'en') {
  return (
    <React.Fragment key={item.id}>
      {item.primaryWindow && (
        <QuotaWindowBar
          label={item.title}
          windowData={item.primaryWindow}
          limitReached={item.limitReached}
          lang={lang}
        />
      )}
      {item.secondaryWindow && (
        <QuotaWindowBar
          label={lang === 'zh' ? `${item.title} 周期` : `${item.title} Secondary`}
          windowData={item.secondaryWindow}
          limitReached={item.limitReached}
          lang={lang}
        />
      )}
    </React.Fragment>
  );
}

export function QuotaOverviewCard({ className }: { className?: string }) {
  const { language, t } = useLanguage();
  const [snapshot, setSnapshot] = useState<ChatGPTQuotaSnapshot>(EMPTY_QUOTA);
  const [refreshing, setRefreshing] = useState(false);

  const loadSnapshot = useCallback(async () => {
    const next = await getChatGPTQuotaSnapshot();
    setSnapshot(next);
  }, []);

  useEffect(() => {
    void loadSnapshot();
    const listener = (
      changes: Record<string, browser.Storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName !== 'local') return;
      if (
        changes[CHATGPT_QUOTA_SNAPSHOT_STORAGE_KEY] ||
        changes[CHATGPT_LOCAL_SENT_RECORDS_STORAGE_KEY]
      ) {
        void loadSnapshot();
      }
    };
    browser.storage.onChanged.addListener(listener);
    return () => browser.storage.onChanged.removeListener(listener);
  }, [loadSnapshot]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const response = (await chrome.runtime.sendMessage({
        type: 'gv.chatgpt.quota.refresh',
      })) as { ok?: boolean; snapshot?: ChatGPTQuotaSnapshot } | undefined;
      if (response?.snapshot) {
        setSnapshot(response.snapshot);
      } else {
        await loadSnapshot();
      }
    } catch {
      await loadSnapshot();
    } finally {
      setRefreshing(false);
    }
  };

  const hasOfficialWindows = Boolean(
    snapshot.mainLimit || snapshot.additionalLimits.length > 0 || snapshot.codeReviewLimit,
  );

  return (
    <div
      className={cn(
        'rounded-xl border border-border bg-card p-3.5 text-card-foreground',
        className,
      )}
    >
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-semibold">{t('quotaTitle')}</span>
          {snapshot.planType && (
            <span className="rounded-full border border-border bg-secondary px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              {snapshot.planType}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => void handleRefresh()}
          disabled={refreshing}
          className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-50"
          title={t('refresh')}
        >
          <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
        </button>
      </div>

      {snapshot.rateLimitAlert && (
        <div className="mb-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-600 dark:text-rose-400">
          {snapshot.rateLimitAlert.message || t('quotaLimitReached')}
          {snapshot.rateLimitAlert.resetAt
            ? ` (${formatQuotaCountdown(snapshot.rateLimitAlert.resetAt, language)})`
            : ''}
        </div>
      )}

      {hasOfficialWindows ? (
        <div className="space-y-2.5">
          {snapshot.mainLimit && renderLimitRows(snapshot.mainLimit, language)}
          {snapshot.additionalLimits.map((item) => renderLimitRows(item, language))}
          {snapshot.codeReviewLimit && renderLimitRows(snapshot.codeReviewLimit, language)}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">{t('quotaNoOfficialYet')}</p>
      )}

      <div className="mt-2.5 flex items-center justify-between border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
        <span>
          {language === 'zh'
            ? `近 3h: ${snapshot.localActivity.last3h} 条 · 24h: ${snapshot.localActivity.last24h} 条`
            : `3h: ${snapshot.localActivity.last3h} msgs · 24h: ${snapshot.localActivity.last24h}`}
        </span>
        {snapshot.updatedAt && (
          <span>
            {new Date(snapshot.updatedAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </span>
        )}
      </div>
    </div>
  );
}
