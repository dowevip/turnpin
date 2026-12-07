import React, { useEffect, useRef, useState } from 'react';

import { formatQuotaCountdown } from '@/core/services/ChatGPTQuotaService';
import type { ChatGPTQuotaLimitItem, ChatGPTQuotaSnapshot, ChatGPTQuotaWindow } from '@/core/types/quota';
import { useLanguage } from '@/contexts/LanguageContext';

type QuotaStatusBarProps = {
  snapshot: ChatGPTQuotaSnapshot;
  visible: boolean;
  slashEnabled: boolean;
  onRefreshQuota: () => void;
  onOpenCommandPalette: () => void;
};

function getTone(remainingPercent: number | null, limitReached = false): 'ok' | 'warn' | 'low' | 'neutral' {
  if (limitReached) return 'low';
  if (remainingPercent === null) return 'neutral';
  if (remainingPercent <= 15) return 'low';
  if (remainingPercent <= 40) return 'warn';
  return 'ok';
}

function renderWindowRow(
  key: string,
  title: string,
  windowData: ChatGPTQuotaWindow,
  lang: 'zh' | 'en',
  limitReached = false,
) {
  const tone = getTone(windowData.remainingPercent, limitReached);
  const countdown = formatQuotaCountdown(windowData.resetAt, lang);

  return (
    <div key={key} className="ce-quota-row">
      <div className="ce-quota-row-meta">
        <span className="ce-quota-row-label">
          {title} ({windowData.windowLabel})
        </span>
        <span className="ce-quota-row-val">
          {lang === 'zh' ? `剩余 ${windowData.remainingPercent}%` : `${windowData.remainingPercent}% left`}
          {countdown ? ` · ${countdown}` : ''}
        </span>
      </div>
      <div className="ce-quota-bar">
        <div
          className={`ce-quota-bar-fill ${tone === 'neutral' ? 'ok' : tone}`}
          style={{ width: `${windowData.remainingPercent}%` }}
        />
      </div>
    </div>
  );
}

function renderLimitGroup(item: ChatGPTQuotaLimitItem, lang: 'zh' | 'en') {
  const rows: React.ReactNode[] = [];
  if (item.primaryWindow) {
    rows.push(
      renderWindowRow(
        `${item.id}-primary`,
        item.title,
        item.primaryWindow,
        lang,
        item.limitReached,
      ),
    );
  }
  if (item.secondaryWindow) {
    rows.push(
      renderWindowRow(
        `${item.id}-secondary`,
        lang === 'zh' ? `${item.title} 周期` : `${item.title} Secondary`,
        item.secondaryWindow,
        lang,
        item.limitReached,
      ),
    );
  }
  return rows;
}

export function QuotaStatusBar({
  snapshot,
  visible,
  slashEnabled,
  onRefreshQuota,
  onOpenCommandPalette,
}: QuotaStatusBarProps) {
  const { language, t } = useLanguage();
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!popoverOpen) return;
    const handleOutside = (event: PointerEvent) => {
      const path = event.composedPath();
      if (containerRef.current && !path.includes(containerRef.current)) {
        setPopoverOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleOutside, true);
    return () => document.removeEventListener('pointerdown', handleOutside, true);
  }, [popoverOpen]);

  if (!visible) return null;

  const primaryWindow = snapshot.mainLimit?.primaryWindow ?? null;
  const remainingPercent = primaryWindow ? primaryWindow.remainingPercent : null;
  const tone = getTone(remainingPercent, Boolean(snapshot.mainLimit?.limitReached || snapshot.rateLimitAlert));

  const pillLabel =
    remainingPercent !== null
      ? language === 'zh'
        ? `额度 ${remainingPercent}%`
        : `${remainingPercent}% left`
      : language === 'zh'
        ? `3h: ${snapshot.localActivity.last3h}条`
        : `3h: ${snapshot.localActivity.last3h}`;

  const handleRefresh = () => {
    setRefreshing(true);
    onRefreshQuota();
    window.setTimeout(() => setRefreshing(false), 1200);
  };

  return (
    <div ref={containerRef}>
      <div className="ce-status-bar">
        <button
          type="button"
          className="ce-pill"
          onClick={() => setPopoverOpen((open) => !open)}
          title={t('quotaTitle')}
        >
          <span className={`ce-quota-dot ${tone}`} />
          <span>{pillLabel}</span>
          {remainingPercent !== null && (
            <span className="ce-mini-bar">
              <span
                className={`ce-mini-bar-fill ${tone === 'neutral' ? 'ok' : tone}`}
                style={{ width: `${remainingPercent}%` }}
              />
            </span>
          )}
        </button>

        <button
          type="button"
          className="ce-pill"
          onClick={onOpenCommandPalette}
          title={t('paletteOpenHint')}
        >
          <span>{t('cgEntryPromptVault')}</span>
          <span className="ce-kbd">{slashEnabled ? '//' : 'Alt+K'}</span>
        </button>
      </div>

      {popoverOpen && (
        <div className="ce-quota-popover">
          <div className="ce-quota-head">
            <div className="ce-quota-title-row">
              <span className="ce-quota-title">{t('quotaTitle')}</span>
              {snapshot.planType && <span className="ce-badge">{snapshot.planType}</span>}
            </div>
            <button
              type="button"
              className="ce-btn-icon"
              onClick={handleRefresh}
              title={t('refresh')}
            >
              {refreshing ? '…' : '↻'}
            </button>
          </div>

          {snapshot.rateLimitAlert && (
            <div className="ce-quota-alert">
              {snapshot.rateLimitAlert.message || t('quotaLimitReached')}
              {snapshot.rateLimitAlert.resetAt
                ? ` (${formatQuotaCountdown(snapshot.rateLimitAlert.resetAt, language)})`
                : ''}
            </div>
          )}

          <div className="ce-quota-group">
            {snapshot.mainLimit && renderLimitGroup(snapshot.mainLimit, language)}
            {snapshot.additionalLimits.map((item) => renderLimitGroup(item, language))}
            {snapshot.codeReviewLimit && renderLimitGroup(snapshot.codeReviewLimit, language)}

            {!snapshot.mainLimit &&
              snapshot.additionalLimits.length === 0 &&
              !snapshot.codeReviewLimit && (
                <div className="ce-quota-row-val">
                  {language === 'zh'
                    ? '暂未获取到官方额度窗口，当前展示本机统计。发送消息或点击刷新即可更新。'
                    : 'No official quota window yet. Showing local count. Send a message or refresh.'}
                </div>
              )}

            {snapshot.credits && (
              <div className="ce-quota-row-meta">
                <span className="ce-quota-row-label">{t('quotaCredits')}</span>
                <span className="ce-quota-row-val">
                  {snapshot.credits.unlimited
                    ? t('quotaUnlimited')
                    : snapshot.credits.balance !== null
                      ? String(snapshot.credits.balance)
                      : snapshot.credits.hasCredits
                        ? t('yes')
                        : t('no')}
                </span>
              </div>
            )}
          </div>

          <div className="ce-quota-foot">
            <span>
              {language === 'zh'
                ? `近 3h: ${snapshot.localActivity.last3h} 条 · 24h: ${snapshot.localActivity.last24h} 条`
                : `3h: ${snapshot.localActivity.last3h} · 24h: ${snapshot.localActivity.last24h}`}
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
      )}
    </div>
  );
}
