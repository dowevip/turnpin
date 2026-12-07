export const HOST_HIGHLIGHT_STYLES = `
  @keyframes ceTargetPulse {
    0% {
      outline-color: rgba(16, 185, 129, 0.92);
      box-shadow: 0 0 0 6px rgba(16, 185, 129, 0.22);
      background-color: rgba(16, 185, 129, 0.09);
    }
    70% {
      outline-color: rgba(16, 185, 129, 0.55);
      box-shadow: 0 0 0 4px rgba(16, 185, 129, 0.12);
      background-color: rgba(16, 185, 129, 0.05);
    }
    100% {
      outline-color: transparent;
      box-shadow: 0 0 0 0 transparent;
      background-color: transparent;
    }
  }

  .ce-target-highlight {
    outline: 2px solid rgba(16, 185, 129, 0.85) !important;
    outline-offset: 4px !important;
    border-radius: 10px !important;
    animation: ceTargetPulse 2s ease-out forwards !important;
  }
`;

export const SHADOW_STYLES = `
  :host {
    --ce-bg: rgba(255, 255, 255, 0.92);
    --ce-bg-solid: #ffffff;
    --ce-subtle: #f4f4f5;
    --ce-hover: rgba(0, 0, 0, 0.05);
    --ce-border: rgba(0, 0, 0, 0.09);
    --ce-border-strong: rgba(0, 0, 0, 0.16);
    --ce-text: #0d0d0d;
    --ce-muted: #6b7280;
    --ce-primary: #171717;
    --ce-primary-hover: #262626;
    --ce-primary-fg: #ffffff;
    --ce-emerald: #10b981;
    --ce-amber: #f59e0b;
    --ce-rose: #ef4444;
    --ce-mark: rgba(250, 204, 21, 0.42);
    --ce-shadow-sm: 0 4px 14px rgba(0, 0, 0, 0.08);
    --ce-shadow-lg: 0 18px 46px rgba(0, 0, 0, 0.16);
    --ce-backdrop: rgba(0, 0, 0, 0.28);
    all: initial;
    font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    color: var(--ce-text);
    font-size: 13px;
    line-height: 1.45;
    -webkit-font-smoothing: antialiased;
  }

  :host([data-theme="dark"]) {
    --ce-bg: rgba(26, 26, 29, 0.92);
    --ce-bg-solid: #1e1e22;
    --ce-subtle: #2a2a2f;
    --ce-hover: rgba(255, 255, 255, 0.07);
    --ce-border: rgba(255, 255, 255, 0.11);
    --ce-border-strong: rgba(255, 255, 255, 0.20);
    --ce-text: #ececec;
    --ce-muted: #9ca3af;
    --ce-primary: #f4f4f5;
    --ce-primary-hover: #e4e4e7;
    --ce-primary-fg: #0d0d0d;
    --ce-mark: rgba(250, 204, 21, 0.28);
    --ce-shadow-sm: 0 6px 18px rgba(0, 0, 0, 0.35);
    --ce-shadow-lg: 0 22px 54px rgba(0, 0, 0, 0.55);
    --ce-backdrop: rgba(0, 0, 0, 0.52);
  }

  *, *::before, *::after {
    box-sizing: border-box;
  }

  button, input, textarea {
    font: inherit;
    color: inherit;
  }

  /* ── Top-Right Status Bar (Quota Pill + Prompt Button) ── */
  .ce-status-bar {
    position: fixed;
    top: 12px;
    right: 60px;
    z-index: 2147483001;
    display: flex;
    align-items: center;
    gap: 6px;
    pointer-events: auto;
  }

  .ce-pill {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    height: 32px;
    padding: 0 11px;
    border-radius: 999px;
    border: 1px solid var(--ce-border);
    background: var(--ce-bg);
    backdrop-filter: blur(16px);
    box-shadow: var(--ce-shadow-sm);
    color: var(--ce-text);
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    transition: border-color 140ms ease, background 140ms ease, transform 100ms ease;
    white-space: nowrap;
  }

  .ce-pill:hover {
    border-color: var(--ce-border-strong);
    background: var(--ce-bg-solid);
  }

  .ce-pill:active {
    transform: translateY(0.5px);
  }

  .ce-quota-dot {
    width: 7px;
    height: 7px;
    border-radius: 999px;
    flex-shrink: 0;
  }
  .ce-quota-dot.ok { background: var(--ce-emerald); }
  .ce-quota-dot.warn { background: var(--ce-amber); }
  .ce-quota-dot.low { background: var(--ce-rose); }
  .ce-quota-dot.neutral { background: var(--ce-muted); }

  .ce-mini-bar {
    width: 34px;
    height: 4px;
    border-radius: 999px;
    background: var(--ce-subtle);
    overflow: hidden;
  }

  .ce-mini-bar-fill {
    height: 100%;
    border-radius: 999px;
    transition: width 240ms ease;
  }
  .ce-mini-bar-fill.ok { background: var(--ce-emerald); }
  .ce-mini-bar-fill.warn { background: var(--ce-amber); }
  .ce-mini-bar-fill.low { background: var(--ce-rose); }

  .ce-kbd {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 18px;
    height: 18px;
    padding: 0 4px;
    border-radius: 5px;
    border: 1px solid var(--ce-border);
    background: var(--ce-subtle);
    color: var(--ce-muted);
    font-size: 10px;
    font-weight: 600;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }

  /* ── Quota Popover ── */
  .ce-quota-popover {
    position: fixed;
    top: 50px;
    right: 60px;
    z-index: 2147483002;
    width: 310px;
    border-radius: 14px;
    border: 1px solid var(--ce-border);
    background: var(--ce-bg);
    backdrop-filter: blur(20px);
    box-shadow: var(--ce-shadow-lg);
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .ce-quota-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .ce-quota-title-row {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .ce-quota-title {
    font-size: 13px;
    font-weight: 600;
  }

  .ce-badge {
    display: inline-flex;
    align-items: center;
    padding: 1px 6px;
    border-radius: 999px;
    background: var(--ce-subtle);
    border: 1px solid var(--ce-border);
    color: var(--ce-muted);
    font-size: 10px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.03em;
  }

  .ce-quota-group {
    display: flex;
    flex-direction: column;
    gap: 9px;
  }

  .ce-quota-row {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .ce-quota-row-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 12px;
    gap: 8px;
  }

  .ce-quota-row-label {
    color: var(--ce-text);
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ce-quota-row-val {
    color: var(--ce-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .ce-quota-bar {
    width: 100%;
    height: 6px;
    border-radius: 999px;
    background: var(--ce-subtle);
    overflow: hidden;
  }

  .ce-quota-bar-fill {
    height: 100%;
    border-radius: 999px;
    transition: width 260ms ease;
  }
  .ce-quota-bar-fill.ok { background: var(--ce-emerald); }
  .ce-quota-bar-fill.warn { background: var(--ce-amber); }
  .ce-quota-bar-fill.low { background: var(--ce-rose); }

  .ce-quota-alert {
    padding: 8px 10px;
    border-radius: 9px;
    background: rgba(239, 68, 68, 0.1);
    border: 1px solid rgba(239, 68, 68, 0.25);
    color: var(--ce-rose);
    font-size: 11px;
    line-height: 1.4;
  }

  .ce-quota-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-top: 8px;
    border-top: 1px solid var(--ce-border);
    font-size: 11px;
    color: var(--ce-muted);
  }

  /* ── Icon / Small Buttons ── */
  .ce-btn-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 26px;
    border-radius: 7px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--ce-muted);
    cursor: pointer;
    transition: background 120ms ease, color 120ms ease;
  }

  .ce-btn-icon:hover {
    background: var(--ce-hover);
    color: var(--ce-text);
  }

  .ce-btn-icon.active {
    color: var(--ce-text);
    background: var(--ce-subtle);
    border-color: var(--ce-border);
  }

  .ce-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    height: 30px;
    padding: 0 11px;
    border-radius: 8px;
    border: 1px solid var(--ce-border);
    background: var(--ce-bg-solid);
    color: var(--ce-text);
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    transition: background 120ms ease, border-color 120ms ease;
  }

  .ce-btn:hover {
    background: var(--ce-subtle);
    border-color: var(--ce-border-strong);
  }

  .ce-btn-primary {
    border-color: transparent;
    background: var(--ce-primary);
    color: var(--ce-primary-fg);
  }

  .ce-btn-primary:hover {
    background: var(--ce-primary-hover);
    border-color: transparent;
  }

  .ce-btn-danger {
    color: var(--ce-rose);
    border-color: rgba(239, 68, 68, 0.22);
    background: transparent;
  }

  .ce-btn-danger:hover {
    background: rgba(239, 68, 68, 0.1);
  }

  /* ── Right-Edge Collapsible Timeline Drawer ── */
  .ce-timeline-root {
    position: fixed;
    top: 76px;
    right: 10px;
    z-index: 2147483000;
    height: min(74vh, 660px);
    width: 28px;
    transition: width 160ms cubic-bezier(0.16, 1, 0.3, 1);
    pointer-events: auto;
  }

  .ce-timeline-root.expanded {
    width: var(--ce-timeline-width, 288px);
  }

  .ce-timeline-shell {
    position: relative;
    display: flex;
    width: 100%;
    height: 100%;
    border-radius: 999px;
    border: 1px solid var(--ce-border);
    background: var(--ce-bg);
    backdrop-filter: blur(16px);
    box-shadow: var(--ce-shadow-sm);
    overflow: hidden;
    transition: border-radius 160ms ease, box-shadow 160ms ease;
  }

  .ce-timeline-root.expanded .ce-timeline-shell {
    border-radius: 16px;
    box-shadow: var(--ce-shadow-lg);
  }

  .ce-timeline-resize {
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    width: 5px;
    cursor: ew-resize;
    z-index: 3;
  }

  .ce-timeline-rail {
    width: 26px;
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 10px 0;
    gap: 5px;
    overflow-y: auto;
    scrollbar-width: none;
  }

  .ce-timeline-rail::-webkit-scrollbar {
    display: none;
  }

  .ce-rail-dot {
    border: 0;
    padding: 0;
    border-radius: 999px;
    cursor: pointer;
    flex-shrink: 0;
    transition: transform 120ms ease, background 120ms ease, width 120ms ease;
  }

  .ce-rail-dot.user {
    width: 6px;
    height: 6px;
    background: var(--ce-muted);
    opacity: 0.72;
  }

  .ce-rail-dot.assistant {
    width: 11px;
    height: 2.5px;
    background: var(--ce-muted);
    opacity: 0.38;
  }

  .ce-rail-dot.starred {
    background: var(--ce-amber) !important;
    opacity: 1 !important;
  }

  .ce-rail-dot.active,
  .ce-rail-dot:hover {
    background: var(--ce-text);
    opacity: 1;
    transform: scale(1.25);
  }

  .ce-timeline-drawer {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    border-left: 1px solid var(--ce-border);
    opacity: 0;
    pointer-events: none;
    transition: opacity 130ms ease;
  }

  .ce-timeline-root.expanded .ce-timeline-drawer {
    opacity: 1;
    pointer-events: auto;
  }

  .ce-timeline-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 9px 10px 7px;
    border-bottom: 1px solid var(--ce-border);
    gap: 6px;
  }

  .ce-timeline-title {
    font-size: 12px;
    font-weight: 600;
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .ce-timeline-controls {
    display: flex;
    align-items: center;
    gap: 2px;
  }

  .ce-timeline-search-wrap {
    padding: 8px 10px 6px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .ce-input {
    width: 100%;
    height: 32px;
    padding: 0 10px;
    border-radius: 8px;
    border: 1px solid var(--ce-border);
    background: var(--ce-bg-solid);
    color: var(--ce-text);
    font-size: 12px;
    outline: none;
    transition: border-color 120ms ease;
  }

  .ce-input:focus {
    border-color: var(--ce-border-strong);
  }

  .ce-input::placeholder {
    color: var(--ce-muted);
  }

  .ce-textarea {
    width: 100%;
    min-height: 92px;
    padding: 8px 10px;
    border-radius: 8px;
    border: 1px solid var(--ce-border);
    background: var(--ce-bg-solid);
    color: var(--ce-text);
    font-size: 12px;
    line-height: 1.5;
    resize: vertical;
    outline: none;
  }

  .ce-textarea:focus {
    border-color: var(--ce-border-strong);
  }

  .ce-filter-row {
    display: flex;
    gap: 4px;
  }

  .ce-filter-chip {
    flex: 1;
    height: 24px;
    border-radius: 6px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--ce-muted);
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
    transition: background 120ms ease, color 120ms ease;
  }

  .ce-filter-chip:hover {
    background: var(--ce-hover);
    color: var(--ce-text);
  }

  .ce-filter-chip.active {
    background: var(--ce-subtle);
    border-color: var(--ce-border);
    color: var(--ce-text);
  }

  .ce-timeline-status {
    padding: 0 10px 6px;
    font-size: 11px;
    color: var(--ce-muted);
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .ce-timeline-list {
    flex: 1;
    overflow-y: auto;
    padding: 2px 8px 10px;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .ce-node-card {
    width: 100%;
    text-align: left;
    border: 1px solid transparent;
    border-radius: 9px;
    background: transparent;
    padding: 7px 8px;
    cursor: pointer;
    transition: background 110ms ease, border-color 110ms ease;
  }

  .ce-node-card:hover {
    background: var(--ce-hover);
  }

  .ce-node-card.active {
    background: var(--ce-subtle);
    border-color: var(--ce-border);
  }

  .ce-node-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    margin-bottom: 3px;
  }

  .ce-node-meta-left {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 11px;
    color: var(--ce-muted);
  }

  .ce-role-pill {
    display: inline-flex;
    align-items: center;
    padding: 0 5px;
    height: 16px;
    border-radius: 4px;
    font-size: 10px;
    font-weight: 600;
  }

  .ce-role-pill.user {
    background: var(--ce-subtle);
    color: var(--ce-text);
  }

  .ce-role-pill.assistant {
    background: rgba(16, 185, 129, 0.12);
    color: var(--ce-emerald);
  }

  .ce-star-btn {
    border: 0;
    background: transparent;
    color: var(--ce-muted);
    cursor: pointer;
    font-size: 13px;
    line-height: 1;
    padding: 2px 4px;
    border-radius: 5px;
  }

  .ce-star-btn:hover {
    background: var(--ce-hover);
    color: var(--ce-amber);
  }

  .ce-star-btn.starred {
    color: var(--ce-amber);
  }

  .ce-node-summary {
    margin: 0;
    font-size: 12px;
    color: var(--ce-text);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    word-break: break-word;
  }

  .ce-mark {
    background: var(--ce-mark);
    color: inherit;
    border-radius: 3px;
    padding: 0 1px;
  }

  /* ── Message Hover Floating Action Pill ── */
  .ce-hover-chip {
    position: fixed;
    z-index: 2147482998;
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 3px;
    border-radius: 999px;
    border: 1px solid var(--ce-border);
    background: var(--ce-bg);
    backdrop-filter: blur(12px);
    box-shadow: var(--ce-shadow-sm);
    pointer-events: auto;
  }

  .ce-hover-chip-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 24px;
    padding: 0 8px;
    border-radius: 999px;
    border: 0;
    background: transparent;
    color: var(--ce-text);
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
  }

  .ce-hover-chip-btn:hover {
    background: var(--ce-hover);
  }

  .ce-hover-chip-btn.starred {
    color: var(--ce-amber);
  }

  /* ── Inline Slash Menu ── */
  .ce-slash-menu {
    position: fixed;
    z-index: 2147483003;
    width: min(440px, calc(100vw - 32px));
    max-height: 300px;
    display: flex;
    flex-direction: column;
    border-radius: 13px;
    border: 1px solid var(--ce-border-strong);
    background: var(--ce-bg);
    backdrop-filter: blur(18px);
    box-shadow: var(--ce-shadow-lg);
    overflow: hidden;
    pointer-events: auto;
  }

  .ce-slash-list {
    flex: 1;
    overflow-y: auto;
    padding: 6px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .ce-slash-item {
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: 100%;
    text-align: left;
    border: 0;
    border-radius: 8px;
    background: transparent;
    padding: 7px 9px;
    cursor: pointer;
  }

  .ce-slash-item:hover,
  .ce-slash-item.selected {
    background: var(--ce-subtle);
  }

  .ce-slash-item-title {
    font-size: 12.5px;
    font-weight: 600;
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .ce-slash-item-preview {
    font-size: 11.5px;
    color: var(--ce-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .ce-slash-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 6px 10px;
    border-top: 1px solid var(--ce-border);
    font-size: 11px;
    color: var(--ce-muted);
    background: var(--ce-subtle);
  }

  /* ── Command Palette Modal ── */
  .ce-modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 2147483004;
    background: var(--ce-backdrop);
    backdrop-filter: blur(4px);
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding: 10vh 16px 16px;
    pointer-events: auto;
  }

  .ce-modal {
    width: min(560px, 100%);
    max-height: 76vh;
    display: flex;
    flex-direction: column;
    border-radius: 16px;
    border: 1px solid var(--ce-border-strong);
    background: var(--ce-bg-solid);
    box-shadow: var(--ce-shadow-lg);
    overflow: hidden;
  }

  .ce-modal-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 12px 14px;
    border-bottom: 1px solid var(--ce-border);
  }

  .ce-tabs {
    display: inline-flex;
    gap: 4px;
    padding: 3px;
    border-radius: 9px;
    background: var(--ce-subtle);
  }

  .ce-tab {
    height: 26px;
    padding: 0 11px;
    border-radius: 7px;
    border: 0;
    background: transparent;
    color: var(--ce-muted);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }

  .ce-tab.active {
    background: var(--ce-bg-solid);
    color: var(--ce-text);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
  }

  .ce-modal-body {
    flex: 1;
    overflow-y: auto;
    padding: 12px 14px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .ce-card {
    border: 1px solid var(--ce-border);
    border-radius: 11px;
    padding: 10px 12px;
    background: var(--ce-bg);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .ce-card:hover {
    border-color: var(--ce-border-strong);
  }

  .ce-card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .ce-card-title {
    font-size: 13px;
    font-weight: 600;
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .ce-card-preview {
    margin: 0;
    font-size: 12px;
    color: var(--ce-muted);
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
    white-space: pre-wrap;
    word-break: break-word;
  }

  .ce-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .ce-tag {
    padding: 1px 7px;
    border-radius: 999px;
    background: var(--ce-subtle);
    color: var(--ce-muted);
    font-size: 11px;
  }

  .ce-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 2px;
  }

  .ce-form {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px;
    border-radius: 11px;
    border: 1px solid var(--ce-border);
    background: var(--ce-subtle);
  }

  .ce-empty {
    padding: 28px 14px;
    text-align: center;
    color: var(--ce-muted);
    font-size: 12px;
  }

  .ce-toast {
    position: fixed;
    bottom: 24px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 2147483005;
    padding: 7px 14px;
    border-radius: 999px;
    background: var(--ce-primary);
    color: var(--ce-primary-fg);
    font-size: 12px;
    font-weight: 500;
    box-shadow: var(--ce-shadow-sm);
    pointer-events: none;
  }
`;
