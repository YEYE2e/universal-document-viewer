import { DocumentViewerError } from '../../core/errors.js';
import { getTranslations } from '../../core/i18n.js';
import { sanitizeSvgToBlobUrl } from '../../security/sanitizer.js';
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
import { renderEmbeddedChartSvg } from './charts.js';
import type { ResolvedCellStyle } from './ooxml-xlsx.js';

const ROW_HEADER_WIDTH = 46;
const COL_HEADER_HEIGHT = 24;
const DEFAULT_ROW_HEIGHT = 24;
const DEFAULT_COL_WIDTH = 86;
const OVERSCAN_ROWS = 10;
const OVERSCAN_COLS = 4;
const MIN_ZOOM = 0.5;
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

function binarySearchOffset(offsets: Float64Array, target: number): number {
  let lo = 0;
  let hi = offsets.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if ((offsets[mid + 1] ?? 0) <= target) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

function applyCellStyle(cellEl: HTMLElement, style: ResolvedCellStyle | undefined): void {
  if (!style) return;
  if (style.bgColor) cellEl.style.backgroundColor = style.bgColor;
  if (style.fontColor) cellEl.style.color = style.fontColor;
  if (style.fontFamily) cellEl.style.fontFamily = `'${style.fontFamily}', Calibri, Arial, sans-serif`;
  if (style.fontSizePt) cellEl.style.fontSize = `${style.fontSizePt}pt`;
  if (style.bold) cellEl.style.fontWeight = '700';
  if (style.italic) cellEl.style.fontStyle = 'italic';

  const deco: string[] = [];
  if (style.underline) deco.push('underline');
  if (style.strike) deco.push('line-through');
  if (deco.length > 0) cellEl.style.textDecoration = deco.join(' ');

  if (style.hAlign) {
    const map: Record<string, string> = {
      left: 'left',
      center: 'center',
      right: 'right',
      justify: 'justify',
      centerContinuous: 'center',
    };
    const jcMap: Record<string, string> = {
      left: 'flex-start',
      center: 'center',
      right: 'flex-end',
      justify: 'flex-start',
      centerContinuous: 'center',
    };
    cellEl.style.textAlign = map[style.hAlign] ?? 'left';
    cellEl.style.justifyContent = jcMap[style.hAlign] ?? 'flex-start';
  }
  if (style.vAlign) {
    const vMap: Record<string, string> = {
      top: 'flex-start',
      center: 'center',
      bottom: 'flex-end',
    };
    cellEl.style.alignItems = vMap[style.vAlign] ?? 'center';
  }
  if (style.wrapText) {
    cellEl.style.whiteSpace = 'pre-wrap';
    cellEl.style.wordBreak = 'break-word';
    cellEl.style.overflowWrap = 'anywhere';
    cellEl.style.lineHeight = '1.25';
  }
  if (style.indent && style.indent > 0) {
    cellEl.style.paddingLeft = `${6 + style.indent * 8}px`;
  }

  if (style.borderTop) cellEl.style.borderTop = `${style.borderTop.style} ${style.borderTop.color}`;
  if (style.borderRight) cellEl.style.borderRight = `${style.borderRight.style} ${style.borderRight.color}`;
  if (style.borderBottom) cellEl.style.borderBottom = `${style.borderBottom.style} ${style.borderBottom.color}`;
  if (style.borderLeft) cellEl.style.borderLeft = `${style.borderLeft.style} ${style.borderLeft.color}`;

  if (style.dataBarColor && style.dataBarPct !== undefined) {
    const pct = Math.max(2, Math.min(100, style.dataBarPct));
    cellEl.style.backgroundColor = style.bgColor ?? '#ffffff';
    cellEl.style.backgroundImage = `linear-gradient(to right, ${style.dataBarColor}b8 0%, ${style.dataBarColor}30 100%)`;
    cellEl.style.backgroundSize = `calc(${pct}% - 4px) calc(100% - 4px)`;
    cellEl.style.backgroundPosition = '2px center';
    cellEl.style.backgroundRepeat = 'no-repeat';
  }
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
  private rawMode = false;
  private rawText = '';

  // Cumulative 2D layout tables for active sheet (unscaled logical px)
  private colWidths: number[] = [];
  private colOffsets = new Float64Array(1);
  private hiddenCols = new Set<number>();
  private rowHeights: number[] = [];
  private rowOffsets = new Float64Array(1);
  private hiddenRows = new Set<number>();
  private totalWidth = 0;
  private totalHeight = 0;

  private scrollEl: HTMLDivElement | null = null;
  private canvasEl: HTMLDivElement | null = null;
  private cellsLayerEl: HTMLDivElement | null = null;
  private overlayLayerEl: HTMLDivElement | null = null;
  private colHeadersEl: HTMLDivElement | null = null;
  private rowHeadersEl: HTMLDivElement | null = null;
  private scrollCleanup: (() => void) | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private worker: Worker | null = null;
  private imageUrls: string[] = [];
  private lastWindowKey = '';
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
      this.rawText = new TextDecoder('utf-8', { fatal: false })
        .decode(context.bytes)
        .slice(0, 500_000);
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
    if (typeof Worker !== 'undefined') {
      try {
        return await this.parseInWorker(bytes, format, signal);
      } catch (err) {
        if (err instanceof DocumentViewerError && err.code === 'ABORTED') {
          throw err;
        }
      }
    }

    const mod = await import('../../workers/spreadsheet.worker.js');
    try {
      return await mod.parseWorkbookBytes(bytes, format);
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
        reject(
          new DocumentViewerError('ABORTED', 'Spreadsheet parsing cancelled.', {
            recoverable: true,
          }),
        );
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

  private revokeImageUrls(): void {
    for (const url of this.imageUrls) {
      URL.revokeObjectURL(url);
    }
    this.imageUrls = [];
  }

  private buildLayoutTables(sheet: ParsedSheet): void {
    const visual = sheet.visual;
    this.hiddenCols = new Set(visual?.hiddenCols ?? []);
    this.hiddenRows = new Set(visual?.hiddenRows ?? []);

    const colCount = Math.min(Math.max(sheet.columnCount, 1), 1024);
    const rowCount = Math.max(sheet.rowCount, 1);

    const defColW = visual?.defaultColWidthPx ?? DEFAULT_COL_WIDTH;
    const defRowH = visual?.defaultRowHeightPx ?? DEFAULT_ROW_HEIGHT;

    this.colWidths = new Array<number>(colCount);
    this.colOffsets = new Float64Array(colCount + 1);
    let x = 0;
    for (let c = 0; c < colCount; c++) {
      this.colOffsets[c] = x;
      const w = this.hiddenCols.has(c) ? 0 : (visual?.colWidths[c] ?? defColW);
      this.colWidths[c] = w;
      x += w;
    }
    this.colOffsets[colCount] = x;

    this.rowHeights = new Array<number>(rowCount);
    this.rowOffsets = new Float64Array(rowCount + 1);
    let y = 0;
    for (let r = 0; r < rowCount; r++) {
      this.rowOffsets[r] = y;
      const h = this.hiddenRows.has(r) ? 0 : (visual?.rowHeights[r] ?? defRowH);
      this.rowHeights[r] = h;
      y += h;
    }
    this.rowOffsets[rowCount] = y;

    // Expand canvas if embedded images or charts extend beyond data cells
    let maxImgRight = x;
    let maxImgBottom = y;
    if (visual) {
      for (const img of visual.images) {
        maxImgRight = Math.max(maxImgRight, img.leftPx + img.widthPx + 16);
        maxImgBottom = Math.max(maxImgBottom, img.topPx + img.heightPx + 16);
      }
      for (const ch of visual.charts) {
        maxImgRight = Math.max(maxImgRight, ch.leftPx + ch.widthPx + 16);
        maxImgBottom = Math.max(maxImgBottom, ch.topPx + ch.heightPx + 16);
      }
    }

    this.totalWidth = Math.ceil(maxImgRight);
    this.totalHeight = Math.ceil(maxImgBottom);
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

    const canvas = document.createElement('div');
    canvas.className = 'udv-sheet-canvas';

    const corner = document.createElement('div');
    corner.className = 'udv-sheet-corner-cell';
    corner.setAttribute('aria-hidden', 'true');
    corner.textContent = '#';

    const colHeaders = document.createElement('div');
    colHeaders.className = 'udv-sheet-col-headers';

    const rowHeaders = document.createElement('div');
    rowHeaders.className = 'udv-sheet-row-headers';

    const cellsLayer = document.createElement('div');
    cellsLayer.className = 'udv-sheet-cells-layer';
    cellsLayer.setAttribute('role', 'grid');

    const overlayLayer = document.createElement('div');
    overlayLayer.className = 'udv-sheet-overlay-layer';

    canvas.append(cellsLayer, overlayLayer, colHeaders, rowHeaders, corner);
    scrollEl.append(canvas);
    root.append(scrollEl);
    container.append(root);

    this.scrollEl = scrollEl;
    this.canvasEl = canvas;
    this.colHeadersEl = colHeaders;
    this.rowHeadersEl = rowHeaders;
    this.cellsLayerEl = cellsLayer;
    this.overlayLayerEl = overlayLayer;

    await this.mountActiveSheet();
    this.setupVirtualScroll();
    this.setupResizeObserver();
  }

  private async mountActiveSheet(): Promise<void> {
    const sheet = this.sheets[this.activeSheetIndex];
    if (!sheet || !this.canvasEl || !this.scrollEl || !this.overlayLayerEl || !this.cellsLayerEl) {
      return;
    }

    this.revokeImageUrls();
    this.overlayLayerEl.replaceChildren();
    this.mergeLookup = buildMergeLookup(sheet.merges);
    this.buildLayoutTables(sheet);

    this.cellsLayerEl.setAttribute('aria-rowcount', String(sheet.rowCount));
    this.cellsLayerEl.setAttribute('aria-colcount', String(sheet.columnCount));

    this.applyCanvasDimensions();
    this.scrollEl.scrollTop = 0;
    this.scrollEl.scrollLeft = 0;
    this.lastWindowKey = '';

    await this.mountOverlays(sheet);
    this.renderVisibleWindow(true);
  }

  private applyCanvasDimensions(): void {
    if (!this.canvasEl || !this.colHeadersEl || !this.rowHeadersEl || !this.cellsLayerEl || !this.overlayLayerEl) {
      return;
    }
    const z = this.zoom;
    const w = Math.ceil(this.totalWidth * z);
    const h = Math.ceil(this.totalHeight * z);
    this.canvasEl.style.width = `${w + ROW_HEADER_WIDTH}px`;
    this.canvasEl.style.height = `${h + COL_HEADER_HEIGHT}px`;
    this.colHeadersEl.style.width = `${w}px`;
    this.rowHeadersEl.style.height = `${h}px`;
    this.cellsLayerEl.style.width = `${w}px`;
    this.cellsLayerEl.style.height = `${h}px`;
    this.overlayLayerEl.style.width = `${w}px`;
    this.overlayLayerEl.style.height = `${h}px`;
  }

  private async mountOverlays(sheet: ParsedSheet): Promise<void> {
    if (!this.overlayLayerEl || !sheet.visual) return;
    const z = this.zoom;
    const frag = document.createDocumentFragment();

    for (const imgData of sheet.visual.images) {
      let url: string;
      if (imgData.mimeType === 'image/svg+xml') {
        const svgText = new TextDecoder('utf-8', { fatal: false }).decode(imgData.bytes);
        url = await sanitizeSvgToBlobUrl(svgText);
      } else {
        const buf = new ArrayBuffer(imgData.bytes.byteLength);
        new Uint8Array(buf).set(imgData.bytes);
        url = URL.createObjectURL(new Blob([buf], { type: imgData.mimeType }));
      }
      this.imageUrls.push(url);

      const img = document.createElement('img');
      img.className = 'udv-sheet-embedded-img';
      img.src = url;
      img.alt = imgData.alt;
      img.draggable = false;
      img.style.left = `${imgData.leftPx * z}px`;
      img.style.top = `${imgData.topPx * z}px`;
      img.style.width = `${imgData.widthPx * z}px`;
      img.style.height = `${imgData.heightPx * z}px`;
      frag.append(img);
    }

    for (const chart of sheet.visual.charts) {
      const wrap = document.createElement('div');
      wrap.className = 'udv-sheet-embedded-chart';
      wrap.style.left = `${chart.leftPx * z}px`;
      wrap.style.top = `${chart.topPx * z}px`;
      wrap.style.width = `${chart.widthPx * z}px`;
      wrap.style.height = `${chart.heightPx * z}px`;
      const svg = renderEmbeddedChartSvg(chart);
      svg.style.width = '100%';
      svg.style.height = '100%';
      wrap.append(svg);
      frag.append(wrap);
    }

    if (!this.destroyed && this.overlayLayerEl) {
      this.overlayLayerEl.replaceChildren(frag);
    }
  }

  private setupVirtualScroll(): void {
    if (!this.scrollEl) return;
    let rafId = 0;

    const onScroll = (): void => {
      if (rafId || this.destroyed) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        this.renderVisibleWindow(false);
      });
    };

    this.scrollEl.addEventListener('scroll', onScroll, { passive: true });
    this.scrollCleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
      this.scrollEl?.removeEventListener('scroll', onScroll);
    };
  }

  private setupResizeObserver(): void {
    this.resizeObserver?.disconnect();
    if (!this.scrollEl || typeof ResizeObserver === 'undefined') return;
    this.resizeObserver = new ResizeObserver(() => {
      if (!this.destroyed) this.renderVisibleWindow(true);
    });
    this.resizeObserver.observe(this.scrollEl);
  }

  private renderVisibleWindow(force: boolean): void {
    const sheet = this.sheets[this.activeSheetIndex];
    if (!sheet || !this.scrollEl || !this.cellsLayerEl || !this.colHeadersEl || !this.rowHeadersEl) {
      return;
    }

    const z = this.zoom;
    const vw = Math.max(this.scrollEl.clientWidth, 480) / z;
    const vh = Math.max(this.scrollEl.clientHeight, 480) / z;
    const scrollLeft = this.scrollEl.scrollLeft / z;
    const scrollTop = this.scrollEl.scrollTop / z;

    const maxRows = this.rowHeights.length;
    const maxCols = this.colWidths.length;

    const startRow = Math.max(0, binarySearchOffset(this.rowOffsets, scrollTop) - OVERSCAN_ROWS);
    const endRow = Math.min(
      maxRows,
      binarySearchOffset(this.rowOffsets, scrollTop + vh) + 1 + OVERSCAN_ROWS,
    );
    const startCol = Math.max(0, binarySearchOffset(this.colOffsets, scrollLeft) - OVERSCAN_COLS);
    const endCol = Math.min(
      maxCols,
      binarySearchOffset(this.colOffsets, scrollLeft + vw) + 1 + OVERSCAN_COLS,
    );

    const key = `${startRow}:${endRow}:${startCol}:${endCol}:${z}`;
    if (!force && key === this.lastWindowKey) return;
    this.lastWindowKey = key;

    // Column headers
    const colFrag = document.createDocumentFragment();
    for (let c = startCol; c < endCol; c++) {
      const w = this.colWidths[c] ?? 0;
      if (w <= 0) continue;
      const ch = document.createElement('div');
      ch.className = 'udv-sheet-col-header';
      ch.style.left = `${(this.colOffsets[c] ?? 0) * z}px`;
      ch.style.width = `${w * z}px`;
      ch.textContent = columnIndexToLabel(c);
      colFrag.append(ch);
    }
    this.colHeadersEl.replaceChildren(colFrag);

    // Row headers
    const rowFrag = document.createDocumentFragment();
    for (let r = startRow; r < endRow; r++) {
      const h = this.rowHeights[r] ?? 0;
      if (h <= 0) continue;
      const rh = document.createElement('div');
      rh.className = 'udv-sheet-row-header-cell';
      rh.style.top = `${(this.rowOffsets[r] ?? 0) * z}px`;
      rh.style.height = `${h * z}px`;
      rh.textContent = String(r + 1);
      rowFrag.append(rh);
    }
    this.rowHeadersEl.replaceChildren(rowFrag);

    // Visible cells (true 2D virtualization)
    const visual = sheet.visual;
    const cellFrag = document.createDocumentFragment();

    for (let r = startRow; r < endRow; r++) {
      const baseH = this.rowHeights[r] ?? 0;
      if (baseH <= 0) continue;
      const rowData = sheet.rows[r] ?? [];
      const rowTop = (this.rowOffsets[r] ?? 0) * z;

      for (let c = startCol; c < endCol; c++) {
        const baseW = this.colWidths[c] ?? 0;
        if (baseW <= 0) continue;

        const cellKey = `${r}:${c}`;
        if (this.mergeLookup.hidden.has(cellKey)) continue;

        const span = this.mergeLookup.spans.get(cellKey);
        const endR = span ? Math.min(maxRows, r + span.rowSpan) : r + 1;
        const endC = span ? Math.min(maxCols, c + span.colSpan) : c + 1;

        const cellW = ((this.colOffsets[endC] ?? 0) - (this.colOffsets[c] ?? 0)) * z;
        const cellH = ((this.rowOffsets[endR] ?? 0) - (this.rowOffsets[r] ?? 0)) * z;
        if (cellW <= 0 || cellH <= 0) continue;

        const cellLeft = (this.colOffsets[c] ?? 0) * z;
        const cell = document.createElement('div');
        cell.className = 'udv-sheet-cell';
        cell.setAttribute('role', 'gridcell');
        cell.setAttribute('aria-rowindex', String(r + 1));
        cell.setAttribute('aria-colindex', String(c + 1));
        if (span) {
          if (span.colSpan > 1) cell.setAttribute('aria-colspan', String(span.colSpan));
          if (span.rowSpan > 1) cell.setAttribute('aria-rowspan', String(span.rowSpan));
        }

        cell.style.left = `${cellLeft}px`;
        cell.style.top = `${rowTop}px`;
        cell.style.width = `${cellW}px`;
        cell.style.height = `${cellH}px`;

        const styleIdx = visual?.cellStyles[cellKey];
        const baseStyle = styleIdx !== undefined ? visual?.styleTable[styleIdx] : undefined;
        const condOverride = visual?.conditionalOverrides[cellKey];
        const mergedStyle =
          baseStyle || condOverride ? { ...baseStyle, ...condOverride } : undefined;
        applyCellStyle(cell, mergedStyle);

        if (z !== 1 && mergedStyle?.fontSizePt) {
          cell.style.fontSize = `${mergedStyle.fontSizePt * z}pt`;
        } else if (z !== 1) {
          cell.style.fontSize = `${12 * z}px`;
        }

        const val = rowData[c] ?? '';
        cell.textContent = val;
        if (val) cell.title = val;
        cellFrag.append(cell);
      }
    }

    this.cellsLayerEl.replaceChildren(cellFrag);
  }

  getSheets(): SheetInfo[] {
    return this.sheets.map((s, index) => ({
      index,
      name: s.name,
      rowCount: s.rowCount,
      columnCount: s.columnCount,
    }));
  }

  async selectSheet(index: number): Promise<void> {
    if (index < 0 || index >= this.sheets.length || index === this.activeSheetIndex) return;
    this.activeSheetIndex = index;
    await this.mountActiveSheet();
    this.context?.callbacks.onSheetsLoaded?.(this.getSheets(), this.activeSheetIndex);
  }

  async setZoom(zoom: number): Promise<void> {
    this.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(zoom * 100) / 100));
    this.applyCanvasDimensions();
    const sheet = this.sheets[this.activeSheetIndex];
    if (sheet) {
      await this.mountOverlays(sheet);
    }
    this.renderVisibleWindow(true);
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
      '<!doctype html><html><head><title>Print Sheet</title><style>table{border-collapse:collapse;font:11px sans-serif;width:100%}th,td{border:1px solid #cbd5e1;padding:3px 6px;text-align:left}</style></head><body></body></html>',
    );
    doc.close();

    const h = doc.createElement('h2');
    h.textContent = sheet.name;
    doc.body.append(h);

    const table = doc.createElement('table');
    const maxRows = Math.min(sheet.rowCount, 500);
    for (let r = 0; r < maxRows; r++) {
      if (this.hiddenRows.has(r)) continue;
      const tr = doc.createElement('tr');
      const row = sheet.rows[r] ?? [];
      for (let c = 0; c < Math.min(sheet.columnCount, 50); c++) {
        if (this.hiddenCols.has(c)) continue;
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
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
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
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.revokeImageUrls();
    this.sheets = [];
    this.colWidths = [];
    this.rowHeights = [];
    this.hiddenCols.clear();
    this.hiddenRows.clear();
    this.mergeLookup.spans.clear();
    this.mergeLookup.hidden.clear();
    this.canvasEl = null;
    this.colHeadersEl = null;
    this.rowHeadersEl = null;
    this.cellsLayerEl = null;
    this.overlayLayerEl = null;
    this.scrollEl?.parentElement?.remove();
    this.scrollEl = null;
    this.context = null;
  }
}
