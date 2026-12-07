import { CHATGPT_PROMPT_VAULT_STORAGE_KEY } from '@/core/services/ChatGPTPromptVaultService';
import { getChatGPTQuotaSnapshot } from '@/core/services/ChatGPTQuotaService';
import { CHATGPT_STARRED_MESSAGES_STORAGE_KEY } from '@/core/services/ChatGPTStarredService';
import {
  exportChatGPTSyncPayload,
  importChatGPTSyncPayload,
  validateChatGPTSyncPayload,
} from '@/core/services/ChatGPTSyncPayloadService';
import { googleDriveSyncService } from '@/core/services/GoogleDriveSyncService';
import type { ChatGPTQuotaSnapshot } from '@/core/types/quota';
import type { ChatGPTSyncImportMode, SyncMessage, SyncResponse } from '@/core/types/sync';

type RuntimeMessage = SyncMessage | { type?: string; payload?: Record<string, unknown> };

const HANDLED_MESSAGES = new Set([
  'gv.sync.authenticate',
  'gv.sync.signOut',
  'gv.sync.getState',
  'gv.sync.setMode',
  'gv.chatgpt.sync.upload',
  'gv.chatgpt.sync.download',
  'gv.chatgpt.sync.getState',
  'gv.chatgpt.quota.refresh',
  'gv.openPopup',
]);

const AUTO_SYNC_WATCHED_KEYS = new Set([
  CHATGPT_PROMPT_VAULT_STORAGE_KEY,
  CHATGPT_STARRED_MESSAGES_STORAGE_KEY,
]);
const AUTO_SYNC_DEBOUNCE_MS = 12_000;

let autoSyncTimer: ReturnType<typeof setTimeout> | null = null;
let suppressAutoSyncUntil = 0;

function scheduleAutoSyncUpload(): void {
  if (Date.now() < suppressAutoSyncUntil) return;
  if (autoSyncTimer !== null) {
    clearTimeout(autoSyncTimer);
  }
  autoSyncTimer = setTimeout(() => {
    autoSyncTimer = null;
    void runSilentAutoSync();
  }, AUTO_SYNC_DEBOUNCE_MS);
}

async function runSilentAutoSync(): Promise<void> {
  try {
    const state = await googleDriveSyncService.getState();
    if (state.mode !== 'auto' || !state.isAuthenticated || state.isSyncing) return;

    const payload = await exportChatGPTSyncPayload();
    if (!validateChatGPTSyncPayload(payload)) return;
    await googleDriveSyncService.uploadChatGPTPayload(payload, false);
  } catch (error) {
    console.warn('[ChatGPT Ether Background] Auto-sync skipped:', error);
  }
}

chrome.storage?.onChanged?.addListener((changes, areaName) => {
  if (areaName !== 'local') return;
  const changed = Object.keys(changes).some((key) => AUTO_SYNC_WATCHED_KEYS.has(key));
  if (changed) {
    scheduleAutoSyncUpload();
  }
});

chrome.runtime.onMessage.addListener((message: RuntimeMessage, _sender, sendResponse) => {
  if (!message?.type || !HANDLED_MESSAGES.has(message.type)) {
    return false;
  }

  void handleMessage(message)
    .then((response) => sendResponse(response))
    .catch(async (error) => {
      const state = await googleDriveSyncService.getState().catch(() => undefined);
      sendResponse({
        ok: false,
        error: error instanceof Error ? error.message : '操作失败',
        state,
      } satisfies SyncResponse);
    });

  return true;
});

async function refreshQuotaFromOpenChatGPTTab(): Promise<{
  ok: boolean;
  snapshot: ChatGPTQuotaSnapshot;
  refreshedFromTab: boolean;
}> {
  let refreshedFromTab = false;
  try {
    const tabs = await chrome.tabs.query({ url: ['https://chatgpt.com/*'] });
    const targetTab = tabs.find((tab) => tab.active) ?? tabs[0];
    if (targetTab?.id) {
      await chrome.tabs
        .sendMessage(targetTab.id, {
          type: 'gv.chatgpt.quota.refresh',
          payload: { force: true },
        })
        .catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 900));
      refreshedFromTab = true;
    }
  } catch {
    refreshedFromTab = false;
  }

  const snapshot = await getChatGPTQuotaSnapshot();
  return { ok: true, snapshot, refreshedFromTab };
}

async function handleMessage(
  message: RuntimeMessage,
): Promise<
  SyncResponse | { ok: boolean; snapshot?: ChatGPTQuotaSnapshot; refreshedFromTab?: boolean }
> {
  switch (message.type) {
    case 'gv.sync.authenticate': {
      const interactive = message.payload?.interactive !== false;
      const ok = await googleDriveSyncService.authenticate(interactive);
      const state = ok
        ? await googleDriveSyncService.refreshChatGPTCloudState(false)
        : await googleDriveSyncService.getState();
      return {
        ok,
        state,
      };
    }

    case 'gv.sync.signOut': {
      await googleDriveSyncService.signOut();
      return {
        ok: true,
        state: await googleDriveSyncService.getState(),
      };
    }

    case 'gv.sync.getState':
    case 'gv.chatgpt.sync.getState': {
      return {
        ok: true,
        state: await googleDriveSyncService.refreshChatGPTCloudState(false),
      };
    }

    case 'gv.sync.setMode': {
      const mode = message.payload?.mode;
      if (mode !== 'disabled' && mode !== 'manual' && mode !== 'auto') {
        return {
          ok: false,
          error: '无效的同步模式',
          state: await googleDriveSyncService.getState(),
        };
      }
      await googleDriveSyncService.setMode(mode);
      return {
        ok: true,
        state: await googleDriveSyncService.getState(),
      };
    }

    case 'gv.chatgpt.sync.upload': {
      const payload = await exportChatGPTSyncPayload();
      const validation = validateChatGPTSyncPayload(payload);
      if (!validation) {
        return {
          ok: false,
          error: '本地同步数据格式校验失败',
          state: await googleDriveSyncService.getState(),
        };
      }

      const ok = await googleDriveSyncService.uploadChatGPTPayload(payload, true);
      const state = await googleDriveSyncService.getState();
      return {
        ok,
        error: ok ? undefined : (state.error ?? '上传失败'),
        state,
      };
    }

    case 'gv.chatgpt.sync.download': {
      const payload = await googleDriveSyncService.downloadChatGPTPayload(true);
      if (!payload) {
        const state = await googleDriveSyncService.getState();
        return {
          ok: false,
          error: state.error ?? '从云端拉取失败',
          state,
        };
      }

      const validation = validateChatGPTSyncPayload(payload);
      if (!validation) {
        return {
          ok: false,
          error: '云端同步数据格式校验失败',
          state: await googleDriveSyncService.getState(),
        };
      }

      const overwrite =
        message.payload?.overwrite === true || message.payload?.mode === 'overwrite';
      const mode: ChatGPTSyncImportMode = overwrite ? 'overwrite' : 'merge';
      suppressAutoSyncUntil = Date.now() + 5_000;
      await importChatGPTSyncPayload(payload, { mode });
      return {
        ok: true,
        data: payload,
        state: await googleDriveSyncService.getState(),
      };
    }

    case 'gv.chatgpt.quota.refresh': {
      return refreshQuotaFromOpenChatGPTTab();
    }

    case 'gv.openPopup': {
      try {
        if (chrome.action?.openPopup) {
          await chrome.action.openPopup();
          return { ok: true };
        }
        return { ok: false };
      } catch {
        return { ok: false };
      }
    }

    default:
      return { ok: false, error: '未知消息类型' };
  }
}
