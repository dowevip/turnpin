import React, { useEffect, useMemo, useRef, useState } from 'react';

import {
  buildChatGPTMessageRegistry,
  getChatGPTMainScrollContainer,
  seekAndScrollToTimelineNode,
} from '@/core/adapters/chatgptAdapter';
import type { ChatGPTTimelineNode } from '@/core/types/timeline';
import { useLanguage } from '@/contexts/LanguageContext';

type TimelineFilter = 'all' | 'user' | 'starred';

type TimelineDrawerProps = {
  nodes: ChatGPTTimelineNode[];
  visible: boolean;
  pinned: boolean;
  width: number;
  conversationId: string | null;
  starredKeys: Set<string>;
  onTogglePin: () => void;
  onWidthChange: (nextWidth: number) => void;
  onRefresh: () => void;
  onHide: () => void;
  onToggleStar: (node: ChatGPTTimelineNode) => void;
  onNotify: (message: string) => void;
};

function formatTimestamp(value?: number | null): string {
  if (!value || !Number.isFinite(value) || value <= 0) return '';
  const ms = value > 10_000_000_000 ? value : value * 1000;
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function getNodeStarKey(conversationId: string | null, node: ChatGPTTimelineNode): string {
  if (!conversationId) return '';
  return `${conversationId}:${node.role}:${node.messageId || node.turnId || node.messageAnchor}`;
}

function extractContextSnippet(text: string, query: string, limit = 96): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!query || normalized.length <= limit) return normalized;
  const idx = normalized.toLowerCase().indexOf(query.toLowerCase());
  if (idx < 0) return `${normalized.slice(0, limit - 3)}...`;
  const start = Math.max(0, idx - Math.floor((limit - query.length) / 2));
  const end = Math.min(normalized.length, start + limit);
  return `${start > 0 ? '...' : ''}${normalized.slice(start, end)}${end < normalized.length ? '...' : ''}`;
}

function renderHighlighted(text: string, query: string): React.ReactNode {
  const q = query.trim();
  if (!q) return text;
  const lower = text.toLowerCase();
  const lowerQ = q.toLowerCase();
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  let matchIdx = lower.indexOf(lowerQ);
  let key = 0;

  while (matchIdx >= 0) {
    if (matchIdx > cursor) {
      parts.push(text.slice(cursor, matchIdx));
    }
    parts.push(
      <mark key={key++} className="ce-mark">
        {text.slice(matchIdx, matchIdx + q.length)}
      </mark>,
    );
    cursor = matchIdx + q.length;
    matchIdx = lower.indexOf(lowerQ, cursor);
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}

export function TimelineDrawer({
  nodes,
  visible,
  pinned,
  width,
  conversationId,
  starredKeys,
  onTogglePin,
  onWidthChange,
  onRefresh,
  onHide,
  onToggleStar,
  onNotify,
}: TimelineDrawerProps) {
  const { language, t } = useLanguage();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [resizing, setResizing] = useState(false);
  const [filter, setFilter] = useState<TimelineFilter>('all');
  const [query, setQuery] = useState('');
  const [activeAnchor, setActiveAnchor] = useState<string | null>(null);
  const [locatingAnchor, setLocatingAnchor] = useState<string | null>(null);
  const [locatingStatus, setLocatingStatus] = useState<string>('');
  const locateRequest = useRef<AbortController | null>(null);
  const widthRef = useRef(width);
  widthRef.current = width;

  useEffect(() => () => locateRequest.current?.abort(), [conversationId, visible]);

  // Track currently visible turn as user scrolls ChatGPT
  useEffect(() => {
    if (!visible || nodes.length === 0) return;

    let rafId: number | null = null;
    const syncActiveFromViewport = () => {
      rafId = null;
      const entries = buildChatGPTMessageRegistry();
      if (entries.length === 0) return;

      const targetLine = Math.min(window.innerHeight * 0.35, 280);
      let closestEntry = entries[0];
      let minDist = Number.POSITIVE_INFINITY;

      for (const entry of entries) {
        const rect = entry.element.getBoundingClientRect();
        if (rect.height === 0) continue;
        const dist = Math.abs(rect.top - targetLine);
        if (dist < minDist) {
          minDist = dist;
          closestEntry = entry;
        }
      }

      const matchedNode =
        nodes.find((node) => closestEntry.messageId && node.messageId === closestEntry.messageId) ||
        nodes.find(
          (node) =>
            node.role === closestEntry.role &&
            ((closestEntry.turnId && node.turnId === closestEntry.turnId) ||
              (node.fingerprint && node.fingerprint === closestEntry.fingerprint)),
        );
      if (matchedNode) {
        setActiveAnchor(matchedNode.messageAnchor);
      }
    };

    const onScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(syncActiveFromViewport);
    };

    const container = getChatGPTMainScrollContainer().element;
    container.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      container.removeEventListener('scroll', onScroll);
      window.removeEventListener('scroll', onScroll);
    };
  }, [nodes, visible]);

  const filteredNodes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return nodes.filter((node) => {
      if (filter === 'user' && node.role !== 'user') return false;
      if (filter === 'starred') {
        const key = getNodeStarKey(conversationId, node);
        if (!key || !starredKeys.has(key)) return false;
      }
      if (!q) return true;
      const haystack = (node.searchText || node.snippet || node.summary || '').toLowerCase();
      return haystack.includes(q);
    });
  }, [conversationId, filter, nodes, query, starredKeys]);

  const handleJump = async (node: ChatGPTTimelineNode) => {
    locateRequest.current?.abort();
    const request = new AbortController();
    locateRequest.current = request;
    setLocatingAnchor(node.messageAnchor);
    setLocatingStatus(language === 'zh' ? '正在定位…' : 'Locating…');

    const ok = await seekAndScrollToTimelineNode(
      {
        role: node.role,
        messageId: node.messageId,
        turnId: node.turnId,
        messageAnchor: node.messageAnchor,
        fingerprint: node.fingerprint,
        snippet: node.snippet || node.summary,
        summary: node.summary,
        index: node.index,
      },
      nodes,
      {
        highlightQuery: query.trim() || undefined,
        signal: request.signal,
        onProgress: (direction, waitingForPage) => {
          const scrollingUp = direction === 'up';
          if (waitingForPage) {
            const loading = scrollingUp
              ? '等待 ChatGPT 加载更早的消息…'
              : '等待 ChatGPT 加载后续消息…';
            const loadingEn = scrollingUp
              ? 'Waiting for older messages…'
              : 'Waiting for newer messages…';
            setLocatingStatus(language === 'zh' ? loading : loadingEn);
          } else {
            const scrolling = scrollingUp ? '正在向上查找…' : '正在向下查找…';
            const scrollingEn = scrollingUp ? 'Searching upward…' : 'Searching downward…';
            setLocatingStatus(language === 'zh' ? scrolling : scrollingEn);
          }
        },
      },
    ).catch((error: unknown) => {
      console.warn('[ChatGPT Ether] Timeline navigation failed', error);
      return false;
    });

    if (locateRequest.current !== request) return;
    locateRequest.current = null;
    setLocatingAnchor(null);
    setLocatingStatus('');
    if (request.signal.aborted) return;

    if (ok) {
      setActiveAnchor(node.messageAnchor);
    } else {
      onNotify(
        language === 'zh'
          ? '已停止查找。ChatGPT 加载的对话内容中未找到这条消息。'
          : 'Search stopped. This message was not found in the conversation loaded by ChatGPT.',
      );
    }
  };

  const handleResizePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startWidth = widthRef.current;
    setResizing(true);

    const onMove = (moveEvent: PointerEvent) => {
      const next = Math.min(440, Math.max(220, Math.round(startWidth + (startX - moveEvent.clientX))));
      onWidthChange(next);
    };

    const onUp = () => {
      setResizing(false);
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onUp, true);
    };

    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
  };

  if (!visible) return null;

  const isExpanded = pinned || hovered || focused || resizing || query.trim().length > 0;

  return (
    <div
      className={`ce-timeline-root ${isExpanded ? 'expanded' : ''}`}
      style={{ '--ce-timeline-width': `${width}px` } as React.CSSProperties}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setFocused(false);
        }
      }}
    >
      <div className="ce-timeline-shell">
        <div
          className="ce-timeline-resize"
          onPointerDown={handleResizePointerDown}
          title={language === 'zh' ? '拖动调整宽度' : 'Drag to resize'}
        />

        <div className="ce-timeline-rail" aria-label={t('cgEntryTimeline')}>
          {nodes.map((node) => {
            const starKey = getNodeStarKey(conversationId, node);
            const isStarred = Boolean(starKey && starredKeys.has(starKey));
            const isActive = node.messageAnchor === activeAnchor;
            return (
              <button
                key={node.messageAnchor}
                type="button"
                className={[
                  'ce-rail-dot',
                  node.role,
                  isStarred ? 'starred' : '',
                  isActive ? 'active' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                title={`#${node.index} ${node.role === 'user' ? t('roleUser') : 'AI'}: ${node.summary}`}
                onClick={() => void handleJump(node)}
              />
            );
          })}
        </div>

        <div className="ce-timeline-drawer">
          <div className="ce-timeline-header">
            <div className="ce-timeline-title">
              <span>{t('cgEntryTimeline')}</span>
              <span className="ce-badge">{nodes.length}</span>
            </div>
            <div className="ce-timeline-controls">
              <button
                type="button"
                className={`ce-btn-icon ${pinned ? 'active' : ''}`}
                onClick={onTogglePin}
                title={
                  pinned
                    ? language === 'zh'
                      ? '取消固定展开'
                      : 'Unpin drawer'
                    : language === 'zh'
                      ? '固定展开'
                      : 'Pin drawer'
                }
              >
                📌
              </button>
              <button
                type="button"
                className="ce-btn-icon"
                onClick={onRefresh}
                title={t('refresh')}
              >
                ↻
              </button>
              <button
                type="button"
                className="ce-btn-icon"
                onClick={onHide}
                title={t('cgHidePageTimeline')}
              >
                ×
              </button>
            </div>
          </div>

          <div className="ce-timeline-search-wrap">
            <input
              type="search"
              className="ce-input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.stopPropagation();
                  setQuery('');
                }
              }}
              placeholder={
                language === 'zh' ? '搜索当前对话内容...' : 'Search current conversation...'
              }
            />
            <div className="ce-filter-row">
              <button
                type="button"
                className={`ce-filter-chip ${filter === 'all' ? 'active' : ''}`}
                onClick={() => setFilter('all')}
              >
                {language === 'zh' ? '全部' : 'All'}
              </button>
              <button
                type="button"
                className={`ce-filter-chip ${filter === 'user' ? 'active' : ''}`}
                onClick={() => setFilter('user')}
              >
                {language === 'zh' ? '提问' : 'Prompts'}
              </button>
              <button
                type="button"
                className={`ce-filter-chip ${filter === 'starred' ? 'active' : ''}`}
                onClick={() => setFilter('starred')}
              >
                ★ {language === 'zh' ? '收藏' : 'Starred'}
              </button>
            </div>
          </div>

          <div className="ce-timeline-status" role="status">
            <span>
              {locatingStatus ||
                (query.trim()
                  ? language === 'zh'
                    ? `找到 ${filteredNodes.length} 条匹配`
                    : `${filteredNodes.length} matches`
                  : language === 'zh'
                    ? `共 ${nodes.length} 条消息`
                    : `${nodes.length} messages`)}
            </span>
          </div>

          <div className="ce-timeline-list">
            {filteredNodes.length === 0 ? (
              <div className="ce-empty">
                {nodes.length === 0
                  ? t('timelineNoMessages')
                  : language === 'zh'
                    ? '暂无匹配内容'
                    : 'No matching messages'}
              </div>
            ) : (
              filteredNodes.map((node) => {
                const starKey = getNodeStarKey(conversationId, node);
                const isStarred = Boolean(starKey && starredKeys.has(starKey));
                const isActive = node.messageAnchor === activeAnchor;
                const isLocating = node.messageAnchor === locatingAnchor;
                const displayText = query.trim()
                  ? extractContextSnippet(node.searchText || node.summary, query.trim())
                  : node.summary;

                return (
                  <div
                    key={node.messageAnchor}
                    role="button"
                    tabIndex={0}
                    className={`ce-node-card ${isActive ? 'active' : ''}`}
                    onClick={() => void handleJump(node)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        void handleJump(node);
                      }
                    }}
                  >
                    <div className="ce-node-meta">
                      <div className="ce-node-meta-left">
                        <span>#{node.index}</span>
                        <span className={`ce-role-pill ${node.role}`}>
                          {node.role === 'user' ? (language === 'zh' ? '我' : 'You') : 'AI'}
                        </span>
                        {node.createdAt ? <span>{formatTimestamp(node.createdAt)}</span> : null}
                      </div>
                      <button
                        type="button"
                        className={`ce-star-btn ${isStarred ? 'starred' : ''}`}
                        title={isStarred ? t('unfavorite') : t('favorite')}
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          onToggleStar(node);
                        }}
                      >
                        {isStarred ? '★' : '☆'}
                      </button>
                    </div>
                    <p className="ce-node-summary">
                      {isLocating
                        ? locatingStatus
                        : renderHighlighted(displayText || t('emptyMessage'), query)}
                    </p>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
