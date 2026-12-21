export const VIEWER_STYLES = /* css */ `
@layer base, theme, layout, renderers;

@layer base {
  *, *::before, *::after {
    box-sizing: border-box;
  }

  [hidden] {
    display: none !important;
  }

  button, input, select {
    font: inherit;
    color: inherit;
  }
}

@layer theme {
  :host {
    display: block;
    width: 100%;
    height: 100%;
    min-height: 240px;
    container-type: inline-size;
    container-name: udv-host;
    color-scheme: light dark;

    /* Private aliases reading inheritable public --udv-* tokens (never seed public props on :host) */
    --_udv-font-family: var(--udv-font-family, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif);
    --_udv-font-mono: var(--udv-font-mono, ui-monospace, 'Cascadia Code', 'Fira Code', Menlo, monospace);
    --_udv-radius: var(--udv-radius, 8px);
    --_udv-radius-sm: var(--udv-radius-sm, 6px);
    --_udv-spacing: var(--udv-spacing, 8px);
    --_udv-toolbar-height: var(--udv-toolbar-height, 46px);
    --_udv-shadow: var(--udv-shadow, 0 1px 3px rgb(15 23 42 / 0.12));

    /* Fallback light palette */
    --_udv-bg: var(--udv-bg, #f1f5f9);
    --_udv-surface: var(--udv-surface, #ffffff);
    --_udv-surface-muted: var(--udv-surface-muted, #f8fafc);
    --_udv-toolbar-bg: var(--udv-toolbar-bg, #ffffff);
    --_udv-border: var(--udv-border, #e2e8f0);
    --_udv-text: var(--udv-text, #0f172a);
    --_udv-text-muted: var(--udv-text-muted, #475569);
    --_udv-accent: var(--udv-accent, #2563eb);
    --_udv-accent-hover: var(--udv-accent-hover, #1d4ed8);
    --_udv-accent-contrast: var(--udv-accent-contrast, #ffffff);
    --_udv-badge-bg: var(--udv-badge-bg, #e2e8f0);
    --_udv-badge-text: var(--udv-badge-text, #1e293b);
    --_udv-danger: var(--udv-danger, #dc2626);
    --_udv-danger-bg: var(--udv-danger-bg, #fef2f2);
    --_udv-hover-bg: var(--udv-hover-bg, #e2e8f0);
    --_udv-scrollbar-thumb: #94a3b8;
    --_udv-scrollbar-track: transparent;
  }

  @media (prefers-color-scheme: dark) {
    :host(:not([theme="light"])) {
      color-scheme: dark;
      --_udv-bg: var(--udv-bg, #0f172a);
      --_udv-surface: var(--udv-surface, #1e293b);
      --_udv-surface-muted: var(--udv-surface-muted, #162032);
      --_udv-toolbar-bg: var(--udv-toolbar-bg, #1e293b);
      --_udv-border: var(--udv-border, #334155);
      --_udv-text: var(--udv-text, #f1f5f9);
      --_udv-text-muted: var(--udv-text-muted, #94a3b8);
      --_udv-accent: var(--udv-accent, #60a5fa);
      --_udv-accent-hover: var(--udv-accent-hover, #93c5fd);
      --_udv-accent-contrast: var(--udv-accent-contrast, #0f172a);
      --_udv-badge-bg: var(--udv-badge-bg, #334155);
      --_udv-badge-text: var(--udv-badge-text, #e2e8f0);
      --_udv-danger: var(--udv-danger, #f87171);
      --_udv-danger-bg: var(--udv-danger-bg, #3b1518);
      --_udv-hover-bg: var(--udv-hover-bg, #334155);
      --_udv-scrollbar-thumb: #475569;
    }
  }

  :host([theme="light"]) {
    color-scheme: light;
    --_udv-bg: var(--udv-bg, #f1f5f9);
    --_udv-surface: var(--udv-surface, #ffffff);
    --_udv-surface-muted: var(--udv-surface-muted, #f8fafc);
    --_udv-toolbar-bg: var(--udv-toolbar-bg, #ffffff);
    --_udv-border: var(--udv-border, #e2e8f0);
    --_udv-text: var(--udv-text, #0f172a);
    --_udv-text-muted: var(--udv-text-muted, #475569);
    --_udv-accent: var(--udv-accent, #2563eb);
    --_udv-accent-hover: var(--udv-accent-hover, #1d4ed8);
    --_udv-accent-contrast: var(--udv-accent-contrast, #ffffff);
    --_udv-badge-bg: var(--udv-badge-bg, #e2e8f0);
    --_udv-badge-text: var(--udv-badge-text, #1e293b);
    --_udv-danger: var(--udv-danger, #dc2626);
    --_udv-danger-bg: var(--udv-danger-bg, #fef2f2);
    --_udv-hover-bg: var(--udv-hover-bg, #e2e8f0);
    --_udv-scrollbar-thumb: #94a3b8;
  }

  :host([theme="dark"]) {
    color-scheme: dark;
    --_udv-bg: var(--udv-bg, #0f172a);
    --_udv-surface: var(--udv-surface, #1e293b);
    --_udv-surface-muted: var(--udv-surface-muted, #162032);
    --_udv-toolbar-bg: var(--udv-toolbar-bg, #1e293b);
    --_udv-border: var(--udv-border, #334155);
    --_udv-text: var(--udv-text, #f1f5f9);
    --_udv-text-muted: var(--udv-text-muted, #94a3b8);
    --_udv-accent: var(--udv-accent, #60a5fa);
    --_udv-accent-hover: var(--udv-accent-hover, #93c5fd);
    --_udv-accent-contrast: var(--udv-accent-contrast, #0f172a);
    --_udv-badge-bg: var(--udv-badge-bg, #334155);
    --_udv-badge-text: var(--udv-badge-text, #e2e8f0);
    --_udv-danger: var(--udv-danger, #f87171);
    --_udv-danger-bg: var(--udv-danger-bg, #3b1518);
    --_udv-hover-bg: var(--udv-hover-bg, #334155);
    --_udv-scrollbar-thumb: #475569;
  }

  :host([hidden]) {
    display: none;
  }

  @supports (color: light-dark(white, black)) {
    :host([theme="auto"]), :host(:not([theme])) {
      --_udv-bg: var(--udv-bg, light-dark(#f1f5f9, #0f172a));
      --_udv-surface: var(--udv-surface, light-dark(#ffffff, #1e293b));
      --_udv-surface-muted: var(--udv-surface-muted, light-dark(#f8fafc, #162032));
      --_udv-toolbar-bg: var(--udv-toolbar-bg, light-dark(#ffffff, #1e293b));
      --_udv-border: var(--udv-border, light-dark(#e2e8f0, #334155));
      --_udv-text: var(--udv-text, light-dark(#0f172a, #f1f5f9));
      --_udv-text-muted: var(--udv-text-muted, light-dark(#475569, #94a3b8));
      --_udv-accent: var(--udv-accent, light-dark(#2563eb, #60a5fa));
      --_udv-accent-hover: var(--udv-accent-hover, light-dark(#1d4ed8, #93c5fd));
      --_udv-accent-contrast: var(--udv-accent-contrast, light-dark(#ffffff, #0f172a));
      --_udv-badge-bg: var(--udv-badge-bg, light-dark(#e2e8f0, #334155));
      --_udv-badge-text: var(--udv-badge-text, light-dark(#1e293b, #e2e8f0));
      --_udv-danger: var(--udv-danger, light-dark(#dc2626, #f87171));
      --_udv-danger-bg: var(--udv-danger-bg, light-dark(#fef2f2, #3b1518));
      --_udv-hover-bg: var(--udv-hover-bg, light-dark(#e2e8f0, #334155));
    }
  }
}

@layer layout {
  .udv-root {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    min-height: inherit;
    background: var(--_udv-bg);
    color: var(--_udv-text);
    font-family: var(--_udv-font-family);
    border: 1px solid var(--_udv-border);
    border-radius: var(--_udv-radius);
    overflow: hidden;
    position: relative;
  }

  .udv-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--_udv-spacing);
    min-height: var(--_udv-toolbar-height);
    padding: 0 10px;
    background: var(--_udv-toolbar-bg);
    border-bottom: 1px solid var(--_udv-border);
    flex-shrink: 0;
    overflow-x: auto;
    scrollbar-width: thin;
  }

  .udv-toolbar[hidden] {
    display: none;
  }

  .udv-group {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .udv-file-meta {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    max-width: 280px;
    flex-shrink: 1;
  }

  .udv-filename {
    font-size: 13px;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .udv-badge {
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    padding: 2px 6px;
    border-radius: 4px;
    background: var(--_udv-badge-bg);
    color: var(--_udv-badge-text);
    flex-shrink: 0;
  }

  .udv-badge-readonly {
    background: transparent;
    border: 1px solid var(--_udv-border);
    color: var(--_udv-text-muted);
  }

  .udv-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    min-width: 30px;
    height: 30px;
    padding: 0 6px;
    border: 1px solid transparent;
    border-radius: var(--_udv-radius-sm);
    background: transparent;
    color: var(--_udv-text);
    cursor: pointer;
    transition: background-color 120ms ease, border-color 120ms ease;
    font-size: 12px;
  }

  .udv-btn:hover:not(:disabled) {
    background: var(--_udv-hover-bg);
  }

  .udv-btn:focus-visible {
    outline: 2px solid var(--_udv-accent);
    outline-offset: 1px;
  }

  .udv-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .udv-btn[aria-pressed="true"] {
    background: var(--_udv-hover-bg);
    border-color: var(--_udv-accent);
    color: var(--_udv-accent);
  }

  .udv-btn-primary {
    background: var(--_udv-accent);
    color: var(--_udv-accent-contrast);
    padding: 0 12px;
    font-weight: 500;
  }

  .udv-btn-primary:hover:not(:disabled) {
    background: var(--_udv-accent-hover);
  }

  .udv-divider {
    width: 1px;
    height: 20px;
    background: var(--_udv-border);
    margin: 0 4px;
    flex-shrink: 0;
  }

  .udv-page-control {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 12px;
    color: var(--_udv-text-muted);
  }

  .udv-page-input {
    width: 44px;
    height: 28px;
    text-align: center;
    border: 1px solid var(--_udv-border);
    border-radius: var(--_udv-radius-sm);
    background: var(--_udv-surface);
    color: var(--_udv-text);
    font-size: 12px;
    padding: 0 4px;
  }

  .udv-page-input:focus-visible {
    outline: 2px solid var(--_udv-accent);
    outline-offset: 1px;
  }

  .udv-zoom-label {
    min-width: 44px;
    text-align: center;
    font-variant-numeric: tabular-nums;
    font-size: 12px;
    font-weight: 500;
  }

  .udv-body {
    display: flex;
    flex: 1;
    min-height: 0;
    position: relative;
    overflow: hidden;
  }

  .udv-sidebar {
    width: 168px;
    flex-shrink: 0;
    border-right: 1px solid var(--_udv-border);
    background: var(--_udv-surface-muted);
    overflow-y: auto;
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    scrollbar-color: var(--_udv-scrollbar-thumb) var(--_udv-scrollbar-track);
  }

  .udv-sidebar[hidden] {
    display: none;
  }

  .udv-thumb-btn {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 6px;
    border: 2px solid transparent;
    border-radius: var(--_udv-radius-sm);
    background: var(--_udv-surface);
    cursor: pointer;
    box-shadow: var(--_udv-shadow);
  }

  .udv-thumb-btn[aria-current="page"] {
    border-color: var(--_udv-accent);
  }

  .udv-thumb-btn img {
    max-width: 100%;
    height: auto;
    display: block;
    background: #fff;
  }

  .udv-thumb-num {
    font-size: 11px;
    color: var(--_udv-text-muted);
  }

  .udv-viewport {
    flex: 1;
    min-width: 0;
    min-height: 0;
    overflow: auto;
    position: relative;
    background: var(--_udv-bg);
    scrollbar-color: var(--_udv-scrollbar-thumb) var(--_udv-scrollbar-track);
  }

  .udv-viewport:focus-visible {
    outline: 2px solid var(--_udv-accent);
    outline-offset: -2px;
  }

  .udv-overlay {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    padding: 24px;
    text-align: center;
    background: var(--_udv-bg);
    z-index: 10;
  }

  .udv-overlay[hidden] {
    display: none;
  }

  .udv-spinner {
    width: 32px;
    height: 32px;
    border: 3px solid var(--_udv-border);
    border-top-color: var(--_udv-accent);
    border-radius: 50%;
    animation: udv-spin 0.8s linear infinite;
  }

  @keyframes udv-spin {
    to { transform: rotate(360deg); }
  }

  @media (prefers-reduced-motion: reduce) {
    .udv-spinner { animation-duration: 2s; }
  }

  .udv-progress-bar {
    width: 200px;
    height: 4px;
    background: var(--_udv-border);
    border-radius: 999px;
    overflow: hidden;
  }

  .udv-progress-fill {
    height: 100%;
    background: var(--_udv-accent);
    width: 0%;
    transition: width 150ms ease;
  }

  .udv-state-card {
    max-width: 460px;
    padding: 24px;
    border-radius: var(--_udv-radius);
    background: var(--_udv-surface);
    border: 1px solid var(--_udv-border);
    box-shadow: var(--_udv-shadow);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
  }

  .udv-state-card.is-error {
    border-color: var(--_udv-danger);
    background: var(--_udv-danger-bg);
  }

  .udv-state-title {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
  }

  .udv-state-message {
    margin: 0;
    font-size: 13px;
    line-height: 1.5;
    color: var(--_udv-text-muted);
  }

  .udv-state-actions {
    display: flex;
    gap: 8px;
    margin-top: 6px;
  }

  .udv-sheet-tabs {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 4px 8px 0;
    border-top: 1px solid var(--_udv-border);
    background: var(--_udv-toolbar-bg);
    overflow-x: auto;
    flex-shrink: 0;
    scrollbar-width: thin;
  }

  .udv-sheet-tabs[hidden] {
    display: none;
  }

  .udv-sheet-tab {
    padding: 6px 12px;
    font-size: 12px;
    font-weight: 500;
    border: 1px solid transparent;
    border-bottom: none;
    border-radius: 6px 6px 0 0;
    background: transparent;
    color: var(--_udv-text-muted);
    cursor: pointer;
    white-space: nowrap;
  }

  .udv-sheet-tab:hover {
    background: var(--_udv-hover-bg);
    color: var(--_udv-text);
  }

  .udv-sheet-tab[aria-selected="true"] {
    background: var(--_udv-surface);
    color: var(--_udv-accent);
    border-color: var(--_udv-border);
    font-weight: 600;
  }

  .udv-notice-bar {
    padding: 6px 12px;
    font-size: 12px;
    color: var(--_udv-text-muted);
    background: var(--_udv-surface-muted);
    border-bottom: 1px solid var(--_udv-border);
    flex-shrink: 0;
  }

  .udv-notice-bar[hidden] {
    display: none;
  }

  .udv-sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  /* Responsive container queries for narrow cards & drawers */
  @container udv-host (max-width: 640px) {
    .udv-file-meta { max-width: 140px; }
    .udv-badge-readonly { display: none; }
    .udv-fit-group { display: none; }
  }

  @container udv-host (max-width: 440px) {
    .udv-file-meta { display: none; }
    .udv-divider { display: none; }
  }
}

@layer renderers {
  /* PDF */
  .udv-pdf-root {
    padding: 16px;
    display: flex;
    flex-direction: column;
    align-items: center;
    min-height: 100%;
  }

  .udv-pdf-pages {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16px;
  }

  .udv-pdf-page {
    position: relative;
    background: #ffffff;
    box-shadow: var(--_udv-shadow);
    border: 1px solid var(--_udv-border);
    overflow: hidden;
    line-height: 1;
  }

  .udv-pdf-canvas {
    display: block;
  }

  .udv-pdf-text-layer {
    position: absolute;
    inset: 0;
    overflow: clip;
    opacity: 1;
    line-height: 1;
    -webkit-text-size-adjust: none;
    text-size-adjust: none;
    forced-color-adjust: none;
    transform-origin: 0 0;
    z-index: 2;
    user-select: text;
  }

  .udv-pdf-text-layer span,
  .udv-pdf-text-layer br {
    color: transparent;
    position: absolute;
    white-space: pre;
    cursor: text;
    transform-origin: 0% 0%;
  }

  .udv-pdf-text-layer ::selection {
    background: rgb(37 99 235 / 0.28);
  }

  .udv-password-card {
    max-width: 360px;
    margin: 48px auto;
    padding: 24px;
    background: var(--_udv-surface);
    border: 1px solid var(--_udv-border);
    border-radius: var(--_udv-radius);
    box-shadow: var(--_udv-shadow);
  }

  .udv-password-card h3 { margin: 0 0 8px; font-size: 16px; }
  .udv-password-card p { margin: 0 0 16px; font-size: 13px; color: var(--_udv-text-muted); }
  .udv-password-card .udv-error-text { color: var(--_udv-danger); font-weight: 500; }

  .udv-password-form { display: flex; gap: 8px; }
  .udv-password-form input {
    flex: 1;
    padding: 6px 10px;
    border: 1px solid var(--_udv-border);
    border-radius: var(--_udv-radius-sm);
    background: var(--_udv-surface);
  }
  .udv-password-form button {
    padding: 6px 14px;
    border: none;
    border-radius: var(--_udv-radius-sm);
    background: var(--_udv-accent);
    color: var(--_udv-accent-contrast);
    cursor: pointer;
    font-weight: 500;
  }

  /* Word (DOCX) */
  .udv-word-root {
    padding: 20px 16px;
    overflow: auto;
    min-height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    background: var(--_udv-bg);
  }

  .udv-word-sizer {
    position: relative;
    margin: 0 auto;
    flex-shrink: 0;
  }

  .udv-word-scale {
    transform-origin: top left;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
  }

  .udv-word-body {
    width: 100%;
  }

  .udv-word-body .docx-wrapper,
  .udv-word-body .udv-docx-wrapper {
    background: transparent !important;
    padding: 0 !important;
  }

  .udv-word-body section.udv-docx {
    background: #ffffff;
    color: #0f172a;
    box-shadow: var(--_udv-shadow);
    border: 1px solid var(--_udv-border);
    margin: 0 auto 16px;
    max-width: none;
  }

  /* Spreadsheet (XLSX / XLS / CSV) — faithful light paper palette regardless of viewer theme */
  .udv-sheet-root {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    background: var(--_udv-bg);
    color: #111827;
  }

  .udv-sheet-scroll {
    flex: 1;
    overflow: auto;
    position: relative;
    padding-bottom: 16px;
    background: var(--_udv-bg);
    scrollbar-color: var(--_udv-scrollbar-thumb) var(--_udv-scrollbar-track);
  }

  .udv-sheet-scroll:focus-visible {
    outline: 2px solid var(--_udv-accent);
    outline-offset: -2px;
  }

  .udv-sheet-canvas {
    display: grid;
    grid-template-columns: 46px 1fr;
    grid-template-rows: 24px 1fr;
    position: relative;
    background: #ffffff;
    color: #111827;
    font-family: Calibri, Arial, system-ui, sans-serif;
    font-size: 11pt;
  }

  .udv-sheet-corner-cell {
    grid-column: 1;
    grid-row: 1;
    position: sticky;
    top: 0;
    left: 0;
    z-index: 5;
    width: 46px;
    height: 24px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #f1f5f9;
    color: #64748b;
    font-size: 11px;
    font-weight: 600;
    border-right: 1px solid #cbd5e1;
    border-bottom: 1px solid #cbd5e1;
    user-select: none;
  }

  .udv-sheet-col-headers {
    grid-column: 2;
    grid-row: 1;
    position: sticky;
    top: 0;
    z-index: 4;
    height: 24px;
    background: #f1f5f9;
    border-bottom: 1px solid #cbd5e1;
    user-select: none;
    overflow: hidden;
  }

  .udv-sheet-col-header {
    position: absolute;
    top: 0;
    height: 24px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #f1f5f9;
    color: #475569;
    font-size: 11px;
    font-weight: 600;
    border-right: 1px solid #cbd5e1;
    overflow: hidden;
  }

  .udv-sheet-row-headers {
    grid-column: 1;
    grid-row: 2;
    position: sticky;
    left: 0;
    z-index: 4;
    width: 46px;
    background: #f1f5f9;
    border-right: 1px solid #cbd5e1;
    user-select: none;
    overflow: hidden;
  }

  .udv-sheet-row-header-cell {
    position: absolute;
    left: 0;
    width: 46px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #f1f5f9;
    color: #475569;
    font-size: 11px;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    border-bottom: 1px solid #cbd5e1;
    overflow: hidden;
  }

  .udv-sheet-cells-layer {
    grid-column: 2;
    grid-row: 2;
    position: relative;
    z-index: 1;
    background: #ffffff;
  }

  .udv-sheet-cell {
    position: absolute;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    padding: 1px 4px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    background: #ffffff;
    color: #111827;
    border-right: 1px solid #e2e8f0;
    border-bottom: 1px solid #e2e8f0;
    line-height: 1.2;
    user-select: text;
  }

  .udv-sheet-cell-text {
    width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .udv-sheet-overlay-layer {
    grid-column: 2;
    grid-row: 2;
    position: relative;
    z-index: 2;
    pointer-events: none;
    overflow: visible;
  }

  .udv-sheet-embedded-img {
    position: absolute;
    display: block;
    object-fit: fill;
    pointer-events: auto;
    user-select: none;
  }

  .udv-sheet-embedded-chart {
    position: absolute;
    pointer-events: auto;
    overflow: hidden;
    background: #ffffff;
    box-shadow: 0 1px 2px rgb(15 23 42 / 0.08);
    border-radius: 3px;
  }

  .udv-sheet-chart-svg {
    display: block;
  }

  /* PowerPoint (PPTX) */
  .udv-pptx-root {
    padding: 20px 16px;
    min-height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 20px;
    background: var(--_udv-bg);
  }

  .udv-pptx-slide-sizer {
    position: relative;
    margin: 0 auto;
    flex-shrink: 0;
  }

  .udv-pptx-slide {
    position: relative;
    overflow: hidden;
    background: #ffffff;
    color: #0f172a;
    box-shadow: var(--_udv-shadow);
    border: 1px solid var(--_udv-border);
    transform-origin: top left;
    user-select: text;
  }

  .udv-pptx-slide-placeholder {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #94a3b8;
    font-size: 14px;
    background: #f8fafc;
  }

  .udv-pptx-el {
    position: absolute;
    box-sizing: border-box;
    transform-origin: center center;
  }

  .udv-pptx-svg-layer {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
    pointer-events: none;
  }

  .udv-pptx-text-box {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    word-wrap: break-word;
    overflow-wrap: break-word;
  }

  .udv-pptx-paragraph {
    margin: 0;
    white-space: pre-wrap;
    line-height: 1.2;
  }

  .udv-pptx-img {
    display: block;
    user-select: none;
    pointer-events: none;
  }

  .udv-pptx-table {
    border-collapse: collapse;
    table-layout: fixed;
    width: 100%;
    height: 100%;
  }

  .udv-pptx-table td {
    box-sizing: border-box;
    padding: 4px 6px;
    overflow: hidden;
    word-wrap: break-word;
    vertical-align: middle;
  }

  /* Images & SVG */
  .udv-image-stage {
    min-height: 100%;
    min-width: 100%;
    display: flex;
    padding: 24px;
    box-sizing: border-box;
  }

  .udv-image-frame {
    position: relative;
    margin: auto;
    flex-shrink: 0;
  }

  .udv-image-el {
    position: absolute;
    left: 50%;
    top: 50%;
    display: block;
    background: repeating-conic-gradient(rgb(148 163 184 / 0.14) 0% 25%, transparent 0% 50%) 50% / 16px 16px;
    box-shadow: var(--_udv-shadow);
    border-radius: 2px;
    transition: transform 140ms ease;
    max-width: none;
    image-orientation: from-image;
  }

  /* Text / Code / Log / Markdown */
  .udv-text-root {
    min-height: 100%;
    background: var(--_udv-surface);
    color: var(--_udv-text);
  }

  .udv-notice-banner {
    padding: 8px 16px;
    font-size: 12px;
    background: var(--_udv-surface-muted);
    color: var(--_udv-text-muted);
    border-bottom: 1px solid var(--_udv-border);
  }

  .udv-text-pre {
    margin: 0;
    padding: 16px 20px;
    font-family: var(--_udv-font-mono);
    font-size: 14px;
    line-height: 1.55;
    white-space: pre-wrap;
    word-break: break-word;
    tab-size: 2;
    user-select: text;
  }

  .udv-log-view {
    font-family: var(--_udv-font-mono);
    font-size: 13px;
    line-height: 1.5;
    padding: 8px 0;
  }

  .udv-log-line {
    display: grid;
    grid-template-columns: 56px 1fr;
    gap: 12px;
    padding: 0 12px;
  }

  .udv-log-line:hover {
    background: var(--_udv-surface-muted);
  }

  .udv-log-num {
    text-align: right;
    color: var(--_udv-text-muted);
    user-select: none;
    font-variant-numeric: tabular-nums;
  }

  .udv-log-text {
    white-space: pre-wrap;
    word-break: break-word;
  }

  .udv-markdown-body {
    max-width: 820px;
    margin: 0 auto;
    padding: 28px 32px;
    font-size: 14px;
    line-height: 1.65;
    user-select: text;
  }

  .udv-markdown-body h1,
  .udv-markdown-body h2,
  .udv-markdown-body h3 {
    margin-top: 1.4em;
    margin-bottom: 0.6em;
    line-height: 1.3;
  }

  .udv-markdown-body pre {
    padding: 12px 14px;
    background: var(--_udv-surface-muted);
    border: 1px solid var(--_udv-border);
    border-radius: var(--_udv-radius-sm);
    overflow-x: auto;
    font-family: var(--_udv-font-mono);
  }

  .udv-markdown-body code {
    font-family: var(--_udv-font-mono);
    font-size: 0.92em;
    background: var(--_udv-surface-muted);
    padding: 1px 5px;
    border-radius: 4px;
  }

  .udv-markdown-body pre code {
    background: transparent;
    padding: 0;
  }

  .udv-markdown-body blockquote {
    margin: 12px 0;
    padding: 4px 16px;
    border-left: 3px solid var(--_udv-accent);
    color: var(--_udv-text-muted);
  }

  .udv-markdown-body table {
    border-collapse: collapse;
    width: 100%;
    margin: 14px 0;
  }

  .udv-markdown-body th,
  .udv-markdown-body td {
    border: 1px solid var(--_udv-border);
    padding: 6px 10px;
    text-align: left;
  }

  .udv-markdown-body th {
    background: var(--_udv-surface-muted);
  }

  .udv-markdown-body img {
    max-width: 100%;
    height: auto;
  }

  /* Media */
  .udv-media-stage {
    min-height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 24px;
  }

  .udv-video-el {
    max-width: 100%;
    max-height: 100%;
    border-radius: var(--_udv-radius-sm);
    background: #000;
    box-shadow: var(--_udv-shadow);
  }

  .udv-audio-card {
    width: min(460px, 100%);
    padding: 24px;
    background: var(--_udv-surface);
    border: 1px solid var(--_udv-border);
    border-radius: var(--_udv-radius);
    box-shadow: var(--_udv-shadow);
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .udv-audio-title {
    font-size: 14px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .udv-audio-el {
    width: 100%;
  }

  .udv-media-fallback {
    color: var(--_udv-danger);
    font-size: 13px;
    margin: 8px 0 0;
  }
}
`;
