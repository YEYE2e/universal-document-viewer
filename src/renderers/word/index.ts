import { DocumentViewerError } from '../../core/errors.js';
import { getTranslations } from '../../core/i18n.js';
import { sanitizeRenderedDom } from '../../security/sanitizer.js';
import { inspectZipArchive } from '../../security/zip-guard.js';
import type {
  DocumentRenderer,
  FitMode,
  LoadDocumentMetadata,
  RendererCapabilities,
  RendererContext,
  ViewerLanguage,
} from '../../types/index.js';

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 3.0;

function clampZoom(z: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(z * 100) / 100));
}

export class WordRenderer implements DocumentRenderer {
  readonly id = 'word';
  readonly supportedFormats = ['docx'] as const;

  private context: RendererContext | null = null;
  private language: ViewerLanguage = 'en';
  private zoom = 1;
  private fitMode: FitMode = 'auto';
  private pageCount = 1;
  private currentPage = 1;
  private rootEl: HTMLDivElement | null = null;
  private scaleWrapper: HTMLDivElement | null = null;
  private sections: HTMLElement[] = [];
  private scrollCleanup: (() => void) | null = null;
  private destroyed = false;

  getCapabilities(): RendererCapabilities {
    return {
      pagination: true,
      zoom: true,
      rotation: false,
      fitModes: ['auto', 'width', 'actual'],
      print: true,
      download: true,
      thumbnails: false,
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
    this.destroyed = false;

    // Validate ZIP structure and guard against zip bombs before parsing
    inspectZipArchive(context.bytes, context.securityPolicy);

    const t = getTranslations(this.language);
    return {
      pageCount: 1,
      zoom: this.zoom,
      rotation: 0,
      fidelityNote: t.fidelityNoteWord,
    };
  }

  async render(): Promise<void> {
    if (!this.context || this.destroyed) return;
    const context = this.context;

    const docxPreview = await import('docx-preview');
    if (this.destroyed || context.abortSignal.aborted) {
      throw new DocumentViewerError('ABORTED', 'DOCX rendering was cancelled.', {
        recoverable: true,
      });
    }

    context.container.replaceChildren();

    const root = document.createElement('div');
    root.className = 'udv-word-root';

    const styleContainer = document.createElement('div');
    styleContainer.className = 'udv-word-styles';

    const scaleWrapper = document.createElement('div');
    scaleWrapper.className = 'udv-word-scale';

    const bodyContainer = document.createElement('div');
    bodyContainer.className = 'udv-word-body';

    scaleWrapper.append(bodyContainer);
    root.append(styleContainer, scaleWrapper);
    context.container.append(root);

    this.rootEl = root;
    this.scaleWrapper = scaleWrapper;

    try {
      const arrayBuffer = new ArrayBuffer(context.bytes.byteLength);
      new Uint8Array(arrayBuffer).set(context.bytes);

      await docxPreview.renderAsync(arrayBuffer, bodyContainer, styleContainer, {
        className: 'udv-docx',
        inWrapper: true,
        hideWrapperOnPrint: false,
        ignoreWidth: false,
        ignoreHeight: false,
        ignoreFonts: false,
        breakPages: true,
        renderHeaders: true,
        renderFooters: true,
        renderFootnotes: true,
        renderEndnotes: true,
        useBase64URL: true,
        debug: false,
      });
    } catch (error) {
      throw new DocumentViewerError(
        'CORRUPT_FILE',
        error instanceof Error ? error.message : 'Failed to parse DOCX document.',
        { format: 'docx', cause: error },
      );
    }

    if (this.destroyed) return;

    // Defense-in-depth post-sanitization of parser-generated HTML and styles
    sanitizeRenderedDom(root, context.securityPolicy.allowExternalResources);

    // Override docx-preview's gray wrapper background and ensure crisp table cell spacing
    const overrideStyle = document.createElement('style');
    overrideStyle.textContent = `
      .udv-docx-wrapper,
      .docx-wrapper {
        background: transparent !important;
        padding: 0 !important;
        display: flex;
        flex-direction: column;
        align-items: center;
      }
      section.udv-docx {
        background: #ffffff !important;
        color: #0f172a !important;
        box-shadow: var(--_udv-shadow) !important;
        border: 1px solid var(--_udv-border) !important;
        margin: 0 auto 16px !important;
        max-width: 100%;
      }
      section.udv-docx table td,
      section.udv-docx table th {
        padding: 4px 8px;
      }
    `;
    styleContainer.append(overrideStyle);

    this.sections = Array.from(bodyContainer.querySelectorAll<HTMLElement>('section.udv-docx'));
    this.pageCount = Math.max(1, this.sections.length);
    this.currentPage = Math.min(Math.max(1, context.initialPage || 1), this.pageCount);

    if (this.fitMode === 'width' || this.fitMode === 'auto') {
      this.zoom = this.computeFitZoom();
    }
    this.applyZoom();
    this.setupScrollTracking();

    context.callbacks.onPageChange?.(this.currentPage, this.pageCount);
    context.callbacks.onZoomChange?.(this.zoom, this.fitMode);
    if (this.currentPage > 1) {
      this.goToPage(this.currentPage);
    }
  }

  private computeFitZoom(): number {
    if (!this.context || !this.scaleWrapper) return 1;
    const section = this.sections[0];
    const naturalWidth = section ? Math.max(section.offsetWidth, 640) : 794;
    const available = Math.max(240, this.context.container.clientWidth - 64);
    const maxFit = this.fitMode === 'width' ? 1.25 : 1.15;
    return clampZoom(Math.min(available / naturalWidth, maxFit));
  }

  private applyZoom(): void {
    if (!this.scaleWrapper) return;
    this.scaleWrapper.style.transformOrigin = 'top center';
    this.scaleWrapper.style.transform = this.zoom === 1 ? '' : `scale(${this.zoom})`;
    this.scaleWrapper.style.width = this.zoom > 1 ? `${Math.round(this.zoom * 100)}%` : '';
  }

  private setupScrollTracking(): void {
    if (!this.context || this.sections.length <= 1) return;
    const container = this.context.container;
    let ticking = false;

    const onScroll = (): void => {
      if (ticking || this.destroyed) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const rect = container.getBoundingClientRect();
        const mid = rect.top + rect.height / 2;
        let closest = 1;
        let bestDist = Number.POSITIVE_INFINITY;
        for (let i = 0; i < this.sections.length; i++) {
          const s = this.sections[i];
          if (!s) continue;
          const sRect = s.getBoundingClientRect();
          const dist = Math.abs(sRect.top + sRect.height / 2 - mid);
          if (dist < bestDist) {
            bestDist = dist;
            closest = i + 1;
          }
        }
        if (closest !== this.currentPage) {
          this.currentPage = closest;
          this.context?.callbacks.onPageChange?.(this.currentPage, this.pageCount);
        }
      });
    };

    container.addEventListener('scroll', onScroll, { passive: true });
    this.scrollCleanup = () => container.removeEventListener('scroll', onScroll);
  }

  goToPage(page: number): void {
    const clamped = Math.min(this.pageCount, Math.max(1, Math.floor(page)));
    this.currentPage = clamped;
    const target = this.sections[clamped - 1];
    target?.scrollIntoView({ behavior: 'auto', block: 'start' });
    this.context?.callbacks.onPageChange?.(this.currentPage, this.pageCount);
  }

  getPageCount(): number {
    return this.pageCount;
  }

  getCurrentPage(): number {
    return this.currentPage;
  }

  setZoom(zoom: number): void {
    this.zoom = clampZoom(zoom);
    this.fitMode = 'actual';
    this.applyZoom();
    this.context?.callbacks.onZoomChange?.(this.zoom, this.fitMode);
  }

  getZoom(): number {
    return this.zoom;
  }

  setFitMode(mode: FitMode): void {
    this.fitMode = mode;
    this.zoom = mode === 'actual' ? 1 : this.computeFitZoom();
    this.applyZoom();
    this.context?.callbacks.onZoomChange?.(this.zoom, this.fitMode);
  }

  async print(): Promise<void> {
    if (!this.rootEl) return;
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
    doc.write('<!doctype html><html><head><title>Print Document</title></head><body></body></html>');
    doc.close();
    const clone = this.rootEl.cloneNode(true) as HTMLElement;
    sanitizeRenderedDom(clone, false);
    doc.body.append(doc.importNode(clone, true));
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => iframe.remove(), 1000);
  }

  setLanguage(language: ViewerLanguage): void {
    this.language = language;
  }

  destroy(): void {
    this.destroyed = true;
    this.scrollCleanup?.();
    this.scrollCleanup = null;
    this.sections = [];
    this.scaleWrapper = null;
    this.rootEl?.remove();
    this.rootEl = null;
    this.context = null;
  }
}
