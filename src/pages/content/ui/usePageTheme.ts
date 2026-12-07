import { useEffect, useState } from 'react';

import type { ChatGPTThemeMode } from '@/core/services/ChatGPTSettingsService';

function detectPageDark(): boolean {
  const html = document.documentElement;
  if (html.classList.contains('dark')) return true;
  if (html.classList.contains('light')) return false;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
}

export function usePageTheme(themeMode: ChatGPTThemeMode): 'light' | 'dark' {
  const [pageDark, setPageDark] = useState<boolean>(() => detectPageDark());

  useEffect(() => {
    const update = () => setPageDark(detectPageDark());
    update();

    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'style'],
    });

    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    media?.addEventListener('change', update);

    return () => {
      observer.disconnect();
      media?.removeEventListener('change', update);
    };
  }, []);

  if (themeMode === 'dark') return 'dark';
  if (themeMode === 'light') return 'light';
  return pageDark ? 'dark' : 'light';
}
