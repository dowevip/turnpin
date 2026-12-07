import React, { useEffect, useState } from 'react';

import { Settings as SettingsIcon } from 'lucide-react';

import {
  DEFAULT_CHATGPT_SETTINGS,
  getChatGPTSettings,
  subscribeChatGPTSettings,
  updateChatGPTSettings,
  type ChatGPTExtensionSettings,
} from '@/core/services/ChatGPTSettingsService';
import { cn } from '@/lib/utils';
import { uiTokens } from '@/ui/tokens';

import { DarkModeToggle } from '../../components/DarkModeToggle';
import { LanguageSwitcher } from '../../components/LanguageSwitcher';
import { Button } from '../../components/ui/button';
import { useLanguage } from '../../contexts/LanguageContext';
import { CloudSyncSettings } from './components/CloudSyncSettings';
import { PromptVaultPanel } from './components/PromptVaultPanel';
import { QuotaOverviewCard } from './components/QuotaOverviewCard';
import { StarredPanel } from './components/StarredPanel';

type PopupTab = 'prompts' | 'starred' | 'settings';

export function Popup() {
  const { t, language, setLanguage } = useLanguage();
  const [activeTab, setActiveTab] = useState<PopupTab>('prompts');
  const [settings, setSettings] = useState<ChatGPTExtensionSettings>(DEFAULT_CHATGPT_SETTINGS);

  useEffect(() => {
    if (language !== 'zh' && language !== 'en') {
      void setLanguage('en');
    }
  }, [language, setLanguage]);

  useEffect(() => {
    void getChatGPTSettings().then(setSettings);
    return subscribeChatGPTSettings(setSettings);
  }, []);

  const toggleSetting = (
    key: 'timelineVisible' | 'quotaPillVisible' | 'slashTriggerEnabled' | 'hoverActionsEnabled',
  ) => {
    void updateChatGPTSettings({ [key]: !settings[key] });
  };

  return (
    <div className={cn(uiTokens.color.app, uiTokens.layout.popupWidth, 'flex max-h-[600px] flex-col overflow-hidden')}>
      {/* Compact Header */}
      <header className="flex items-center justify-between border-b border-border/70 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <img src="/icon-32.png" alt="" width={24} height={24} className="size-6 shrink-0" />
          <h1 className="text-[15px] font-semibold tracking-tight">{t('extName')}</h1>
          <span className="rounded-full bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
            v2
          </span>
        </div>
        <div className="flex items-center gap-0.5">
          <LanguageSwitcher />
          <DarkModeToggle />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            title={t('optionsPageSubtitle')}
            onClick={() => void chrome.runtime?.openOptionsPage?.()}
          >
            <SettingsIcon className="h-4 w-4" />
          </Button>
        </div>
      </header>

      {/* Scrollable Body */}
      <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
        <QuotaOverviewCard />

        {/* 3-Tab Segmented Switcher */}
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-secondary p-1">
          {(
            [
              ['prompts', t('cgEntryPromptVault')],
              ['starred', t('cgEntryStarred')],
              ['settings', language === 'zh' ? '设置与同步' : 'Settings'],
            ] as const
          ).map(([tabKey, label]) => (
            <button
              key={tabKey}
              type="button"
              onClick={() => setActiveTab(tabKey)}
              className={cn(
                'h-8 rounded-lg text-xs font-semibold transition-colors',
                activeTab === tabKey
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {activeTab === 'prompts' && <PromptVaultPanel embedded />}

        {activeTab === 'starred' && <StarredPanel />}

        {activeTab === 'settings' && (
          <div className="space-y-3">
            <div className="space-y-2 rounded-xl border border-border bg-card p-3">
              <p className="text-[13px] font-semibold">
                {language === 'zh' ? '页面内功能开关' : 'In-page Features'}
              </p>
              {(
                [
                  [
                    'timelineVisible',
                    language === 'zh' ? '右侧时间轴与对话内搜索' : 'Right-edge timeline & search',
                  ],
                  [
                    'quotaPillVisible',
                    language === 'zh' ? '顶部剩余额度与提示词胶囊' : 'Top quota & prompt pill',
                  ],
                  [
                    'slashTriggerEnabled',
                    language === 'zh' ? '输入框 // 快捷提示词' : 'Composer // prompt shortcut',
                  ],
                  [
                    'hoverActionsEnabled',
                    language === 'zh' ? '消息悬浮「收藏 / 存提示词」' : 'Message hover Star / Save button',
                  ],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex cursor-pointer items-center justify-between gap-2 py-1 text-xs"
                >
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={settings[key]}
                    onChange={() => toggleSetting(key)}
                  />
                </label>
              ))}
            </div>

            <CloudSyncSettings embedded />
          </div>
        )}
      </div>
    </div>
  );
}

export default Popup;
