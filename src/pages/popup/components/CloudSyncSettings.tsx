import React, { useCallback, useEffect, useState } from 'react';

import type { SyncMode, SyncState } from '@/core/types/sync';
import { DEFAULT_SYNC_STATE } from '@/core/types/sync';
import { cn } from '@/lib/utils';
import { ActionBar, ListView, PageSection, Panel } from '@/ui/components';
import { uiTokens } from '@/ui/tokens';

import { useLanguage } from '../../../contexts/LanguageContext';

type CloudSyncSettingsProps = {
  embedded?: boolean;
  onBack?: () => void;
};

type DownloadMode = 'merge' | 'overwrite';

export function CloudSyncSettings({ embedded = false, onBack }: CloudSyncSettingsProps = {}) {
  const { t, language } = useLanguage();
  const [syncState, setSyncState] = useState<SyncState>(DEFAULT_SYNC_STATE);
  const [statusMessage, setStatusMessage] = useState<{ text: string; kind: 'ok' | 'err' } | null>(
    null,
  );
  const [isUploading, setIsUploading] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isAuthorizing, setIsAuthorizing] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [downloadMode, setDownloadMode] = useState<DownloadMode | null>(null);

  const isChineseLanguage = language.startsWith('zh');

  const refreshChatGPTSyncState = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const response = (await chrome.runtime.sendMessage({
        type: 'gv.chatgpt.sync.getState',
      })) as { ok?: boolean; state?: SyncState; error?: string } | undefined;

      if (response?.state) setSyncState(response.state);
      if (!response?.ok && response?.error) {
        setStatusMessage({
          text: t('syncRefreshFailed').replace('{error}', response.error),
          kind: 'err',
        });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : t('unknownError');
      setStatusMessage({ text: t('syncRefreshFailed').replace('{error}', message), kind: 'err' });
    } finally {
      setIsRefreshing(false);
    }
  }, [t]);

  useEffect(() => {
    void refreshChatGPTSyncState();
  }, [refreshChatGPTSyncState]);

  useEffect(() => {
    if (!statusMessage) return undefined;
    const timer = setTimeout(() => setStatusMessage(null), 3200);
    return () => clearTimeout(timer);
  }, [statusMessage]);

  const formatChatGPTTime = useCallback(
    (timestamp: number | null): string => {
      if (!timestamp) return t('never');
      return new Date(timestamp).toLocaleString(undefined, {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    },
    [t],
  );

  const handleAuthorizeGoogleDrive = useCallback(async () => {
    setStatusMessage(null);
    setIsAuthorizing(true);

    try {
      const response = (await chrome.runtime.sendMessage({
        type: 'gv.sync.authenticate',
        payload: { interactive: true },
      })) as { ok?: boolean; state?: SyncState; error?: string } | undefined;

      if (response?.state) setSyncState(response.state);
      if (!response?.ok) {
        throw new Error(
          response?.error ||
            response?.state?.error ||
            (isChineseLanguage ? 'Google Drive 授权失败。' : 'Google Drive authorization failed.'),
        );
      }

      setStatusMessage({
        text: isChineseLanguage ? 'Google Drive 授权成功。' : 'Google Drive authorization succeeded.',
        kind: 'ok',
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : isChineseLanguage
            ? 'Google Drive 授权失败。'
            : 'Google Drive authorization failed.';
      setStatusMessage({ text: message, kind: 'err' });
    } finally {
      setIsAuthorizing(false);
    }
  }, [isChineseLanguage]);

  const handleSetMode = useCallback(async (mode: SyncMode) => {
    try {
      const response = (await chrome.runtime.sendMessage({
        type: 'gv.sync.setMode',
        payload: { mode },
      })) as { ok?: boolean; state?: SyncState } | undefined;
      if (response?.state) setSyncState(response.state);
    } catch {
      // Ignore
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    try {
      const response = (await chrome.runtime.sendMessage({ type: 'gv.sync.signOut' })) as
        | { ok?: boolean; state?: SyncState; error?: string }
        | undefined;

      if (response?.state) setSyncState(response.state);
      setStatusMessage({
        text: response?.ok ? t('syncAuthCacheCleared') : response?.error || t('syncClearAuthFailed'),
        kind: response?.ok ? 'ok' : 'err',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : t('unknownError');
      setStatusMessage({
        text: t('syncClearAuthFailed').replace('{error}', message),
        kind: 'err',
      });
    }
  }, [t]);

  const handleSyncNow = useCallback(async () => {
    if (!syncState.isAuthenticated) return;

    setStatusMessage(null);
    setIsUploading(true);

    try {
      const response = (await chrome.runtime.sendMessage({
        type: 'gv.chatgpt.sync.upload',
        payload: { interactive: true },
      })) as { ok?: boolean; error?: string; state?: SyncState } | undefined;

      if (response?.state) setSyncState(response.state);
      if (!response?.ok) {
        throw new Error(response?.error || response?.state?.error || t('syncUploadFailed'));
      }
      setStatusMessage({ text: t('syncUploadSuccess'), kind: 'ok' });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : t('unknownError');
      setStatusMessage({ text: t('syncError').replace('{error}', errorMessage), kind: 'err' });
    } finally {
      setIsUploading(false);
    }
  }, [syncState.isAuthenticated, t]);

  const handleDownloadFromDrive = useCallback(
    async (mode: DownloadMode) => {
      if (!syncState.isAuthenticated) return;

      setStatusMessage(null);
      setIsDownloading(true);
      setDownloadMode(mode);

      try {
        const response = (await chrome.runtime.sendMessage({
          type: 'gv.chatgpt.sync.download',
          payload: { interactive: true, mode },
        })) as { ok?: boolean; error?: string; state?: SyncState } | undefined;

        if (response?.state) setSyncState(response.state);
        if (!response?.ok) {
          throw new Error(response?.error || response?.state?.error || t('syncDownloadFailed'));
        }
        setStatusMessage({
          text: mode === 'overwrite' ? t('syncOverwriteSuccess') : t('syncDownloadMergeSuccess'),
          kind: 'ok',
        });
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : t('unknownError');
        setStatusMessage({ text: t('syncError').replace('{error}', errorMessage), kind: 'err' });
      } finally {
        setIsDownloading(false);
        setDownloadMode(null);
      }
    },
    [syncState.isAuthenticated, t],
  );

  const busy = isAuthorizing || isUploading || isDownloading || isRefreshing || syncState.isSyncing;

  const content = (
    <div className="space-y-3">
      <PageSection title={t('syncTitle')}>
        <ListView
          variant="divided"
          emptyText="-"
          items={[
            {
              id: 'auth',
              title: <span className={uiTokens.color.textMuted}>{t('syncGoogleDriveAuthStatus')}</span>,
              meta: syncState.isAuthenticated ? t('syncAuthorized') : t('syncUnauthorized'),
            },
            {
              id: 'last-upload',
              title: <span className={uiTokens.color.textMuted}>{t('syncLastUploadTime')}</span>,
              meta: formatChatGPTTime(
                syncState.cloudUploadTimeChatGPT ?? syncState.lastUploadTimeChatGPT,
              ),
            },
            {
              id: 'last-sync',
              title: <span className={uiTokens.color.textMuted}>{t('syncLastSyncTime')}</span>,
              meta: formatChatGPTTime(syncState.lastSyncTimeChatGPT),
            },
            ...(syncState.error
              ? [
                  {
                    id: 'error',
                    title: <span className={uiTokens.color.textMuted}>{t('syncRecentError')}</span>,
                    meta: syncState.error,
                  },
                ]
              : []),
          ]}
        />

        {syncState.isAuthenticated && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-border px-2.5 py-2 text-xs">
            <span className="text-muted-foreground">
              {isChineseLanguage ? '变更后自动静默上传' : 'Auto-sync on changes'}
            </span>
            <input
              type="checkbox"
              checked={syncState.mode === 'auto'}
              onChange={(event) => void handleSetMode(event.target.checked ? 'auto' : 'manual')}
            />
          </div>
        )}

        {!syncState.isAuthenticated ? (
          <ActionBar
            actions={[
              {
                id: 'authorize',
                label: isChineseLanguage ? '授权 Google Drive' : 'Authorize Google Drive',
                tone: 'primary',
                disabled: busy,
                onClick: handleAuthorizeGoogleDrive,
              },
              {
                id: 'refresh',
                label: t('syncRefreshStatus'),
                tone: 'secondary',
                disabled: busy,
                onClick: () => void refreshChatGPTSyncState(),
              },
            ]}
          />
        ) : (
          <ActionBar
            actions={[
              {
                id: 'download',
                label: downloadMode === 'merge' ? t('syncDownloading') : t('syncDownloadMerge'),
                tone: 'primary',
                disabled: busy,
                onClick: () => handleDownloadFromDrive('merge'),
              },
              {
                id: 'upload',
                label: isUploading ? t('syncUploading') : t('syncUploadToCloud'),
                tone: 'secondary',
                disabled: busy,
                onClick: handleSyncNow,
              },
              {
                id: 'auth',
                label: t('syncClearAuthReauth'),
                tone: 'secondary',
                disabled: busy,
                onClick: handleSignOut,
              },
            ]}
          />
        )}

        <p className={cn(uiTokens.color.textMuted, uiTokens.typography.caption)}>
          {t('syncPrivacyNote')}
        </p>

        {statusMessage && (
          <p
            className={cn(
              'text-center',
              uiTokens.typography.caption,
              statusMessage.kind === 'err' ? 'text-destructive' : uiTokens.color.text,
            )}
          >
            {statusMessage.text}
          </p>
        )}
      </PageSection>
    </div>
  );

  if (embedded) return content;

  return (
    <Panel title={t('syncTitle')} subtitle={t('syncSubtitle')} onBack={onBack} backLabel={t('back')}>
      {content}
    </Panel>
  );
}
