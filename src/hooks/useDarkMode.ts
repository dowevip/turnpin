import React, { useCallback, useEffect, useState } from 'react';

import {
  getChatGPTSettings,
  subscribeChatGPTSettings,
  updateChatGPTSettings,
} from '@/core/services/ChatGPTSettingsService';

function resolveSystemDark(): boolean {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
}

export function useDarkMode() {
  const [isDark, setIsDark] = useState(() => {
    const saved = localStorage.getItem('darkMode');
    if (saved === 'true') return true;
    if (saved === 'false') return false;
    return resolveSystemDark();
  });

  useEffect(() => {
    let active = true;
    const syncFromSettings = async () => {
      const settings = await getChatGPTSettings();
      if (!active) return;
      const nextDark =
        settings.themeMode === 'dark'
          ? true
          : settings.themeMode === 'light'
            ? false
            : resolveSystemDark();
      setIsDark(nextDark);
    };
    void syncFromSettings();

    const unsubscribe = subscribeChatGPTSettings((settings) => {
      if (!active) return;
      const nextDark =
        settings.themeMode === 'dark'
          ? true
          : settings.themeMode === 'light'
            ? false
            : resolveSystemDark();
      setIsDark(nextDark);
    });

    const mediaQuery = window.matchMedia?.('(prefers-color-scheme: dark)');
    const handleMediaChange = () => {
      void syncFromSettings();
    };
    mediaQuery?.addEventListener('change', handleMediaChange);

    return () => {
      active = false;
      unsubscribe();
      mediaQuery?.removeEventListener('change', handleMediaChange);
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    localStorage.setItem('darkMode', String(isDark));
  }, [isDark]);

  const toggleDarkMode = useCallback(
    (event?: React.MouseEvent) => {
      const nextDark = !isDark;

      const applyTheme = () => {
        document.documentElement.classList.toggle('dark', nextDark);
        localStorage.setItem('darkMode', String(nextDark));
        setIsDark(nextDark);
        void updateChatGPTSettings({ themeMode: nextDark ? 'dark' : 'light' });
      };

      const startViewTransition = (
        document as { startViewTransition?: (cb: () => void) => { ready: Promise<void> } }
      ).startViewTransition;
      if (
        !event ||
        !startViewTransition ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        applyTheme();
        return;
      }

      const x = event.clientX;
      const y = event.clientY;
      const endRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y),
      );

      const transition = startViewTransition.call(document, applyTheme);
      transition.ready.then(() => {
        document.documentElement.animate(
          {
            clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${endRadius}px at ${x}px ${y}px)`],
          },
          {
            duration: 380,
            easing: 'ease-in-out',
            pseudoElement: '::view-transition-new(root)',
          },
        );
      });
    },
    [isDark],
  );

  return { isDark, toggleDarkMode };
}
