import React, { useEffect, useRef, useState } from 'react';

import {
  buildChatGPTMessageRegistry,
  type ChatGPTDomMessageIndexEntry,
} from '@/core/adapters/chatgptAdapter';
import { useLanguage } from '@/contexts/LanguageContext';

type MessageHoverActionsProps = {
  enabled: boolean;
  starredKeys: Set<string>;
  conversationId: string | null;
  onToggleStar: (entry: ChatGPTDomMessageIndexEntry) => void;
  onSaveAsPrompt: (text: string) => void;
};

type HoverState = {
  entry: ChatGPTDomMessageIndexEntry;
  top: number;
  left: number;
};

export function MessageHoverActions({
  enabled,
  starredKeys,
  conversationId,
  onToggleStar,
  onSaveAsPrompt,
}: MessageHoverActionsProps) {
  const { language } = useLanguage();
  const [hover, setHover] = useState<HoverState | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const hoveringChipRef = useRef(false);

  useEffect(() => {
    if (!enabled) {
      setHover(null);
      return;
    }

    const clearHideTimer = () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
    };

    const scheduleHide = () => {
      clearHideTimer();
      hideTimerRef.current = window.setTimeout(() => {
        if (!hoveringChipRef.current) {
          setHover(null);
        }
      }, 220);
    };

    const handleMouseOver = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest('#chatgpt-ether-shadow-host')) return;

      const messageEl = target.closest<HTMLElement>(
        '[data-message-author-role="user"], [data-message-author-role="assistant"], [data-turn="user"], [data-turn="assistant"]',
      );
      if (!messageEl) {
        scheduleHide();
        return;
      }

      clearHideTimer();
      const entries = buildChatGPTMessageRegistry();
      const matched = entries.find(
        (entry) =>
          entry.element === messageEl ||
          entry.turnElement === messageEl ||
          entry.turnElement.contains(messageEl),
      );
      if (!matched || !matched.normalizedText) return;

      const rect = matched.turnElement.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const top = Math.max(58, Math.min(window.innerHeight - 48, rect.top + 6));
      const left = Math.max(16, Math.min(window.innerWidth - 210, rect.right - 168));
      setHover({ entry: matched, top, left });
    };

    const handleScroll = () => {
      if (!hoveringChipRef.current) setHover(null);
    };

    document.addEventListener('mouseover', handleMouseOver, true);
    window.addEventListener('scroll', handleScroll, true);

    return () => {
      clearHideTimer();
      document.removeEventListener('mouseover', handleMouseOver, true);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [enabled]);

  if (!enabled || !hover) return null;

  const { entry } = hover;
  const starKey = conversationId
    ? `${conversationId}:${entry.role}:${entry.messageId || entry.turnId || entry.anchor}`
    : '';
  const isStarred = Boolean(starKey && starredKeys.has(starKey));

  return (
    <div
      className="ce-hover-chip"
      style={{ top: `${hover.top}px`, left: `${hover.left}px` }}
      onMouseEnter={() => {
        hoveringChipRef.current = true;
      }}
      onMouseLeave={() => {
        hoveringChipRef.current = false;
        setHover(null);
      }}
    >
      <button
        type="button"
        className={`ce-hover-chip-btn ${isStarred ? 'starred' : ''}`}
        onClick={() => onToggleStar(entry)}
      >
        <span>{isStarred ? '★' : '☆'}</span>
        <span>
          {isStarred
            ? language === 'zh'
              ? '已收藏'
              : 'Starred'
            : language === 'zh'
              ? '收藏'
              : 'Star'}
        </span>
      </button>
      <button
        type="button"
        className="ce-hover-chip-btn"
        onClick={() => onSaveAsPrompt(entry.normalizedText)}
      >
        <span>+</span>
        <span>{language === 'zh' ? '存提示词' : 'Save prompt'}</span>
      </button>
    </div>
  );
}
