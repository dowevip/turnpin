import browser from 'webextension-polyfill';

export type ChatGPTThemeMode = 'auto' | 'light' | 'dark';

export type ChatGPTExtensionSettings = {
  timelineVisible: boolean;
  timelineWidth: number;
  timelinePinned: boolean;
  quotaPillVisible: boolean;
  slashTriggerEnabled: boolean;
  hoverActionsEnabled: boolean;
  themeMode: ChatGPTThemeMode;
};

export const CHATGPT_SETTINGS_STORAGE_KEYS = {
  TIMELINE_VISIBLE: 'chatgptEther.timeline.visible',
  TIMELINE_WIDTH: 'chatgptEther.timeline.width',
  TIMELINE_PINNED: 'chatgptEther.timeline.pinned',
  QUOTA_PILL_VISIBLE: 'chatgptEther.quotaPill.visible',
  SLASH_TRIGGER_ENABLED: 'chatgptEther.slashTrigger.enabled',
  HOVER_ACTIONS_ENABLED: 'chatgptEther.hoverActions.enabled',
  THEME_MODE: 'chatgptEther.themeMode',
  LEGACY_DARK_MODE: 'darkMode',
} as const;

export const DEFAULT_CHATGPT_SETTINGS: ChatGPTExtensionSettings = {
  timelineVisible: true,
  timelineWidth: 288,
  timelinePinned: false,
  quotaPillVisible: true,
  slashTriggerEnabled: true,
  hoverActionsEnabled: true,
  themeMode: 'auto',
};

const ALL_SETTING_KEYS = Object.values(CHATGPT_SETTINGS_STORAGE_KEYS);

export function clampTimelineWidth(width: unknown): number {
  const num = Number(width);
  if (!Number.isFinite(num)) return DEFAULT_CHATGPT_SETTINGS.timelineWidth;
  return Math.min(440, Math.max(220, Math.round(num)));
}

export function normalizeThemeMode(value: unknown, legacyDarkMode?: unknown): ChatGPTThemeMode {
  if (value === 'auto' || value === 'light' || value === 'dark') {
    return value;
  }
  if (legacyDarkMode === true || legacyDarkMode === 'true') return 'dark';
  if (legacyDarkMode === false || legacyDarkMode === 'false') return 'light';
  return 'auto';
}

export async function getChatGPTSettings(): Promise<ChatGPTExtensionSettings> {
  try {
    const raw = await browser.storage.local.get(ALL_SETTING_KEYS);
    return {
      timelineVisible: raw[CHATGPT_SETTINGS_STORAGE_KEYS.TIMELINE_VISIBLE] !== false,
      timelineWidth: clampTimelineWidth(raw[CHATGPT_SETTINGS_STORAGE_KEYS.TIMELINE_WIDTH]),
      timelinePinned: raw[CHATGPT_SETTINGS_STORAGE_KEYS.TIMELINE_PINNED] === true,
      quotaPillVisible: raw[CHATGPT_SETTINGS_STORAGE_KEYS.QUOTA_PILL_VISIBLE] !== false,
      slashTriggerEnabled: raw[CHATGPT_SETTINGS_STORAGE_KEYS.SLASH_TRIGGER_ENABLED] !== false,
      hoverActionsEnabled: raw[CHATGPT_SETTINGS_STORAGE_KEYS.HOVER_ACTIONS_ENABLED] !== false,
      themeMode: normalizeThemeMode(
        raw[CHATGPT_SETTINGS_STORAGE_KEYS.THEME_MODE],
        raw[CHATGPT_SETTINGS_STORAGE_KEYS.LEGACY_DARK_MODE],
      ),
    };
  } catch {
    return { ...DEFAULT_CHATGPT_SETTINGS };
  }
}

export async function updateChatGPTSettings(
  partial: Partial<ChatGPTExtensionSettings>,
): Promise<ChatGPTExtensionSettings> {
  const update: Record<string, unknown> = {};

  if (typeof partial.timelineVisible === 'boolean') {
    update[CHATGPT_SETTINGS_STORAGE_KEYS.TIMELINE_VISIBLE] = partial.timelineVisible;
  }
  if (typeof partial.timelineWidth === 'number') {
    update[CHATGPT_SETTINGS_STORAGE_KEYS.TIMELINE_WIDTH] = clampTimelineWidth(partial.timelineWidth);
  }
  if (typeof partial.timelinePinned === 'boolean') {
    update[CHATGPT_SETTINGS_STORAGE_KEYS.TIMELINE_PINNED] = partial.timelinePinned;
  }
  if (typeof partial.quotaPillVisible === 'boolean') {
    update[CHATGPT_SETTINGS_STORAGE_KEYS.QUOTA_PILL_VISIBLE] = partial.quotaPillVisible;
  }
  if (typeof partial.slashTriggerEnabled === 'boolean') {
    update[CHATGPT_SETTINGS_STORAGE_KEYS.SLASH_TRIGGER_ENABLED] = partial.slashTriggerEnabled;
  }
  if (typeof partial.hoverActionsEnabled === 'boolean') {
    update[CHATGPT_SETTINGS_STORAGE_KEYS.HOVER_ACTIONS_ENABLED] = partial.hoverActionsEnabled;
  }
  if (partial.themeMode) {
    update[CHATGPT_SETTINGS_STORAGE_KEYS.THEME_MODE] = partial.themeMode;
  }

  if (Object.keys(update).length > 0) {
    await browser.storage.local.set(update);
  }

  return getChatGPTSettings();
}

export function subscribeChatGPTSettings(
  callback: (settings: ChatGPTExtensionSettings) => void,
): () => void {
  const watchedKeys = new Set<string>(ALL_SETTING_KEYS);
  const listener = (
    changes: Record<string, browser.Storage.StorageChange>,
    areaName: string,
  ) => {
    if (areaName !== 'local') return;
    const hasRelevantChange = Object.keys(changes).some((key) => watchedKeys.has(key));
    if (!hasRelevantChange) return;
    void getChatGPTSettings().then(callback);
  };

  browser.storage.onChanged.addListener(listener);
  return () => {
    browser.storage.onChanged.removeListener(listener);
  };
}
