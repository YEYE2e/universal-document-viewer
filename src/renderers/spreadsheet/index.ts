import { DocumentViewerError } from '../../core/errors.js';
import { getTranslations } from '../../core/i18n.js';
import { inspectZipArchive } from '../../security/zip-guard.js';
import type {
  DocumentRenderer,
  LoadDocumentMetadata,
  RendererCapabilities,
  RendererContext,
  SheetInfo,
  ViewerLanguage,
} from '../../types/index.js';
import type { ParsedMerge, ParsedSheet } from '../../workers/spreadsheet.worker.js';

const ROW_HEIGHT = 28;
const OVERSCAN_ROWS = 12;
const MIN_ZOOM = 0.6;
const MAX_ZOOM = 2.0;

function columnIndexToLabel(index: number): string {
  let label = '';
  let n = index;
  while (n >= 0) {
    label = String.fromCharCode((n % 26) + 65) + label;
    n = Math.floor(n / 26) - 1;
  }
  return label;
}

interface MergeLookup {
  spans: Map<string, { rowSpan: number; colSpan: number }>;
  hidden: Set<string>;
}

function buildMergeLookup(merges: readonly ParsedMerge[]): MergeLookup {
  const spans = new Map<string, { rowSpan: number; colSpan: number }>();
  const hidden = new Set<string>();

  for (const m of merges) {
    const rowSpan = Math.max(1, m.e.r - m.s.r + 1);
    const colSpan = Math.max(1, m.e.c - m.s.c + 1);
    spans.set(`${m.s.r}:${m.s.c}`, { rowSpan, colSpan });
    for (let r = m.s.r; r <= m.e.r; r++) {
      for (let c = m.s.c; c <= m.e.c; c++) {
        if (r !== m.s.r || c !== m.s.c) {
          hidden.add(`${r}:${c}`);
        }
      }
    }
  }

  return { spans, hidden };
}

export class SpreadsheetRenderer implements DocumentRenderer {
  readonly id = 'spreadsheet';
  readonly supportedFormats = ['xlsx', 'xls', 'csv'] as const;

  private context: RendererContext | null = null;
  private language: ViewerLanguage = 'en';
  private sheets: ParsedSheet[] = [];
  private activeSheetIndex = 0;
  private mergeLookup: MergeLookup = { spans: new Map(), hidden: new Set() };
  private zoom = 1;
  private scrollEl: HTMLDivElement | null = null;
  private rawMode = false;
  private rawText = '';
  private tbodyEl: HTMLTableSectionElement | null = null;
  private headerRowEl: HTMLTableRowElement | null = null;
  private tableEl: HTMLTableElement | null = null;
  private scrollCleanup: (() => void) | null = null;
  private worker: Worker | null = null;
  private lastStart = -1;
  private lastEnd = -1;
  private destroyed = false;

  getCapabilities(): RendererCapabilities {
    return {
      pagination: false,
      zoom: true,
      rotation: false,
      fitModes: ['actual'],
      print: true,
      download: true,
      thumbnails: false,
      sheets: true,
      textSelection: true,
      rawToggle: this.context?.format === 'csv',
      mediaControls: false,
    };
  }

  async load(context: RendererContext): Promise<LoadDocumentMetadata> {
    this.context = context;
    this.language = context.language;
    this.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, context.initialZoom || 1));
    this.destroyed = false;

    if (context.format === 'xlsx') {
      inspectZipArchive(context.bytes, context.securityPolicy);
    }

    if (context.format === 'csv') {
      this.rawText = new TextDecoder('utf-8', { fatal: false }).decode(context.bytes).slice(0, 500_000);
    } else {
      this.rawText = '';
    }
    this.rawMode = false;

    const fmt = context.format === 'xls' || context.format === 'csv' ? context.format : 'xlsx';
    this.sheets = await this.parseWithWorkerFallback(context.bytes, fmt, context.abortSignal);

    if (this.destroyed || context.abortSignal.aborted) {
      throw new DocumentViewerError('ABORTED', 'Spreadsheet loading was cancelled.', {
        recoverable: true,
      });
    }

    if (this.sheets.length === 0) {
      throw new DocumentViewerError('CORRUPT_FILE', 'Workbook contains no readable sheets.', {
        format: context.format,
      });
    }

    this.activeSheetIndex = 0;
    const infos = this.getSheets();
    context.callbacks.onSheetsLoaded?.(infos, this.activeSheetIndex);

    return {
      pageCount: infos.length,
      zoom: this.zoom,
      rotation: 0,
      sheets: infos,
    };
  }

  private async parseWithWorkerFallback(
    bytes: Uint8Array,
    format: 'xlsx' | 'xls' | 'csv',
    signal: AbortSignal,
  ): Promise<ParsedSheet[]> {
    // Attempt Web Worker parsing first to keep the UI thread responsive
    if (typeof Worker !== 'undefined') {
      try {
        const result = await this.parseInWorker(bytes, format, signal);
        return result;
      } catch (err) {
        if (err instanceof DocumentViewerError && err.code === 'ABORTED') {
          throw err;
        }
        // Fallback to dynamic main-thread import (e.g., strict CSP or test DOM without Worker)
      }
    }

    const mod = await import('../../workers/spreadsheet.worker.js');
    try {
      return mod.parseWorkbookBytes(bytes, format);
    } catch (error) {
      throw new DocumentViewerError(
        'CORRUPT_FILE',
        error instanceof Error ? error.message : 'Unable to parse spreadsheet file.',
        { format, cause: error },
      );
    }
  }

  private parseInWorker(
    bytes: Uint8Array,
    format: 'xlsx' | 'xls' | 'csv',
    signal: AbortSignal,
  ): Promise<ParsedSheet[]> {
    return new Promise((resolve, reject) => {
      const worker = new Worker(
        new URL('../../workers/spreadsheet.worker.ts', import.meta.url),
        { type: 'module' },
      );
      this.worker = worker;

      const cleanup = (): void => {
        signal.removeEventListener('abort', onAbort);
        worker.terminate();
        if (this.worker === worker) this.worker = null;
      };

      const onAbort = (): void => {
        cleanup();
        reject(new DocumentViewerError('ABORTED', 'Spreadsheet parsing cancelled.', { recoverable: true }));
      };

      signal.addEventListener('abort', onAbort, { once: true });

      worker.onmessage = (event: MessageEvent<{ sheets?: ParsedSheet[]; error?: string }>) => {
        cleanup();
        if (event.data.error) {
          reject(new DocumentViewerError('CORRUPT_FILE', event.data.error, { format }));
        } else {
          resolve(event.data.sheets ?? []);
        }
      };

      worker.onerror = (event) => {
        cleanup();
        reject(new Error(event.message || 'Spreadsheet worker error'));
      };

      const copy = new ArrayBuffer(bytes.byteLength);
      new Uint8Array(copy).set(bytes);
      worker.postMessage({ id: 1, bytes: copy, format }, [copy]);
    });
  }

  async render(): Promise<void> {
    if (!this.context || this.destroyed) return;
    const container = this.context.container;
    container.replaceChildren();

    const root = document.createElement('div');
    root.className = 'udv-sheet-root';

    if (this.rawMode && this.context.format === 'csv') {
      const pre = document.createElement('pre');
      pre.className = 'udv-text-pre udv-code-plain';
      pre.style.fontSize = `${Math.round(13 * this.zoom * 10) / 10}px`;
      const code = document.createElement('code');
      code.textContent = this.rawText;
      pre.append(code);
      root.append(pre);
      container.append(root);
      this.scrollEl = root;
      return;
    }

    const scrollEl = document.createElement('div');
    scrollEl.className = 'udv-sheet-scroll';
    scrollEl.setAttribute('tabindex', '0');
    scrollEl.setAttribute('role', 'region');
    scrollEl.setAttribute('aria-label', getTranslations(this.language).sheetTabsLabel);

    const table = document.createElement('table');
    table.className = 'udv-sheet-table';
    table.setAttribute('role', 'grid');

    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');
    thead.append(headerRow);

    const tbody = document.createElement('tbody');
    table.append(thead, tbody);
    scrollEl.append(table);
    root.append(scrollEl);
    container.append(root);

    this.scrollEl = scrollEl;
    this.tableEl = table;
    this.headerRowEl = headerRow;
    this.tbodyEl = tbody;

    this.applyZoom();
    this.mountActiveSheet();
    this.setupVirtualScroll();
  }

  private mountActiveSheet(): void {
    const sheet = this.sheets[this.activeSheetIndex];
    if (!sheet || !this.headerRowEl || !this.tbodyEl || !this.scrollEl || !this.tableEl) return;

    this.mergeLookup = buildMergeLookup(sheet.merges);
    this.tableEl.setAttribute('aria-rowcount', String(sheet.rowCount));
    this.tableEl.setAttribute('aria-colcount', String(sheet.columnCount));

    // Render sticky column header row
    this.headerRowEl.replaceChildren();
    const cornerTh = document.createElement('th');
    cornerTh.className = 'udv-sheet-corner';
    cornerTh.setAttribute('scope', 'col');
    cornerTh.textContent = '#';
    this.headerRowEl.append(cornerTh);

    const colCount = Math.min(sheet.columnCount, 200);
    for (let c = 0; c < colCount; c++) {
      const th = document.createElement('th');
      th.setAttribute('scope', 'col');
      th.textContent = columnIndexToLabel(c);
      this.headerRowEl.append(th);
    }

    this.scrollEl.scrollTop = 0;
    this.scrollEl.scrollLeft = 0;
    this.lastStart = -1;
    this.lastEnd = -1;

    this.renderVisibleRows(true);
  }

  private setupVirtualScroll(): void {
    if (!this.scrollEl) return;
    let rafId = 0;

    const onScroll = (): void => {
      if (rafId || this.destroyed) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        this.renderVisibleRows(false);
      });
    };

    this.scrollEl.addEventListener('scroll', onScroll, { passive: true });
    this.scrollCleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
      this.scrollEl?.removeEventListener('scroll', onScroll);
    };
  }

  private renderVisibleRows(force: boolean): void {
    const sheet = this.sheets[this.activeSheetIndex];
    if (!sheet || !this.scrollEl || !this.tbodyEl) return;

    const scaledRowHeight = ROW_HEIGHT * this.zoom;
    const viewportHeight = Math.max(this.scrollEl.clientHeight, 480);
    const scrollTop = this.scrollEl.scrollTop;

    const visibleCount = Math.ceil(viewportHeight / scaledRowHeight);
    const start = Math.max(0, Math.floor(scrollTop / scaledRowHeight) - OVERSCAN_ROWS);
    const end = Math.min(sheet.rowCount, start + visibleCount + OVERSCAN_ROWS * 2);

    if (!force && start === this.lastStart && end === this.lastEnd) {
      return;
    }
    this.lastStart = start;
    this.lastEnd = end;

    const colCount = Math.min(sheet.columnCount, 200);
    const totalColSpan = colCount + 1;
    const fragment = document.createDocumentFragment();

    // Top spacer row for virtual scroll offset
    const topHeight = Math.max(0, Math.round(start * scaledRowHeight));
    const topSpacer = document.createElement('tr');
    topSpacer.className = 'udv-sheet-spacer';
    const topTd = document.createElement('td');
    topTd.colSpan = totalColSpan;
    topTd.style.height = `${topHeight}px`;
    topTd.style.padding = '0';
    topTd.style.border = '0';
    topSpacer.append(topTd);
    fragment.append(topSpacer);

    for (let r = start; r < end; r++) {
      const rowData = sheet.rows[r] ?? [];
      const tr = document.createElement('tr');
      tr.style.height = `${scaledRowHeight}px`;
      tr.setAttribute('aria-rowindex', String(r + 1));

      const rowHeader = document.createElement('th');
      rowHeader.className = 'udv-sheet-row-header';
      rowHeader.setAttribute('scope', 'row');
      rowHeader.textContent = String(r + 1);
      tr.append(rowHeader);

      for (let c = 0; c < colCount; c++) {
        const key = `${r}:${c}`;
        if (this.mergeLookup.hidden.has(key)) {
          continue;
        }
        const td = document.createElement('td');
        const span = this.mergeLookup.spans.get(key);
        if (span) {
          if (span.rowSpan > 1) td.rowSpan = span.rowSpan;
          if (span.colSpan > 1) td.colSpan = span.colSpan;
        }
        const val = rowData[c] ?? '';
        td.textContent = val;
        td.title = val;
        tr.append(td);
      }
      fragment.append(tr);
    }

    // Bottom spacer row for remaining total scroll height
    const bottomHeight = Math.max(0, Math.round((sheet.rowCount - end) * scaledRowHeight));
    const bottomSpacer = document.createElement('tr');
    bottomSpacer.className = 'udv-sheet-spacer';
    const bottomTd = document.createElement('td');
    bottomTd.colSpan = totalColSpan;
    bottomTd.style.height = `${bottomHeight}px`;
    bottomTd.style.padding = '0';
    bottomTd.style.border = '0';
    bottomSpacer.append(bottomTd);
    fragment.append(bottomSpacer);
    this.tbodyEl.replaceChildren(fragment);
  }

  private applyZoom(): void {
    if (!this.tableEl) return;
    this.tableEl.style.fontSize = `${Math.round(13 * this.zoom * 10) / 10}px`;
  }

  getSheets(): SheetInfo[] {
    return this.sheets.map((s, index) => ({
      index,
      name: s.name,
      rowCount: s.rowCount,
      columnCount: s.columnCount,
    }));
  }

  selectSheet(index: number): void {
    if (index < 0 || index >= this.sheets.length || index === this.activeSheetIndex) return;
    this.activeSheetIndex = index;
    this.mountActiveSheet();
    this.context?.callbacks.onSheetsLoaded?.(this.getSheets(), this.activeSheetIndex);
  }

  setZoom(zoom: number): void {
    this.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(zoom * 100) / 100));
    this.applyZoom();
    this.renderVisibleRows(true);
    this.context?.callbacks.onZoomChange?.(this.zoom, 'actual');
  }

  getZoom(): number {
    return this.zoom;
  }

  async print(): Promise<void> {
    const sheet = this.sheets[this.activeSheetIndex];
    if (!sheet) return;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.append(iframe);
    const doc = iframe.contentDocument;
    if (!doc) {
      iframe.remove();
      return;
    }

    doc.open();
    doc.write(
      '<!doctype html><html><head><title>Print Sheet</title><style>table{border-collapse:collapse;font:11px sans-serif;width:100%}th,td{border:1px solid #ccc;padding:3px 6px;text-align:left}</style></head><body></body></html>',
    );
    doc.close();

    const h = doc.createElement('h2');
    h.textContent = sheet.name;
    doc.body.append(h);

    const table = doc.createElement('table');
    const maxRows = Math.min(sheet.rowCount, 500);
    for (let r = 0; r < maxRows; r++) {
      const tr = doc.createElement('tr');
      const row = sheet.rows[r] ?? [];
      for (let c = 0; c < Math.min(sheet.columnCount, 50); c++) {
        const td = doc.createElement('td');
        td.textContent = row[c] ?? '';
        tr.append(td);
      }
      table.append(tr);
    }
    doc.body.append(table);

    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => iframe.remove(), 1000);
  }

  async setRawMode(raw: boolean): Promise<void> {
    if (this.context?.format !== 'csv' || this.rawMode === raw) return;
    this.rawMode = raw;
    this.scrollCleanup?.();
    this.scrollCleanup = null;
    await this.render();
  }

  setLanguage(language: ViewerLanguage): void {
    this.language = language;
  }

  cancel(): void {
    this.worker?.terminate();
    this.worker = null;
  }

  destroy(): void {
    this.destroyed = true;
    this.cancel();
    this.scrollCleanup?.();
    this.scrollCleanup = null;
    this.sheets = [];
    this.mergeLookup.spans.clear();
    this.mergeLookup.hidden.clear();
    this.headerRowEl = null;
    this.tbodyEl = null;
    this.tableEl = null;
    this.scrollEl?.parentElement?.remove();
    this.scrollEl = null;
    this.context = null;
  }
}
