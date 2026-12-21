import type * as PdfJsNamespace from 'pdfjs-dist';
import type {
  PDFDocumentLoadingTask,
  PDFDocumentProxy,
  RenderTask,
  TextLayer as TextLayerInstance,
} from 'pdfjs-dist';
import { DocumentViewerError } from '../../core/errors.js';
import { getTranslations } from '../../core/i18n.js';
import type {
  DocumentRenderer,
  FitMode,
  LoadDocumentMetadata,
  RendererCapabilities,
  RendererContext,
  ThumbnailItem,
  ViewerLanguage,
  ViewerTheme,
} from '../../types/index.js';

type PdfJsModule = typeof PdfJsNamespace;

interface PageSlot {
  pageNumber: number;
  wrapper: HTMLDivElement;
  canvas: HTMLCanvasElement;
  textLayerDiv: HTMLDivElement;
  renderTask: RenderTask | null;
  textLayer: TextLayerInstance | null;
  renderedScale: number;
  renderedRotation: number;
  rendering: boolean;
  baseWidth: number;
  baseHeight: number;
}

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4.0;

function clampZoom(z: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(z * 100) / 100));
}

function resolveWorkerSrc(workerBaseUrl: string | undefined): string {
  if (workerBaseUrl) {
    const normalized = workerBaseUrl.endsWith('/') ? workerBaseUrl : `${workerBaseUrl}/`;
    return new URL('pdf.worker.min.mjs', normalized).href;
  }
  return new URL(/* @vite-ignore */ '../workers/pdf.worker.min.mjs', import.meta.url).href;
}

export class PdfRenderer implements DocumentRenderer {
  readonly id = 'pdf';
  readonly supportedFormats = ['pdf'] as const;

  private pdfjs: PdfJsModule | null = null;
  private loadingTask: PDFDocumentLoadingTask | null = null;
  private pdfDoc: PDFDocumentProxy | null = null;
  private context: RendererContext | null = null;
  private language: ViewerLanguage = 'en';
  private rootEl: HTMLDivElement | null = null;
  private observer: IntersectionObserver | null = null;
  private scrollListener: (() => void) | null = null;
  private slots: PageSlot[] = [];
  private currentPage = 1;
  private pageCount = 0;
  private zoom = 1;
  private fitMode: FitMode = 'width';
  private rotation = 0;
  private destroyed = false;
  private renderGeneration = 0;
  private thumbnailCache = new Map<number, ThumbnailItem>();

  getCapabilities(): RendererCapabilities {
    return {
      pagination: true,
      zoom: true,
      rotation: true,
      fitModes: ['auto', 'width', 'page', 'actual'],
      print: true,
      download: true,
      thumbnails: true,
      sheets: false,
      textSelection: true,
      rawToggle: false,
      mediaControls: false,
    };
  }

  async load(context: RendererContext): Promise<LoadDocumentMetadata> {
    this.context = context;
    this.language = context.language;
    this.fitMode = context.fitMode;
    this.zoom = clampZoom(context.initialZoom || 1);
    this.currentPage = Math.max(1, context.initialPage || 1);
    this.rotation = 0;
    this.destroyed = false;

    const pdfjs = await import('pdfjs-dist');
    this.pdfjs = pdfjs;
    pdfjs.GlobalWorkerOptions.workerSrc = resolveWorkerSrc(context.workerBaseUrl);

    if (context.abortSignal.aborted || this.destroyed) {
      throw new DocumentViewerError('ABORTED', 'PDF loading was cancelled.', { recoverable: true });
    }

    const useRangeUrl =
      Boolean(context.sourceUrl) &&
      Boolean(context.supportsRangeRequests) &&
      !context.requestConfig?.fetch &&
      context.bytes.byteLength === 0;

    let headers: Record<string, string> | undefined;
    if (useRangeUrl && context.requestConfig?.headers) {
      headers =
        typeof context.requestConfig.headers === 'function'
          ? await context.requestConfig.headers()
          : { ...context.requestConfig.headers };
    }

    const loadingTask = pdfjs.getDocument({
      ...(useRangeUrl && context.sourceUrl
        ? {
            url: context.sourceUrl,
            disableRange: false,
            disableStream: false,
            disableAutoFetch: false,
            withCredentials: context.requestConfig?.credentials === 'include',
            ...(headers ? { httpHeaders: headers } : {}),
          }
        : {
            data: context.bytes.slice(),
          }),
      useSystemFonts: true,
    });

    this.loadingTask = loadingTask;

    loadingTask.onProgress = (progress: { loaded: number; total: number }) => {
      context.callbacks.onProgress?.(progress.loaded, progress.total || undefined);
    };

    loadingTask.onPassword = (updatePassword: (password: string) => void, reason: number) => {
      const isIncorrect = reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD;
      this.showPasswordPrompt(context.container, isIncorrect, (pwd) => {
        if (pwd === null) {
          void loadingTask.destroy();
        } else {
          updatePassword(pwd);
        }
      });
    };

    const onAbort = (): void => {
      void loadingTask.destroy();
    };
    context.abortSignal.addEventListener('abort', onAbort, { once: true });

    try {
      const pdfDoc = await loadingTask.promise;
      if (this.destroyed || context.abortSignal.aborted) {
        await pdfDoc.cleanup();
        throw new DocumentViewerError('ABORTED', 'PDF loading was cancelled.', {
          recoverable: true,
        });
      }

      this.pdfDoc = pdfDoc;
      this.pageCount = pdfDoc.numPages;
      this.currentPage = Math.min(Math.max(1, context.initialPage || 1), this.pageCount);

      if (this.fitMode === 'width' || this.fitMode === 'page' || this.fitMode === 'auto') {
        this.zoom = await this.computeFitZoom(this.fitMode);
      }

      return {
        pageCount: this.pageCount,
        zoom: this.zoom,
        rotation: this.rotation,
      };
    } catch (error) {
      if (error instanceof DocumentViewerError) {
        throw error;
      }
      if (context.abortSignal.aborted || this.destroyed) {
        throw new DocumentViewerError('ABORTED', 'PDF loading was cancelled.', {
          recoverable: true,
          cause: error,
        });
      }
      const errName = error instanceof Error ? error.name : '';
      if (errName === 'PasswordException') {
        throw new DocumentViewerError(
          'PASSWORD_REQUIRED',
          'Password is required to open this PDF document.',
          { format: 'pdf', recoverable: true, cause: error },
        );
      }
      throw new DocumentViewerError(
        'CORRUPT_FILE',
        error instanceof Error ? error.message : 'Unable to parse PDF document.',
        { format: 'pdf', cause: error },
      );
    } finally {
      context.abortSignal.removeEventListener('abort', onAbort);
    }
  }

  private showPasswordPrompt(
    container: HTMLElement,
    incorrect: boolean,
    onSubmit: (password: string | null) => void,
  ): void {
    const t = getTranslations(this.language);
    container.replaceChildren();

    const card = document.createElement('div');
    card.className = 'udv-password-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', t.passwordTitle);

    const heading = document.createElement('h3');
    heading.textContent = t.passwordTitle;

    const desc = document.createElement('p');
    desc.textContent = incorrect ? t.passwordIncorrect : t.passwordDescription;
    if (incorrect) {
      desc.className = 'udv-error-text';
      desc.setAttribute('role', 'alert');
    }

    const form = document.createElement('form');
    form.className = 'udv-password-form';

    const input = document.createElement('input');
    input.type = 'password';
    input.placeholder = t.passwordPlaceholder;
    input.autocomplete = 'off';
    input.required = true;
    input.setAttribute('aria-label', t.passwordPlaceholder);

    const button = document.createElement('button');
    button.type = 'submit';
    button.textContent = t.passwordSubmit;

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      onSubmit(input.value);
    });

    form.append(input, button);
    card.append(heading, desc, form);
    container.append(card);
    input.focus();
  }

  async render(): Promise<void> {
    if (!this.context || !this.pdfDoc || this.destroyed) return;

    const container = this.context.container;
    container.replaceChildren();

    const root = document.createElement('div');
    root.className = 'udv-pdf-root';

    const pagesEl = document.createElement('div');
    pagesEl.className = 'udv-pdf-pages';
    root.append(pagesEl);
    container.append(root);

    this.rootEl = root;
    this.slots = [];

    const firstPage = await this.pdfDoc.getPage(1);
    const defaultVp = firstPage.getViewport({ scale: 1, rotation: this.rotation });

    for (let i = 1; i <= this.pageCount; i++) {
      const wrapper = document.createElement('div');
      wrapper.className = 'udv-pdf-page';
      wrapper.dataset['pageNumber'] = String(i);
      wrapper.setAttribute('role', 'region');
      wrapper.setAttribute('aria-label', `Page ${i} of ${this.pageCount}`);

      const canvas = document.createElement('canvas');
      canvas.className = 'udv-pdf-canvas';

      const textLayerDiv = document.createElement('div');
      textLayerDiv.className = 'udv-pdf-text-layer textLayer';

      wrapper.append(canvas, textLayerDiv);
      pagesEl.append(wrapper);

      const slot: PageSlot = {
        pageNumber: i,
        wrapper,
        canvas,
        textLayerDiv,
        renderTask: null,
        textLayer: null,
        renderedScale: 0,
        renderedRotation: -1,
        rendering: false,
        baseWidth: defaultVp.width,
        baseHeight: defaultVp.height,
      };
      this.applySlotDimensions(slot, this.zoom);
      this.slots.push(slot);
    }

    this.setupObserver();
    this.setupScrollTracking();

    if (this.currentPage > 1) {
      await this.goToPage(this.currentPage);
    } else {
      // Eagerly render first visible page(s) so initial paint doesn't wait for IntersectionObserver
      const firstSlot = this.slots[0];
      if (firstSlot) {
        await this.renderPageSlot(firstSlot);
      }
      if (this.slots[1]) {
        void this.renderPageSlot(this.slots[1]);
      }
    }
  }

  private applySlotDimensions(slot: PageSlot, scale: number): void {
    const w = Math.floor(slot.baseWidth * scale);
    const h = Math.floor(slot.baseHeight * scale);
    slot.wrapper.style.width = `${w}px`;
    slot.wrapper.style.height = `${h}px`;
    slot.wrapper.style.setProperty('--scale-factor', String(scale));
    slot.wrapper.style.setProperty('--total-scale-factor', String(scale));
  }

  private setupObserver(): void {
    this.observer?.disconnect();
    if (!this.context || typeof IntersectionObserver === 'undefined') {
      // Fallback: render first 3 pages when IntersectionObserver is unavailable
      for (const slot of this.slots.slice(0, 3)) {
        void this.renderPageSlot(slot);
      }
      return;
    }

    this.observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const target = entry.target as HTMLElement;
          const num = Number.parseInt(target.dataset['pageNumber'] ?? '', 10);
          const slot = this.slots[num - 1];
          if (!slot) continue;
          if (entry.isIntersecting) {
            void this.renderPageSlot(slot);
          } else if (slot.rendering) {
            this.cancelSlot(slot);
          }
        }
      },
      {
        root: this.context.container,
        rootMargin: '400px 0px',
        threshold: 0.01,
      },
    );

    for (const slot of this.slots) {
      this.observer.observe(slot.wrapper);
    }
  }

  private setupScrollTracking(): void {
    if (!this.context) return;
    const container = this.context.container;
    let ticking = false;

    const onScroll = (): void => {
      if (ticking || this.destroyed) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        this.updateCurrentPageFromScroll();
      });
    };

    container.addEventListener('scroll', onScroll, { passive: true });
    this.scrollListener = () => container.removeEventListener('scroll', onScroll);
  }

  private updateCurrentPageFromScroll(): void {
    if (!this.context || this.slots.length === 0) return;
    const containerRect = this.context.container.getBoundingClientRect();
    const centerY = containerRect.top + containerRect.height / 2;

    let closestPage = this.currentPage;
    let closestDist = Number.POSITIVE_INFINITY;

    for (const slot of this.slots) {
      const rect = slot.wrapper.getBoundingClientRect();
      const pageCenter = rect.top + rect.height / 2;
      const dist = Math.abs(pageCenter - centerY);
      if (dist < closestDist) {
        closestDist = dist;
        closestPage = slot.pageNumber;
      }
    }

    if (closestPage !== this.currentPage) {
      this.currentPage = closestPage;
      this.context.callbacks.onPageChange?.(this.currentPage, this.pageCount);
    }
  }

  private cancelSlot(slot: PageSlot): void {
    try {
      slot.renderTask?.cancel();
    } catch {
      // Ignore already cancelled tasks
    }
    try {
      slot.textLayer?.cancel();
    } catch {
      // Ignore
    }
    slot.renderTask = null;
    slot.textLayer = null;
    slot.rendering = false;
  }

  private async renderPageSlot(slot: PageSlot): Promise<void> {
    if (!this.pdfDoc || !this.pdfjs || this.destroyed) return;
    const targetScale = this.zoom;
    const targetRotation = this.rotation;
    const gen = this.renderGeneration;

    if (
      slot.renderedScale === targetScale &&
      slot.renderedRotation === targetRotation &&
      !slot.rendering
    ) {
      return;
    }

    this.cancelSlot(slot);
    slot.rendering = true;

    try {
      const page = await this.pdfDoc.getPage(slot.pageNumber);
      if (this.destroyed || gen !== this.renderGeneration) return;

      const baseVp = page.getViewport({ scale: 1, rotation: targetRotation });
      slot.baseWidth = baseVp.width;
      slot.baseHeight = baseVp.height;
      this.applySlotDimensions(slot, targetScale);

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale: targetScale, rotation: targetRotation });
      const scaledVp = page.getViewport({ scale: targetScale * dpr, rotation: targetRotation });

      slot.canvas.width = Math.max(1, Math.floor(scaledVp.width));
      slot.canvas.height = Math.max(1, Math.floor(scaledVp.height));
      slot.canvas.style.width = `${Math.floor(viewport.width)}px`;
      slot.canvas.style.height = `${Math.floor(viewport.height)}px`;

      const ctx = slot.canvas.getContext('2d');
      if (!ctx) return;

      const renderTask = page.render({
        canvas: slot.canvas,
        canvasContext: ctx,
        viewport: scaledVp,
      });
      slot.renderTask = renderTask;
      await renderTask.promise;

      if (this.destroyed || gen !== this.renderGeneration) return;

      // Render selectable text layer
      slot.textLayerDiv.replaceChildren();
      slot.textLayerDiv.style.width = `${Math.floor(viewport.width)}px`;
      slot.textLayerDiv.style.height = `${Math.floor(viewport.height)}px`;

      const textLayer = new this.pdfjs.TextLayer({
        textContentSource: page.streamTextContent(),
        container: slot.textLayerDiv,
        viewport,
      });
      slot.textLayer = textLayer;
      await textLayer.render();

      slot.renderedScale = targetScale;
      slot.renderedRotation = targetRotation;
    } catch (error) {
      const name = error instanceof Error ? error.name : '';
      if (name !== 'RenderingCancelledException' && name !== 'AbortException' && !this.destroyed) {
        console.warn(`[document-viewer] PDF page ${slot.pageNumber} render failed:`, error);
      }
    } finally {
      if (gen === this.renderGeneration) {
        slot.rendering = false;
        slot.renderTask = null;
      }
    }
  }

  private async computeFitZoom(mode: FitMode): Promise<number> {
    if (!this.pdfDoc || !this.context) return 1;
    const page = await this.pdfDoc.getPage(Math.min(this.currentPage, this.pdfDoc.numPages));
    const vp = page.getViewport({ scale: 1, rotation: this.rotation });
    const cw = Math.max(240, this.context.container.clientWidth - 48);
    const ch = Math.max(240, this.context.container.clientHeight - 48);

    if (mode === 'actual') return 1;
    if (mode === 'page') return clampZoom(Math.min(cw / vp.width, ch / vp.height));
    // 'width' and 'auto'
    const widthZoom = cw / vp.width;
    return clampZoom(mode === 'auto' ? Math.min(widthZoom, 1.5) : widthZoom);
  }

  private async rerenderAllVisible(): Promise<void> {
    if (!this.pdfDoc) return;
    this.renderGeneration++;
    this.thumbnailCache.clear();

    const firstPage = await this.pdfDoc.getPage(1);
    const baseVp = firstPage.getViewport({ scale: 1, rotation: this.rotation });

    for (const slot of this.slots) {
      this.cancelSlot(slot);
      slot.renderedScale = 0;
      slot.renderedRotation = -1;
      slot.baseWidth = baseVp.width;
      slot.baseHeight = baseVp.height;
      this.applySlotDimensions(slot, this.zoom);
    }

    const activeSlot = this.slots[this.currentPage - 1] ?? this.slots[0];
    if (activeSlot) {
      await this.renderPageSlot(activeSlot);
    }
    const nextSlot = this.slots[this.currentPage];
    if (nextSlot) {
      void this.renderPageSlot(nextSlot);
    }
  }

  async goToPage(page: number): Promise<void> {
    if (this.pageCount === 0) return;
    const clamped = Math.min(this.pageCount, Math.max(1, Math.floor(page)));
    this.currentPage = clamped;
    const slot = this.slots[clamped - 1];
    if (slot) {
      slot.wrapper.scrollIntoView({ behavior: 'auto', block: 'start' });
      await this.renderPageSlot(slot);
    }
    this.context?.callbacks.onPageChange?.(this.currentPage, this.pageCount);
  }

  getPageCount(): number {
    return this.pageCount;
  }

  getCurrentPage(): number {
    return this.currentPage;
  }

  async setZoom(zoom: number): Promise<void> {
    this.zoom = clampZoom(zoom);
    this.fitMode = 'actual';
    this.context?.callbacks.onZoomChange?.(this.zoom, this.fitMode);
    await this.rerenderAllVisible();
  }

  getZoom(): number {
    return this.zoom;
  }

  async setFitMode(mode: FitMode): Promise<void> {
    this.fitMode = mode;
    this.zoom = await this.computeFitZoom(mode);
    this.context?.callbacks.onZoomChange?.(this.zoom, this.fitMode);
    await this.rerenderAllVisible();
  }

  async rotate(degrees: number): Promise<void> {
    this.rotation = ((degrees % 360) + 360) % 360;
    if (this.fitMode === 'width' || this.fitMode === 'page' || this.fitMode === 'auto') {
      this.zoom = await this.computeFitZoom(this.fitMode);
      this.context?.callbacks.onZoomChange?.(this.zoom, this.fitMode);
    }
    await this.rerenderAllVisible();
  }

  getRotation(): number {
    return this.rotation;
  }

  async getThumbnail(pageNumber: number, maxWidth = 140): Promise<ThumbnailItem | null> {
    if (!this.pdfDoc || this.destroyed) return null;
    if (pageNumber < 1 || pageNumber > this.pageCount) return null;

    const cached = this.thumbnailCache.get(pageNumber);
    if (cached) return cached;

    try {
      const page = await this.pdfDoc.getPage(pageNumber);
      const baseVp = page.getViewport({ scale: 1, rotation: this.rotation });
      const scale = Math.min(1, maxWidth / baseVp.width);
      const vp = page.getViewport({ scale, rotation: this.rotation });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(vp.width));
      canvas.height = Math.max(1, Math.floor(vp.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
      const item: ThumbnailItem = {
        pageNumber,
        dataUrl: canvas.toDataURL('image/png'),
        width: canvas.width,
        height: canvas.height,
      };
      this.thumbnailCache.set(pageNumber, item);
      return item;
    } catch {
      return null;
    }
  }

  async print(): Promise<void> {
    if (!this.pdfDoc) return;
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.append(iframe);

    const doc = iframe.contentDocument;
    if (!doc) {
      iframe.remove();
      return;
    }

    const pagesToRender = Math.min(this.pageCount, 50);
    doc.open();
    doc.write('<!doctype html><html><head><title>Print</title><style>body{margin:0}img{display:block;max-width:100%;page-break-after:always;margin:0 auto}</style></head><body></body></html>');
    doc.close();

    for (let i = 1; i <= pagesToRender; i++) {
      const page = await this.pdfDoc.getPage(i);
      const vp = page.getViewport({ scale: 1.5, rotation: this.rotation });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(vp.width);
      canvas.height = Math.floor(vp.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
      const img = doc.createElement('img');
      img.src = canvas.toDataURL('image/png');
      doc.body.append(img);
    }

    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => iframe.remove(), 1000);
  }

  setTheme(_theme: ViewerTheme): void {
    // PDF pages stay paper-white for legibility; container chrome adapts via CSS tokens.
  }

  setLanguage(language: ViewerLanguage): void {
    this.language = language;
  }

  cancel(): void {
    this.renderGeneration++;
    for (const slot of this.slots) {
      this.cancelSlot(slot);
    }
  }

  async destroy(): Promise<void> {
    this.destroyed = true;
    this.cancel();
    this.observer?.disconnect();
    this.observer = null;
    this.scrollListener?.();
    this.scrollListener = null;
    this.thumbnailCache.clear();
    // Release GPU canvas backing buffers explicitly
    for (const slot of this.slots) {
      slot.canvas.width = 0;
      slot.canvas.height = 0;
      slot.textLayerDiv.replaceChildren();
    }
    this.slots = [];
    this.rootEl?.remove();
    this.rootEl = null;

    if (this.loadingTask && !this.loadingTask.destroyed) {
      try {
        await this.loadingTask.destroy();
      } catch {
        // Ignore teardown errors
      }
    }
    this.loadingTask = null;

    if (this.pdfDoc) {
      try {
        await this.pdfDoc.cleanup();
      } catch {
        // Ignore
      }
    }
    this.pdfDoc = null;
    this.context = null;
  }
}
