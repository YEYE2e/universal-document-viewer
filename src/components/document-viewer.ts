import { defaultRendererRegistry } from '../core/default-renderers.js';
import { DocumentViewerError, isAbortError } from '../core/errors.js';
import { getTranslations, normalizeLanguage } from '../core/i18n.js';
import { loadDocumentSource } from '../core/loader.js';
import { detectDocumentFormat, detectFormatHint, FORMAT_CATEGORIES } from '../core/magic-bytes.js';
import type { RendererRegistry } from '../core/registry.js';
import { ResourceManager } from '../core/resource-manager.js';
import { VIEWER_STYLES } from '../styles/viewer.css.js';
import type {
  ConversionProvider,
  DocumentActionEventDetail,
  DocumentDestroyedEventDetail,
  DocumentErrorEventDetail,
  DocumentFormat,
  DocumentLoadedEventDetail,
  DocumentLoadingEventDetail,
  DocumentPageChangeEventDetail,
  DocumentRenderer,
  DocumentSource,
  DocumentZoomChangeEventDetail,
  FitMode,
  RendererCapabilities,
  RequestConfig,
  SecurityPolicy,
  SheetInfo,
  ViewerLanguage,
  ViewerTheme,
} from '../types/index.js';
import { DEFAULT_SECURITY_POLICY } from '../types/index.js';
import { createIcon } from './icons.js';

const EMPTY_CAPABILITIES: RendererCapabilities = {
  pagination: false,
  zoom: false,
  rotation: false,
  fitModes: [],
  print: false,
  download: false,
  thumbnails: false,
  sheets: false,
  textSelection: false,
  rawToggle: false,
  mediaControls: false,
};

const OBSERVED_ATTRIBUTES = [
  'src',
  'filename',
  'mime-type',
  'theme',
  'toolbar',
  'readonly',
  'allow-download',
  'allow-print',
  'initial-page',
  'initial-zoom',
  'language',
  'fit-mode',
  'worker-base-url',
] as const;

type ObservedAttribute = (typeof OBSERVED_ATTRIBUTES)[number];

let defaultWorkerBaseUrl: string | undefined;
try {
  defaultWorkerBaseUrl = new URL(/* @vite-ignore */ './workers/', import.meta.url).href;
} catch {
  defaultWorkerBaseUrl = undefined;
}

function getBaseElementClass(): typeof HTMLElement {
  if (typeof HTMLElement !== 'undefined') return HTMLElement;
  return Object as unknown as typeof HTMLElement;
}

const BaseHTMLElement: typeof HTMLElement = getBaseElementClass();

function parseBooleanAttr(element: HTMLElement, name: string, defaultValue: boolean): boolean {
  if (!element.hasAttribute(name)) return defaultValue;
  const val = element.getAttribute(name);
  if (val === null || val === '' || val.toLowerCase() === 'true') return true;
  if (val.toLowerCase() === 'false') return false;
  return true;
}

function parseFitMode(val: string | null): FitMode {
  if (val === 'width' || val === 'page' || val === 'actual' || val === 'auto') {
    return val;
  }
  return 'auto';
}

function parseTheme(val: string | null): ViewerTheme {
  if (val === 'light' || val === 'dark' || val === 'auto') {
    return val;
  }
  return 'auto';
}

export class DocumentViewerElement extends BaseHTMLElement {
  static get observedAttributes(): readonly ObservedAttribute[] {
    return OBSERVED_ATTRIBUTES;
  }

  private readonly shadow: ShadowRoot;
  private readonly internals: ElementInternals | null;
  private readonly resources = new ResourceManager();

  private registry: RendererRegistry = defaultRendererRegistry;
  private _conversionProvider: ConversionProvider | null = null;
  private _preferConversionFormats: DocumentFormat[] = [];
  private _requestConfig: RequestConfig | undefined;
  private _securityPolicy: SecurityPolicy = { ...DEFAULT_SECURITY_POLICY };

  private activeBytes: Uint8Array | null = null;
  private activeFilename = '';
  private activeFormat: DocumentFormat = 'unknown';
  private activeMimeType = '';
  private activeCapabilities: RendererCapabilities = EMPTY_CAPABILITIES;
  private lastSource: DocumentSource | null = null;
  private currentPage = 1;
  private totalPages = 1;
  private currentZoom = 1;
  private rawMode = false;
  private thumbnailsOpen = false;
  private isConnectedOnce = false;
  private hostListenersBound = false;
  private pendingSrcLoad = false;
  private loadSequence = 0;

  // Shadow DOM refs
  private rootEl!: HTMLDivElement;
  private toolbarEl!: HTMLElement;
  private filenameEl!: HTMLSpanElement;
  private formatBadgeEl!: HTMLSpanElement;
  private readonlyBadgeEl!: HTMLSpanElement;
  private noticeBarEl!: HTMLDivElement;
  private navGroupEl!: HTMLDivElement;
  private prevBtn!: HTMLButtonElement;
  private nextBtn!: HTMLButtonElement;
  private pageInput!: HTMLInputElement;
  private pageTotalEl!: HTMLSpanElement;
  private zoomGroupEl!: HTMLDivElement;
  private zoomOutBtn!: HTMLButtonElement;
  private zoomInBtn!: HTMLButtonElement;
  private zoomResetBtn!: HTMLButtonElement;
  private fitGroupEl!: HTMLDivElement;
  private fitWidthBtn!: HTMLButtonElement;
  private fitPageBtn!: HTMLButtonElement;
  private rotateGroupEl!: HTMLDivElement;
  private rotateLeftBtn!: HTMLButtonElement;
  private rotateRightBtn!: HTMLButtonElement;
  private thumbsBtn!: HTMLButtonElement;
  private rawBtn!: HTMLButtonElement;
  private fullscreenBtn!: HTMLButtonElement;
  private printBtn!: HTMLButtonElement;
  private downloadBtn!: HTMLButtonElement;
  private sidebarEl!: HTMLElement;
  private viewportEl!: HTMLDivElement;
  private loadingOverlayEl!: HTMLDivElement;
  private loadingTextEl!: HTMLDivElement;
  private progressBarEl!: HTMLDivElement;
  private progressFillEl!: HTMLDivElement;
  private stateOverlayEl!: HTMLDivElement;
  private sheetTabsEl!: HTMLDivElement;
  private liveRegionEl!: HTMLDivElement;

  constructor() {
    super();
    this.shadow = this.attachShadow({ mode: 'open' });
    this.internals = typeof this.attachInternals === 'function' ? this.attachInternals() : null;
    if (this.internals) {
      try {
        this.internals.role = 'region';
      } catch {
        // Older browsers without ElementInternals ARIA mixin
      }
    }
    this.buildDom();
  }

  // ---- Public Properties & Attribute Reflection ----

  get src(): string | null {
    return this.getAttribute('src');
  }
  set src(value: string | null) {
    if (value === null) this.removeAttribute('src');
    else this.setAttribute('src', value);
  }

  get filename(): string | null {
    return this.getAttribute('filename');
  }
  set filename(value: string | null) {
    if (value === null) this.removeAttribute('filename');
    else this.setAttribute('filename', value);
  }

  get mimeType(): string | null {
    return this.getAttribute('mime-type');
  }
  set mimeType(value: string | null) {
    if (value === null) this.removeAttribute('mime-type');
    else this.setAttribute('mime-type', value);
  }

  get theme(): ViewerTheme {
    return parseTheme(this.getAttribute('theme'));
  }
  set theme(value: ViewerTheme) {
    this.setAttribute('theme', value);
  }

  get toolbar(): boolean {
    return parseBooleanAttr(this, 'toolbar', true);
  }
  set toolbar(value: boolean) {
    this.setAttribute('toolbar', value ? 'true' : 'false');
  }

  get readonly(): boolean {
    return parseBooleanAttr(this, 'readonly', false);
  }
  set readonly(value: boolean) {
    if (value) this.setAttribute('readonly', '');
    else this.removeAttribute('readonly');
  }

  get allowDownload(): boolean {
    return parseBooleanAttr(this, 'allow-download', true);
  }
  set allowDownload(value: boolean) {
    this.setAttribute('allow-download', value ? 'true' : 'false');
  }

  get allowPrint(): boolean {
    return parseBooleanAttr(this, 'allow-print', true);
  }
  set allowPrint(value: boolean) {
    this.setAttribute('allow-print', value ? 'true' : 'false');
  }

  get initialPage(): number {
    const raw = Number.parseInt(this.getAttribute('initial-page') ?? '1', 10);
    return Number.isFinite(raw) && raw >= 1 ? raw : 1;
  }
  set initialPage(value: number) {
    this.setAttribute('initial-page', String(Math.max(1, Math.floor(value))));
  }

  get initialZoom(): number {
    const raw = Number.parseFloat(this.getAttribute('initial-zoom') ?? '1');
    return Number.isFinite(raw) && raw > 0 ? raw : 1;
  }
  set initialZoom(value: number) {
    this.setAttribute('initial-zoom', String(value));
  }

  get language(): ViewerLanguage {
    return normalizeLanguage(this.getAttribute('language'));
  }
  set language(value: ViewerLanguage) {
    this.setAttribute('language', value);
  }

  get fitMode(): FitMode {
    return parseFitMode(this.getAttribute('fit-mode'));
  }
  set fitMode(value: FitMode) {
    this.setAttribute('fit-mode', value);
  }

  get workerBaseUrl(): string | undefined {
    return this.getAttribute('worker-base-url') ?? defaultWorkerBaseUrl;
  }
  set workerBaseUrl(value: string | undefined) {
    if (value) this.setAttribute('worker-base-url', value);
    else this.removeAttribute('worker-base-url');
  }

  get conversionProvider(): ConversionProvider | null {
    return this._conversionProvider;
  }
  set conversionProvider(provider: ConversionProvider | null) {
    this._conversionProvider = provider;
  }

  get preferConversionFormats(): DocumentFormat[] {
    return [...this._preferConversionFormats];
  }
  set preferConversionFormats(formats: readonly DocumentFormat[]) {
    this._preferConversionFormats = [...formats];
  }

  get requestConfig(): RequestConfig | undefined {
    return this._requestConfig;
  }
  set requestConfig(config: RequestConfig | undefined) {
    this._requestConfig = config;
  }

  get securityPolicy(): SecurityPolicy {
    return this._securityPolicy;
  }
  set securityPolicy(policy: Partial<SecurityPolicy>) {
    this._securityPolicy = { ...DEFAULT_SECURITY_POLICY, ...policy };
  }

  get rendererRegistry(): RendererRegistry {
    return this.registry;
  }
  set rendererRegistry(registry: RendererRegistry) {
    this.registry = registry;
  }

  // ---- Lifecycle Callbacks ----

  connectedCallback(): void {
    this.isConnectedOnce = true;
    if (!this.hasAttribute('tabindex')) {
      this.tabIndex = 0;
    }
    this.applyTranslations();
    this.syncToolbarVisibility();
    this.bindHostListeners();

    if (this.src && !this.activeBytes && !this.pendingSrcLoad) {
      this.scheduleSrcLoad();
    } else if (!this.src && !this.lastSource) {
      this.showEmptyState();
    }
  }

  disconnectedCallback(): void {
    this.loadSequence++;
    const hadDoc = Boolean(this.activeBytes || this.resources.getRenderer());
    const prevFilename = this.activeFilename;
    this.hostListenersBound = false;
    this.activeBytes = null;
    this.lastSource = null;
    this.viewportEl.replaceChildren();
    this.sidebarEl.replaceChildren();
    this.sheetTabsEl.replaceChildren();
    void this.resources.disposeAll().then(() => {
      if (hadDoc) {
        this.emit('document-destroyed', {
          ...(prevFilename ? { filename: prevFilename } : {}),
          reason: 'disconnected',
        });
      }
    });
  }

  attributeChangedCallback(
    name: ObservedAttribute,
    oldValue: string | null,
    newValue: string | null,
  ): void {
    if (oldValue === newValue) return;

    if (name === 'theme') {
      this.resources.getRenderer()?.setTheme?.(this.theme);
      return;
    }

    if (name === 'language') {
      this.applyTranslations();
      this.resources.getRenderer()?.setLanguage?.(this.language);
      return;
    }

    if (
      name === 'toolbar' ||
      name === 'readonly' ||
      name === 'allow-download' ||
      name === 'allow-print'
    ) {
      this.syncToolbarVisibility();
      return;
    }

    if (name === 'fit-mode' && this.resources.getRenderer()?.setFitMode) {
      void this.resources.getRenderer()?.setFitMode?.(this.fitMode);
      return;
    }

    if (name === 'src' && this.isConnectedOnce) {
      if (newValue) {
        this.scheduleSrcLoad();
      } else {
        void this.clear();
      }
    }
  }

  // ---- Public Imperative API ----

  async load(
    source: DocumentSource,
    options?: { filename?: string; mimeType?: string },
  ): Promise<void> {
    const seq = ++this.loadSequence;
    this.lastSource = source;
    this.setCustomState('loading');

    // Abort and clean previous document before starting the next load
    await this.resources.abortAndDestroyRenderer();
    if (seq !== this.loadSequence) return;

    this.activeBytes = null;
    this.activeFormat = 'unknown';
    this.activeCapabilities = EMPTY_CAPABILITIES;
    this.rawMode = false;
    this.thumbnailsOpen = false;
    this.sidebarEl.hidden = true;
    this.sidebarEl.replaceChildren();
    this.sheetTabsEl.hidden = true;
    this.sheetTabsEl.replaceChildren();
    this.noticeBarEl.hidden = true;
    this.noticeBarEl.textContent = '';
    this.viewportEl.replaceChildren();
    this.syncToolbarVisibility();

    const controller = this.resources.createAbortController();
    const startTime = performance.now();

    const sourceType: DocumentLoadingEventDetail['sourceType'] =
      typeof source === 'string' || source instanceof URL
        ? 'url'
        : source instanceof Blob
          ? typeof File !== 'undefined' && source instanceof File
            ? 'file'
            : 'blob'
          : source instanceof ArrayBuffer || source instanceof Uint8Array
            ? 'buffer'
            : 'provider';

    const isFileSource =
      (typeof File !== 'undefined' && source instanceof File) ||
      Object.prototype.toString.call(source) === '[object File]';
    const embeddedFilename = isFileSource
      ? (source as File).name || undefined
      : typeof source === 'object' &&
          source !== null &&
          !(source instanceof URL) &&
          typeof (source as { filename?: unknown }).filename === 'string'
        ? (source as { filename: string }).filename || undefined
        : undefined;
    const embeddedMime =
      typeof source === 'object' &&
      source !== null &&
      !(source instanceof URL) &&
      typeof (source as { mimeType?: unknown; type?: unknown }).mimeType === 'string'
        ? (source as { mimeType: string }).mimeType || undefined
        : typeof Blob !== 'undefined' && source instanceof Blob && source.type
          ? source.type
          : undefined;

    const filenameHint = options?.filename ?? embeddedFilename ?? this.filename ?? undefined;
    const mimeHint = options?.mimeType ?? embeddedMime ?? this.mimeType ?? undefined;
    const formatHint = detectFormatHint(filenameHint, mimeHint);

    this.showLoading(0, undefined);
    this.emit('document-loading', {
      sourceType,
      filename: filenameHint ?? '',
      ...(formatHint !== 'unknown' ? { format: formatHint } : {}),
    });

    try {
      const loaded = await loadDocumentSource(source, {
        ...(filenameHint ? { filenameHint } : {}),
        ...(mimeHint ? { mimeTypeHint: mimeHint } : {}),
        ...(this._requestConfig ? { requestConfig: this._requestConfig } : {}),
        securityPolicy: this._securityPolicy,
        signal: controller.signal,
        onProgress: (loadedBytes, totalBytes) => {
          if (seq === this.loadSequence) {
            this.showLoading(loadedBytes, totalBytes);
          }
        },
      });

      if (seq !== this.loadSequence || controller.signal.aborted) return;

      const detection = detectDocumentFormat(loaded.bytes, loaded.filename, loaded.mimeType);
      this.activeBytes = loaded.bytes;
      this.activeFilename = loaded.filename;
      this.activeMimeType = detection.mimeType;
      this.activeFormat = detection.format;
      this.updateFileMeta();

      let renderBytes = loaded.bytes;
      let renderFormat: DocumentFormat = detection.format;
      let renderMime = detection.mimeType;
      let convertedFrom: DocumentFormat | undefined;

      // Optional conversion pathway for legacy formats or explicitly preferred formats
      const prefersConversion =
        this._preferConversionFormats.includes(renderFormat) &&
        Boolean(this._conversionProvider?.supportedFormats.includes(renderFormat));

      if (prefersConversion || (!this.registry.has(renderFormat) && detection.category === 'convertible')) {
        if (!this._conversionProvider || !this._conversionProvider.supportedFormats.includes(renderFormat)) {
          throw new DocumentViewerError(
            'CONVERSION_REQUIRED',
            getTranslations(this.language).conversionRequiredHint,
            { format: renderFormat, recoverable: false },
          );
        }

        const converted = await this._conversionProvider.convert(
          {
            bytes: loaded.bytes,
            filename: loaded.filename,
            mimeType: detection.mimeType,
            format: renderFormat,
          },
          controller.signal,
        );

        if (seq !== this.loadSequence || controller.signal.aborted) return;

        convertedFrom = renderFormat;
        renderBytes = converted.bytes;
        renderFormat = 'pdf';
        renderMime = 'application/pdf';
      }

      const renderer = await this.registry.resolve(renderFormat);
      if (!renderer) {
        throw new DocumentViewerError(
          'UNSUPPORTED_FORMAT',
          `Format "${renderFormat}" is not supported.`,
          { format: renderFormat },
        );
      }

      if (seq !== this.loadSequence || controller.signal.aborted) {
        await renderer.destroy();
        return;
      }

      this.resources.setRenderer(renderer);

      const meta = await renderer.load({
        container: this.viewportEl,
        abortSignal: controller.signal,
        theme: this.theme,
        language: this.language,
        filename: loaded.filename,
        mimeType: renderMime,
        format: renderFormat,
        ...(loaded.sourceUrl ? { sourceUrl: loaded.sourceUrl } : {}),
        bytes: renderBytes,
        supportsRangeRequests: loaded.supportsRangeRequests,
        initialPage: this.initialPage,
        initialZoom: this.initialZoom,
        fitMode: this.fitMode,
        ...(this._requestConfig ? { requestConfig: this._requestConfig } : {}),
        ...(this.workerBaseUrl ? { workerBaseUrl: this.workerBaseUrl } : {}),
        securityPolicy: this._securityPolicy,
        callbacks: {
          onPageChange: (page, total) => this.handlePageChange(page, total),
          onZoomChange: (zoom, fit) => this.handleZoomChange(zoom, fit),
          onSheetsLoaded: (sheets, activeIdx) => this.renderSheetTabs(sheets, activeIdx),
          onProgress: (l, t) => this.showLoading(l, t),
          onStatusMessage: (msg) => this.announce(msg),
        },
      });

      if (seq !== this.loadSequence || controller.signal.aborted) {
        await renderer.destroy();
        return;
      }

      await renderer.render();

      if (seq !== this.loadSequence || controller.signal.aborted) {
        await renderer.destroy();
        return;
      }

      this.activeCapabilities = renderer.getCapabilities();
      this.currentPage = renderer.getCurrentPage?.() ?? this.initialPage;
      this.totalPages = meta.pageCount || 1;
      this.currentZoom = renderer.getZoom?.() ?? meta.zoom ?? 1;
      this.rawMode = meta.rawMode ?? false;

      if (meta.sheets && meta.sheets.length > 0) {
        this.renderSheetTabs(meta.sheets, 0);
      }

      const notices: string[] = [];
      if (detection.mismatchWarning) {
        notices.push(getTranslations(this.language).formatMismatch);
      }
      if (meta.fidelityNote) {
        notices.push(meta.fidelityNote);
      }
      if (notices.length > 0) {
        this.noticeBarEl.textContent = notices.join(' · ');
        this.noticeBarEl.hidden = false;
      }

      this.hideOverlays();
      this.syncToolbarVisibility();
      this.updateNavControls();
      this.updateZoomLabel();
      this.setCustomState('ready');
      this.announce(`${loaded.filename} loaded`);

      const durationMs = Math.round((performance.now() - startTime) * 100) / 100;
      const detail: DocumentLoadedEventDetail = {
        filename: loaded.filename,
        format: detection.format,
        category: detection.category,
        mimeType: detection.mimeType,
        byteLength: loaded.bytes.byteLength,
        pageCount: this.totalPages,
        rendererId: renderer.id,
        capabilities: this.activeCapabilities,
        ...(convertedFrom ? { convertedFrom } : {}),
        durationMs,
      };
      this.emit('document-loaded', detail);
    } catch (error) {
      if (seq !== this.loadSequence || isAbortError(error)) {
        return;
      }
      const viewerError =
        error instanceof DocumentViewerError
          ? error
          : new DocumentViewerError(
              'RENDER_ERROR',
              error instanceof Error ? error.message : 'Unexpected rendering error.',
              { cause: error },
            );

      this.setCustomState('error');
      this.showErrorState(viewerError);
      this.syncToolbarVisibility();

      const errDetail: DocumentErrorEventDetail = {
        code: viewerError.code,
        message: viewerError.message,
        ...(this.activeFilename ? { filename: this.activeFilename } : {}),
        ...(viewerError.format ? { format: viewerError.format } : {}),
        ...(viewerError.statusCode !== undefined ? { statusCode: viewerError.statusCode } : {}),
        recoverable: viewerError.recoverable,
      };
      this.emit('document-error', errDetail);
    } finally {
      this.resources.releaseAbortController(controller);
    }
  }

  async reload(): Promise<void> {
    if (this.lastSource) {
      await this.load(this.lastSource);
    } else if (this.src) {
      await this.load(this.src);
    }
  }

  async clear(): Promise<void> {
    this.loadSequence++;
    const prevFilename = this.activeFilename;
    await this.resources.abortAndDestroyRenderer();
    this.activeBytes = null;
    this.activeFilename = '';
    this.activeFormat = 'unknown';
    this.activeCapabilities = EMPTY_CAPABILITIES;
    this.lastSource = null;
    this.viewportEl.replaceChildren();
    this.sidebarEl.replaceChildren();
    this.sidebarEl.hidden = true;
    this.sheetTabsEl.replaceChildren();
    this.sheetTabsEl.hidden = true;
    this.noticeBarEl.hidden = true;
    this.updateFileMeta();
    this.syncToolbarVisibility();
    this.showEmptyState();
    this.emit('document-destroyed', {
      ...(prevFilename ? { filename: prevFilename } : {}),
      reason: 'reload',
    });
  }

  async destroy(): Promise<void> {
    this.loadSequence++;
    const prevFilename = this.activeFilename;
    this.hostListenersBound = false;
    await this.resources.disposeAll();
    this.activeBytes = null;
    this.lastSource = null;
    this.activeCapabilities = EMPTY_CAPABILITIES;
    this.viewportEl.replaceChildren();
    this.sidebarEl.replaceChildren();
    this.sheetTabsEl.replaceChildren();
    this.emit('document-destroyed', {
      ...(prevFilename ? { filename: prevFilename } : {}),
      reason: 'destroy',
    });
  }

  async goToPage(page: number): Promise<void> {
    await this.resources.getRenderer()?.goToPage?.(page);
  }

  async setZoom(zoom: number): Promise<void> {
    await this.resources.getRenderer()?.setZoom?.(zoom);
  }

  async rotate(degrees: number): Promise<void> {
    const renderer = this.resources.getRenderer();
    if (!renderer?.rotate) return;
    await renderer.rotate(degrees);
  }

  async print(): Promise<void> {
    if (!this.allowPrint) return;
    const renderer = this.resources.getRenderer();
    if (!renderer?.print) return;
    const allowed = this.emitCancelable('document-print', {
      filename: this.activeFilename,
      format: this.activeFormat,
    });
    if (allowed) {
      await renderer.print();
    }
  }

  download(): void {
    if (!this.allowDownload || !this.activeBytes) return;
    const allowed = this.emitCancelable('document-download', {
      filename: this.activeFilename,
      format: this.activeFormat,
    });
    if (!allowed) return;

    const copy = new ArrayBuffer(this.activeBytes.byteLength);
    new Uint8Array(copy).set(this.activeBytes);
    const blob = new Blob([copy], { type: this.activeMimeType || 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = this.activeFilename || 'document';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  getActiveRenderer(): DocumentRenderer | null {
    return this.resources.getRenderer();
  }

  // ---- Internal Helpers ----

  private scheduleSrcLoad(): void {
    if (this.pendingSrcLoad) return;
    this.pendingSrcLoad = true;
    queueMicrotask(() => {
      this.pendingSrcLoad = false;
      if (this.isConnected && this.src) {
        void this.load(this.src);
      }
    });
  }

  private setCustomState(state: 'loading' | 'ready' | 'error' | 'idle'): void {
    if (!this.internals?.states) return;
    try {
      this.internals.states.delete('loading');
      this.internals.states.delete('ready');
      this.internals.states.delete('error');
      if (state !== 'idle') {
        this.internals.states.add(state);
      }
    } catch {
      // Ignore on runtimes without CustomStateSet
    }
  }

  private emit<K extends keyof HTMLElementEventMap>(
    type: K,
    detail: HTMLElementEventMap[K] extends CustomEvent<infer D> ? D : never,
  ): void {
    this.dispatchEvent(
      new CustomEvent(type, {
        bubbles: true,
        composed: true,
        detail,
      }),
    );
  }

  private emitCancelable(type: 'document-download' | 'document-print', detail: DocumentActionEventDetail): boolean {
    const event = new CustomEvent(type, {
      bubbles: true,
      composed: true,
      cancelable: true,
      detail,
    });
    return this.dispatchEvent(event);
  }

  private announce(message: string): void {
    this.liveRegionEl.textContent = message;
  }

  private handlePageChange(page: number, total: number): void {
    this.currentPage = page;
    this.totalPages = total;
    this.updateNavControls();
    this.updateActiveThumbnail();
    const detail: DocumentPageChangeEventDetail = { page, totalPages: total };
    this.emit('document-page-change', detail);
  }

  private handleZoomChange(zoom: number, fitMode: FitMode): void {
    this.currentZoom = zoom;
    this.updateZoomLabel();
    const detail: DocumentZoomChangeEventDetail = { zoom, fitMode };
    this.emit('document-zoom-change', detail);
  }

  private updateFileMeta(): void {
    this.filenameEl.textContent = this.activeFilename;
    this.filenameEl.title = this.activeFilename;
    this.formatBadgeEl.textContent = this.activeFormat !== 'unknown' ? this.activeFormat.toUpperCase() : '';
    this.formatBadgeEl.hidden = this.activeFormat === 'unknown';
  }

  private updateNavControls(): void {
    this.pageInput.value = String(this.currentPage);
    this.pageInput.max = String(this.totalPages);
    this.pageTotalEl.textContent = `${getTranslations(this.language).ofPages} ${this.totalPages}`;
    this.prevBtn.disabled = this.currentPage <= 1;
    this.nextBtn.disabled = this.currentPage >= this.totalPages;
  }

  private updateZoomLabel(): void {
    this.zoomResetBtn.textContent = `${Math.round(this.currentZoom * 100)}%`;
  }

  private syncToolbarVisibility(): void {
    const caps = this.activeCapabilities;
    this.toolbarEl.hidden = !this.toolbar;
    this.readonlyBadgeEl.hidden = !this.readonly;

    this.navGroupEl.hidden = !caps.pagination || this.totalPages <= 1;
    this.zoomGroupEl.hidden = !caps.zoom;
    this.fitGroupEl.hidden =
      !caps.fitModes.includes('width') && !caps.fitModes.includes('page');
    this.fitWidthBtn.hidden = !caps.fitModes.includes('width');
    this.fitPageBtn.hidden = !caps.fitModes.includes('page');
    this.rotateGroupEl.hidden = !caps.rotation;
    this.thumbsBtn.hidden = !caps.thumbnails || this.totalPages <= 1;
    this.rawBtn.hidden = !caps.rawToggle;
    this.rawBtn.setAttribute('aria-pressed', String(this.rawMode));
    this.printBtn.hidden = !caps.print || !this.allowPrint;
    this.downloadBtn.hidden = !this.allowDownload || !this.activeBytes;
  }

  private async toggleThumbnails(): Promise<void> {
    const renderer = this.resources.getRenderer();
    if (!renderer?.getThumbnail) return;

    this.thumbnailsOpen = !this.thumbnailsOpen;
    this.sidebarEl.hidden = !this.thumbnailsOpen;
    this.thumbsBtn.setAttribute('aria-pressed', String(this.thumbnailsOpen));

    if (!this.thumbnailsOpen || this.sidebarEl.childElementCount > 0) {
      this.updateActiveThumbnail();
      return;
    }

    const fragment = document.createDocumentFragment();
    for (let i = 1; i <= this.totalPages; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'udv-thumb-btn';
      btn.dataset['page'] = String(i);
      btn.setAttribute('aria-label', `Page ${i}`);
      if (i === this.currentPage) btn.setAttribute('aria-current', 'page');

      const num = document.createElement('span');
      num.className = 'udv-thumb-num';
      num.textContent = String(i);
      btn.append(num);

      btn.addEventListener('click', () => void this.goToPage(i));
      fragment.append(btn);
    }
    this.sidebarEl.append(fragment);

    // Lazily populate thumbnail images one by one
    for (let i = 1; i <= this.totalPages; i++) {
      if (!this.thumbnailsOpen) break;
      const item = await renderer.getThumbnail(i, 136);
      if (!item || !this.thumbnailsOpen) continue;
      const btn = this.sidebarEl.querySelector<HTMLButtonElement>(`button[data-page="${i}"]`);
      if (btn && !btn.querySelector('img')) {
        const img = document.createElement('img');
        img.src = item.dataUrl;
        img.alt = `Thumbnail page ${i}`;
        img.width = item.width;
        img.height = item.height;
        btn.prepend(img);
      }
    }
  }

  private updateActiveThumbnail(): void {
    for (const btn of Array.from(this.sidebarEl.querySelectorAll<HTMLButtonElement>('.udv-thumb-btn'))) {
      const p = Number.parseInt(btn.dataset['page'] ?? '', 10);
      if (p === this.currentPage) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    }
  }

  private renderSheetTabs(sheets: SheetInfo[], activeIndex: number): void {
    this.sheetTabsEl.replaceChildren();
    if (sheets.length === 0) {
      this.sheetTabsEl.hidden = true;
      return;
    }

    const t = getTranslations(this.language);
    this.sheetTabsEl.setAttribute('aria-label', t.sheetTabsLabel);

    for (const sheet of sheets) {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'udv-sheet-tab';
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', String(sheet.index === activeIndex));
      tab.textContent = sheet.name;
      tab.title = `${sheet.name} (${sheet.rowCount} ${t.rowsCount})`;
      tab.addEventListener('click', () => {
        void this.resources.getRenderer()?.selectSheet?.(sheet.index);
      });
      this.sheetTabsEl.append(tab);
    }

    this.sheetTabsEl.hidden = false;
  }

  private showLoading(loaded: number, total: number | undefined): void {
    this.stateOverlayEl.hidden = true;
    this.loadingOverlayEl.hidden = false;
    this.loadingTextEl.textContent = getTranslations(this.language).loading;
    if (total && total > 0) {
      const pct = Math.min(100, Math.round((loaded / total) * 100));
      this.progressBarEl.hidden = false;
      this.progressFillEl.style.width = `${pct}%`;
    } else {
      this.progressBarEl.hidden = true;
    }
  }

  private showEmptyState(): void {
    this.loadingOverlayEl.hidden = true;
    this.stateOverlayEl.hidden = false;
    this.stateOverlayEl.replaceChildren();

    const card = document.createElement('div');
    card.className = 'udv-state-card';
    card.append(createIcon('file'));

    const p = document.createElement('p');
    p.className = 'udv-state-message';
    p.textContent = getTranslations(this.language).emptyState;
    card.append(p);

    this.stateOverlayEl.append(card);
  }

  private showErrorState(error: DocumentViewerError): void {
    const t = getTranslations(this.language);
    this.loadingOverlayEl.hidden = true;
    this.stateOverlayEl.hidden = false;
    this.stateOverlayEl.replaceChildren();

    const card = document.createElement('div');
    card.className = `udv-state-card ${error.code === 'CONVERSION_REQUIRED' ? '' : 'is-error'}`;
    card.setAttribute('role', 'alert');
    card.setAttribute('part', 'error');

    card.append(createIcon('alert'));

    const title = document.createElement('h3');
    title.className = 'udv-state-title';
    title.textContent =
      error.code === 'CONVERSION_REQUIRED'
        ? t.conversionRequiredTitle
        : error.code === 'UNSUPPORTED_FORMAT'
          ? t.unsupportedTitle
          : t.errorTitle;

    const msg = document.createElement('p');
    msg.className = 'udv-state-message';
    msg.textContent =
      error.code === 'CONVERSION_REQUIRED' ? t.conversionRequiredHint : error.message;

    const actions = document.createElement('div');
    actions.className = 'udv-state-actions';

    if (error.recoverable && this.lastSource) {
      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'udv-btn udv-btn-primary';
      retryBtn.textContent = t.retry;
      retryBtn.addEventListener('click', () => void this.reload());
      actions.append(retryBtn);
    }

    if (this.allowDownload && this.activeBytes) {
      const dlBtn = document.createElement('button');
      dlBtn.type = 'button';
      dlBtn.className = 'udv-btn udv-btn-primary';
      dlBtn.append(createIcon('download'));
      const span = document.createElement('span');
      span.textContent = t.download;
      dlBtn.append(span);
      dlBtn.addEventListener('click', () => this.download());
      actions.append(dlBtn);
    }

    card.append(title, msg);
    if (actions.childElementCount > 0) card.append(actions);
    this.stateOverlayEl.append(card);
  }

  private hideOverlays(): void {
    this.loadingOverlayEl.hidden = true;
    this.stateOverlayEl.hidden = true;
  }

  private toggleFullscreen(): void {
    if (document.fullscreenElement === this.rootEl) {
      void document.exitFullscreen?.();
    } else {
      void this.rootEl.requestFullscreen?.();
    }
  }

  private applyTranslations(): void {
    const t = getTranslations(this.language);
    this.rootEl.setAttribute('aria-label', t.viewerLabel);
    this.toolbarEl.setAttribute('aria-label', t.toolbarLabel);
    this.prevBtn.setAttribute('aria-label', t.previousPage);
    this.prevBtn.title = t.previousPage;
    this.nextBtn.setAttribute('aria-label', t.nextPage);
    this.nextBtn.title = t.nextPage;
    this.pageInput.setAttribute('aria-label', t.pageInput);
    this.zoomOutBtn.setAttribute('aria-label', t.zoomOut);
    this.zoomOutBtn.title = t.zoomOut;
    this.zoomInBtn.setAttribute('aria-label', t.zoomIn);
    this.zoomInBtn.title = t.zoomIn;
    this.zoomResetBtn.setAttribute('aria-label', t.zoomReset);
    this.zoomResetBtn.title = t.zoomReset;
    this.fitWidthBtn.setAttribute('aria-label', t.fitWidth);
    this.fitWidthBtn.title = t.fitWidth;
    this.fitPageBtn.setAttribute('aria-label', t.fitPage);
    this.fitPageBtn.title = t.fitPage;
    this.rotateLeftBtn.setAttribute('aria-label', t.rotateLeft);
    this.rotateLeftBtn.title = t.rotateLeft;
    this.rotateRightBtn.setAttribute('aria-label', t.rotateRight);
    this.rotateRightBtn.title = t.rotateRight;
    this.thumbsBtn.setAttribute('aria-label', t.thumbnails);
    this.thumbsBtn.title = t.thumbnails;
    this.rawBtn.setAttribute('aria-label', this.rawMode ? t.renderedToggle : t.rawToggle);
    this.rawBtn.title = this.rawMode ? t.renderedToggle : t.rawToggle;
    this.fullscreenBtn.setAttribute('aria-label', t.fullscreen);
    this.fullscreenBtn.title = t.fullscreen;
    this.printBtn.setAttribute('aria-label', t.print);
    this.printBtn.title = t.print;
    this.downloadBtn.setAttribute('aria-label', t.download);
    this.downloadBtn.title = t.download;
    this.readonlyBadgeEl.textContent = t.readonlyBadge;
    this.loadingTextEl.textContent = t.loading;
    this.pageTotalEl.textContent = `${t.ofPages} ${this.totalPages}`;
  }

  private bindHostListeners(): void {
    if (this.hostListenersBound) return;
    this.hostListenersBound = true;

    const onKeyDown = (event: KeyboardEvent): void => {
      const target = event.composedPath()[0] as HTMLElement | undefined;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      const renderer = this.resources.getRenderer();
      if (!renderer) return;

      switch (event.key) {
        case 'ArrowLeft':
        case 'PageUp':
          if (this.activeCapabilities.pagination && this.currentPage > 1) {
            event.preventDefault();
            void this.goToPage(this.currentPage - 1);
          }
          break;
        case 'ArrowRight':
        case 'PageDown':
          if (this.activeCapabilities.pagination && this.currentPage < this.totalPages) {
            event.preventDefault();
            void this.goToPage(this.currentPage + 1);
          }
          break;
        case '+':
        case '=':
          if (this.activeCapabilities.zoom) {
            event.preventDefault();
            void this.setZoom(this.currentZoom + 0.2);
          }
          break;
        case '-':
          if (this.activeCapabilities.zoom) {
            event.preventDefault();
            void this.setZoom(this.currentZoom - 0.2);
          }
          break;
        case '0':
          if (this.activeCapabilities.zoom) {
            event.preventDefault();
            void this.setZoom(1);
          }
          break;
        case 'r':
        case 'R':
          if (this.activeCapabilities.rotation) {
            event.preventDefault();
            const currentRot = renderer.getRotation?.() ?? 0;
            void this.rotate(event.shiftKey ? currentRot - 90 : currentRot + 90);
          }
          break;
        case 'f':
        case 'F':
          event.preventDefault();
          this.toggleFullscreen();
          break;
        case 'Escape':
          if (this.thumbnailsOpen) {
            void this.toggleThumbnails();
          }
          break;
      }
    };

    const onFullscreenChange = (): void => {
      const isFs = document.fullscreenElement === this.rootEl;
      const t = getTranslations(this.language);
      this.fullscreenBtn.replaceChildren(createIcon(isFs ? 'exitFullscreen' : 'fullscreen'));
      this.fullscreenBtn.setAttribute('aria-label', isFs ? t.exitFullscreen : t.fullscreen);
      this.fullscreenBtn.title = isFs ? t.exitFullscreen : t.fullscreen;
    };

    this.addEventListener('keydown', onKeyDown);
    document.addEventListener('fullscreenchange', onFullscreenChange);

    this.resources.addCleanup(() => {
      this.hostListenersBound = false;
      this.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    });
  }

  private createToolbarButton(iconName: Parameters<typeof createIcon>[0], onClick: () => void): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'udv-btn';
    btn.setAttribute('part', 'button');
    btn.append(createIcon(iconName));
    btn.addEventListener('click', onClick);
    return btn;
  }

  private buildDom(): void {
    const style = document.createElement('style');
    style.textContent = VIEWER_STYLES;

    const root = document.createElement('div');
    root.className = 'udv-root';
    root.setAttribute('part', 'container');
    root.setAttribute('role', 'application');

    // Toolbar
    const toolbar = document.createElement('header');
    toolbar.className = 'udv-toolbar';
    toolbar.setAttribute('part', 'toolbar');
    toolbar.setAttribute('role', 'toolbar');

    // Left: sidebar toggle + file meta
    const leftGroup = document.createElement('div');
    leftGroup.className = 'udv-group';
    leftGroup.setAttribute('part', 'toolbar-group');

    this.thumbsBtn = this.createToolbarButton('sidebar', () => void this.toggleThumbnails());
    this.thumbsBtn.setAttribute('aria-pressed', 'false');

    const meta = document.createElement('div');
    meta.className = 'udv-file-meta';

    this.filenameEl = document.createElement('span');
    this.filenameEl.className = 'udv-filename';
    this.filenameEl.setAttribute('part', 'title');

    this.formatBadgeEl = document.createElement('span');
    this.formatBadgeEl.className = 'udv-badge';
    this.formatBadgeEl.setAttribute('part', 'badge');
    this.formatBadgeEl.hidden = true;

    this.readonlyBadgeEl = document.createElement('span');
    this.readonlyBadgeEl.className = 'udv-badge udv-badge-readonly';
    this.readonlyBadgeEl.hidden = true;

    meta.append(this.filenameEl, this.formatBadgeEl, this.readonlyBadgeEl);
    leftGroup.append(this.thumbsBtn, meta);

    // Center: pagination + zoom + fit + rotate
    const centerGroup = document.createElement('div');
    centerGroup.className = 'udv-group';
    centerGroup.setAttribute('part', 'toolbar-group');

    this.navGroupEl = document.createElement('div');
    this.navGroupEl.className = 'udv-group';
    this.prevBtn = this.createToolbarButton('chevronLeft', () => {
      if (this.currentPage > 1) void this.goToPage(this.currentPage - 1);
    });
    this.pageInput = document.createElement('input');
    this.pageInput.type = 'number';
    this.pageInput.className = 'udv-page-input';
    this.pageInput.min = '1';
    this.pageInput.value = '1';
    this.pageInput.addEventListener('change', () => {
      const p = Number.parseInt(this.pageInput.value, 10);
      if (Number.isFinite(p)) void this.goToPage(p);
    });
    this.pageTotalEl = document.createElement('span');
    this.nextBtn = this.createToolbarButton('chevronRight', () => {
      if (this.currentPage < this.totalPages) void this.goToPage(this.currentPage + 1);
    });
    const pageWrap = document.createElement('div');
    pageWrap.className = 'udv-page-control';
    pageWrap.append(this.pageInput, this.pageTotalEl);
    this.navGroupEl.append(this.prevBtn, pageWrap, this.nextBtn);

    this.zoomGroupEl = document.createElement('div');
    this.zoomGroupEl.className = 'udv-group';
    this.zoomOutBtn = this.createToolbarButton('zoomOut', () => {
      void this.setZoom(this.currentZoom - 0.2);
    });
    this.zoomResetBtn = document.createElement('button');
    this.zoomResetBtn.type = 'button';
    this.zoomResetBtn.className = 'udv-btn udv-zoom-label';
    this.zoomResetBtn.setAttribute('part', 'button');
    this.zoomResetBtn.textContent = '100%';
    this.zoomResetBtn.addEventListener('click', () => void this.setZoom(1));
    this.zoomInBtn = this.createToolbarButton('zoomIn', () => {
      void this.setZoom(this.currentZoom + 0.2);
    });
    this.zoomGroupEl.append(this.zoomOutBtn, this.zoomResetBtn, this.zoomInBtn);

    this.fitGroupEl = document.createElement('div');
    this.fitGroupEl.className = 'udv-group udv-fit-group';
    this.fitWidthBtn = this.createToolbarButton('fitWidth', () => {
      void this.resources.getRenderer()?.setFitMode?.('width');
    });
    this.fitPageBtn = this.createToolbarButton('fitPage', () => {
      void this.resources.getRenderer()?.setFitMode?.('page');
    });
    this.fitGroupEl.append(this.fitWidthBtn, this.fitPageBtn);

    this.rotateGroupEl = document.createElement('div');
    this.rotateGroupEl.className = 'udv-group';
    this.rotateLeftBtn = this.createToolbarButton('rotateLeft', () => {
      const rot = this.resources.getRenderer()?.getRotation?.() ?? 0;
      void this.rotate(rot - 90);
    });
    this.rotateRightBtn = this.createToolbarButton('rotateRight', () => {
      const rot = this.resources.getRenderer()?.getRotation?.() ?? 0;
      void this.rotate(rot + 90);
    });
    this.rotateGroupEl.append(this.rotateLeftBtn, this.rotateRightBtn);

    centerGroup.append(this.navGroupEl, this.zoomGroupEl, this.fitGroupEl, this.rotateGroupEl);

    // Right: raw toggle, fullscreen, print, download
    const rightGroup = document.createElement('div');
    rightGroup.className = 'udv-group';
    rightGroup.setAttribute('part', 'toolbar-group');

    this.rawBtn = this.createToolbarButton('code', () => {
      const renderer = this.resources.getRenderer();
      if (!renderer?.setRawMode) return;
      this.rawMode = !this.rawMode;
      void renderer.setRawMode(this.rawMode);
      this.rawBtn.setAttribute('aria-pressed', String(this.rawMode));
      this.applyTranslations();
    });
    this.fullscreenBtn = this.createToolbarButton('fullscreen', () => this.toggleFullscreen());
    this.printBtn = this.createToolbarButton('print', () => void this.print());
    this.downloadBtn = this.createToolbarButton('download', () => this.download());

    rightGroup.append(this.rawBtn, this.fullscreenBtn, this.printBtn, this.downloadBtn);
    toolbar.append(leftGroup, centerGroup, rightGroup);

    // Notice bar (mismatch / fidelity)
    this.noticeBarEl = document.createElement('div');
    this.noticeBarEl.className = 'udv-notice-bar';
    this.noticeBarEl.setAttribute('part', 'status');
    this.noticeBarEl.hidden = true;

    // Body (sidebar + viewport + overlays)
    const body = document.createElement('div');
    body.className = 'udv-body';

    this.sidebarEl = document.createElement('aside');
    this.sidebarEl.className = 'udv-sidebar';
    this.sidebarEl.setAttribute('part', 'sidebar');
    this.sidebarEl.hidden = true;

    this.viewportEl = document.createElement('div');
    this.viewportEl.className = 'udv-viewport';
    this.viewportEl.setAttribute('part', 'viewport');

    // Loading overlay
    this.loadingOverlayEl = document.createElement('div');
    this.loadingOverlayEl.className = 'udv-overlay';
    this.loadingOverlayEl.hidden = true;
    const spinner = document.createElement('div');
    spinner.className = 'udv-spinner';
    spinner.setAttribute('aria-hidden', 'true');
    this.loadingTextEl = document.createElement('div');
    this.progressBarEl = document.createElement('div');
    this.progressBarEl.className = 'udv-progress-bar';
    this.progressBarEl.hidden = true;
    this.progressFillEl = document.createElement('div');
    this.progressFillEl.className = 'udv-progress-fill';
    this.progressBarEl.append(this.progressFillEl);
    this.loadingOverlayEl.append(spinner, this.loadingTextEl, this.progressBarEl);

    // Error / empty overlay
    this.stateOverlayEl = document.createElement('div');
    this.stateOverlayEl.className = 'udv-overlay';
    this.stateOverlayEl.hidden = true;

    body.append(this.sidebarEl, this.viewportEl, this.loadingOverlayEl, this.stateOverlayEl);

    // Sheet tabs bar (for XLSX/XLS/CSV)
    this.sheetTabsEl = document.createElement('div');
    this.sheetTabsEl.className = 'udv-sheet-tabs';
    this.sheetTabsEl.setAttribute('part', 'sheet-tabs');
    this.sheetTabsEl.setAttribute('role', 'tablist');
    this.sheetTabsEl.hidden = true;

    // Screen reader live region
    this.liveRegionEl = document.createElement('div');
    this.liveRegionEl.className = 'udv-sr-only';
    this.liveRegionEl.setAttribute('aria-live', 'polite');

    root.append(toolbar, this.noticeBarEl, body, this.sheetTabsEl, this.liveRegionEl);
    this.shadow.append(style, root);

    this.rootEl = root;
    this.toolbarEl = toolbar;
  }
}

export function registerDocumentViewer(tagName = 'document-viewer'): void {
  if (typeof customElements === 'undefined') return;
  if (!customElements.get(tagName)) {
    customElements.define(tagName, DocumentViewerElement);
  }
}

export type { DocumentDestroyedEventDetail };
export { FORMAT_CATEGORIES };

declare global {
  interface HTMLElementTagNameMap {
    'document-viewer': DocumentViewerElement;
  }
}
