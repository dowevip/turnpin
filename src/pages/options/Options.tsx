import { type ReactNode, useEffect, useState } from 'react';

import { Activity, Bookmark, Cloud, NotebookPen, SlidersHorizontal } from 'lucide-react';

import {
  type ChatGPTExtensionSettings,
  type ChatGPTThemeMode,
  DEFAULT_CHATGPT_SETTINGS,
  getChatGPTSettings,
  subscribeChatGPTSettings,
  updateChatGPTSettings,
} from '@/core/services/ChatGPTSettingsService';
import { useDarkMode } from '@/hooks/useDarkMode';
import { CloudSyncSettings } from '@/pages/popup/components/CloudSyncSettings';
import { PromptVaultPanel } from '@/pages/popup/components/PromptVaultPanel';
import { QuotaOverviewCard } from '@/pages/popup/components/QuotaOverviewCard';
import { StarredPanel } from '@/pages/popup/components/StarredPanel';
import { APP_LANGUAGES, APP_LANGUAGE_LABELS, isAppLanguage } from '@/utils/language';

import { LanguageProvider, useLanguage } from '../../contexts/LanguageContext';

type Section = 'preferences' | 'prompts' | 'starred' | 'sync' | 'quota';

const FEATURE_SETTINGS = [
  {
    key: 'timelineVisible',
    zh: ['对话时间轴', '在右侧浏览、搜索和跳转到对话消息。'],
    en: ['Conversation timeline', 'Browse, search, and jump to messages from the right edge.'],
  },
  {
    key: 'quotaPillVisible',
    zh: ['顶部额度入口', '在 ChatGPT 顶部显示额度与提示词入口。'],
    en: ['Quota indicator', 'Show quota and prompt shortcuts at the top of ChatGPT.'],
  },
  {
    key: 'slashTriggerEnabled',
    zh: ['双斜杠调用提示词', '在输入框开头或空格后输入 //。'],
    en: ['Double-slash prompts', 'Type // at the start of the composer or after a space.'],
  },
  {
    key: 'hoverActionsEnabled',
    zh: ['消息悬浮操作', '将鼠标移到消息上即可收藏或存为提示词。'],
    en: ['Message hover actions', 'Hover over a message to star it or save it as a prompt.'],
  },
] as const;

function SettingRow({
  label,
  description,
  descriptionId,
  children,
}: {
  label: string;
  description?: string;
  descriptionId?: string;
  children: ReactNode;
}) {
  return (
    <label className="flex min-h-16 cursor-pointer items-center justify-between gap-4 px-4 py-3 sm:px-5">
      <span className="min-w-0">
        <span className="block text-sm font-medium">{label}</span>
        {description && (
          <span
            id={descriptionId}
            className="text-muted-foreground mt-1 block text-xs leading-relaxed"
          >
            {description}
          </span>
        )}
      </span>
      {children}
    </label>
  );
}

function Preferences() {
  const { language, setLanguage, t } = useLanguage();
  const [settings, setSettings] = useState(DEFAULT_CHATGPT_SETTINGS);
  const [saveFailed, setSaveFailed] = useState(false);
  const isChinese = language === 'zh';

  useEffect(() => {
    void getChatGPTSettings().then(setSettings);
    return subscribeChatGPTSettings(setSettings);
  }, []);

  const save = (update: Partial<ChatGPTExtensionSettings>) => {
    setSaveFailed(false);
    void updateChatGPTSettings(update).catch(() => setSaveFailed(true));
  };

  return (
    <div className="space-y-7">
      <fieldset>
        <legend className="mb-2.5 text-sm font-semibold">
          {isChinese ? 'ChatGPT 页面功能' : 'Features on ChatGPT'}
        </legend>
        <div className="bg-card divide-y overflow-hidden rounded-2xl border">
          {FEATURE_SETTINGS.map(({ key, zh, en }) => {
            const [label, description] = isChinese ? zh : en;
            return (
              <SettingRow
                key={key}
                label={label}
                description={description}
                descriptionId={`${key}-description`}
              >
                <input
                  className="ether-setting-switch"
                  type="checkbox"
                  role="switch"
                  aria-label={label}
                  aria-describedby={`${key}-description`}
                  checked={settings[key]}
                  onChange={(event) => save({ [key]: event.target.checked })}
                />
              </SettingRow>
            );
          })}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2.5 text-sm font-semibold">
          {isChinese ? '外观与语言' : 'Appearance and language'}
        </legend>
        <div className="bg-card divide-y overflow-hidden rounded-2xl border">
          <SettingRow label={isChinese ? '主题' : 'Theme'}>
            <select
              className="ether-setting-select"
              value={settings.themeMode}
              onChange={(event) => save({ themeMode: event.target.value as ChatGPTThemeMode })}
            >
              <option value="auto">{isChinese ? '自动' : 'Automatic'}</option>
              <option value="light">{isChinese ? '浅色' : 'Light'}</option>
              <option value="dark">{isChinese ? '深色' : 'Dark'}</option>
            </select>
          </SettingRow>
          <SettingRow label={isChinese ? '界面语言' : 'Language'}>
            <select
              className="ether-setting-select"
              value={language}
              onChange={(event) => {
                if (isAppLanguage(event.target.value)) setLanguage(event.target.value);
              }}
            >
              {APP_LANGUAGES.map((code) => (
                <option key={code} value={code}>
                  {APP_LANGUAGE_LABELS[code]}
                </option>
              ))}
            </select>
          </SettingRow>
        </div>
      </fieldset>
      {saveFailed && (
        <p role="alert" className="text-destructive text-sm">
          {t('saveFailed')}
        </p>
      )}
    </div>
  );
}

function OptionsContent() {
  const { language, t } = useLanguage();
  const [activeSection, setActiveSection] = useState<Section>('preferences');
  const isChinese = language === 'zh';
  const brand = t('extName');
  const pageTitle = isChinese ? '设置' : 'Settings';

  useDarkMode();

  useEffect(() => {
    document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en';
    document.title = `${brand} · ${pageTitle}`;
  }, [brand, language, pageTitle]);

  const sections = [
    {
      key: 'preferences',
      label: isChinese ? '偏好设置' : 'Preferences',
      icon: SlidersHorizontal,
      content: <Preferences />,
    },
    {
      key: 'prompts',
      label: t('cgEntryPromptVault'),
      icon: NotebookPen,
      content: <PromptVaultPanel mode="manage" />,
    },
    { key: 'starred', label: t('cgEntryStarred'), icon: Bookmark, content: <StarredPanel /> },
    {
      key: 'sync',
      label: isChinese ? '备份与同步' : 'Backup and sync',
      icon: Cloud,
      content: <CloudSyncSettings embedded />,
    },
    {
      key: 'quota',
      label: isChinese ? '使用额度' : 'Usage limits',
      icon: Activity,
      content: <QuotaOverviewCard />,
    },
  ] as const;

  return (
    <div className="min-h-screen">
      <header className="bg-card border-b">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-4 sm:px-8">
          <img src="/icon-32.png" alt="" width={32} height={32} className="size-8 rounded-lg" />
          <span className="text-sm font-semibold">{brand}</span>
          <h1 className="text-muted-foreground border-l pl-3 text-sm">{pageTitle}</h1>
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl items-start gap-7 px-4 py-6 sm:px-8 md:grid-cols-[10.5rem_minmax(0,1fr)] md:gap-12 md:py-10">
        <nav
          aria-label={pageTitle}
          className="flex flex-wrap gap-1.5 border-b pb-4 md:sticky md:top-8 md:flex-col md:border-0 md:pb-0"
        >
          {sections.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              aria-current={activeSection === key ? 'page' : undefined}
              aria-controls={`ether-settings-${key}`}
              onClick={() => setActiveSection(key)}
              className="ether-section-link"
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              {label}
            </button>
          ))}
        </nav>

        <main className="min-w-0">
          {sections.map(({ key, label, content }) => (
            <section
              key={key}
              id={`ether-settings-${key}`}
              hidden={activeSection !== key}
              aria-labelledby={`ether-heading-${key}`}
            >
              <h2
                id={`ether-heading-${key}`}
                className="mb-5 text-2xl font-semibold tracking-tight"
              >
                {label}
              </h2>
              {content}
            </section>
          ))}
        </main>
      </div>
    </div>
  );
}

export default function Options() {
  return (
    <LanguageProvider>
      <OptionsContent />
    </LanguageProvider>
  );
}
