import { DocumentViewerError } from '../../core/errors.js';
import { sanitizeSvgToBlobUrl } from '../../security/sanitizer.js';
import type {
  DocumentRenderer,
  FitMode,
  LoadDocumentMetadata,
  RendererCapabilities,
  RendererContext,
} from '../../types/index.js';

const MIN_ZOOM = 0.1;
const MAX_ZOOM = 5.0;

function clampZoom(z: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(z * 100) / 100));
}

export class ImageRenderer implements DocumentRenderer {
  readonly id = 'image';
  readonly supportedFormats = ['png', 'jpeg', 'webp', 'gif', 'bmp', 'svg'] as const;

  private context: RendererContext | null = null;
  private objectUrl: string | null = null;
  private imgEl: HTMLImageElement | null = null;
  private frameEl: HTMLDivElement | null = null;
  private stageEl: HTMLDivElement | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private naturalWidth = 0;
  private naturalHeight = 0;
  private zoom = 1;
  private rotation = 0;
  private fitMode: FitMode = 'auto';
  private destroyed = false;

  getCapabilities(): RendererCapabilities {
    return {
      pagination: false,
      zoom: true,
      rotation: true,
      fitModes: ['auto', 'width', 'page', 'actual'],
      print: true,
      download: true,
      thumbnails: false,
      sheets: false,
      textSelection: false,
      rawToggle: false,
      mediaControls: false,
    };
  }

  async load(context: RendererContext): Promise<LoadDocumentMetadata> {
    this.context = context;
    this.fitMode = context.fitMode;
    this.zoom = clampZoom(context.initialZoom || 1);
    this.rotation = 0;
    this.destroyed = false;

    if (context.format === 'svg') {
      // Double isolation: sanitize SVG via DOMPurify and render exclusively inside <img>
      const svgText = new TextDecoder('utf-8', { fatal: false }).decode(context.bytes);
      this.objectUrl = await sanitizeSvgToBlobUrl(svgText);
    } else {
      const buffer = new ArrayBuffer(context.bytes.byteLength);
      new Uint8Array(buffer).set(context.bytes);
      const blob = new Blob([buffer], { type: context.mimeType || 'image/png' });
      this.objectUrl = URL.createObjectURL(blob);
    }

    return {
      pageCount: 1,
      zoom: this.zoom,
      rotation: this.rotation,
    };
  }

  async render(): Promise<void> {
    if (!this.context || !this.objectUrl || this.destroyed) return;
    const container = this.context.container;
    container.replaceChildren();

    const stage = document.createElement('div');
    stage.className = 'udv-image-stage';

    const frame = document.createElement('div');
    frame.className = 'udv-image-frame';

    const img = document.createElement('img');
    img.className = 'udv-image-el';
    img.alt = this.context.filename || 'Document image';
    img.decoding = 'async';
    img.draggable = false;

    this.stageEl = stage;
    this.frameEl = frame;
    this.imgEl = img;
    frame.append(img);
    stage.append(frame);
    container.append(stage);

    await new Promise<void>((resolve, reject) => {
      const onLoad = async (): Promise<void> => {
        img.removeEventListener('error', onError);
        try {
          if (typeof img.decode === 'function') {
            await img.decode();
          }
        } catch {
          // Some browsers throw on SVG decode; image is already loaded
        }
        if (this.destroyed) {
          resolve();
          return;
        }
        this.naturalWidth = img.naturalWidth || 400;
        this.naturalHeight = img.naturalHeight || 300;
        if (this.fitMode !== 'actual') {
          this.zoom = this.computeFitZoom(this.fitMode);
        }
        this.applyTransform();
        this.setupResizeObserver();
        this.context?.callbacks.onZoomChange?.(this.zoom, this.fitMode);
        resolve();
      };

      const onError = (): void => {
        img.removeEventListener('load', onLoad);
        reject(
          new DocumentViewerError('CORRUPT_FILE', 'The image file could not be decoded.', {
            format: this.context?.format ?? 'unknown',
          }),
        );
      };

      img.addEventListener('load', onLoad, { once: true });
      img.addEventListener('error', onError, { once: true });
      img.src = this.objectUrl ?? '';
    });
  }

  private computeFitZoom(mode: FitMode): number {
    if (!this.context || this.naturalWidth <= 0 || this.naturalHeight <= 0) return 1;
    const rotated = this.rotation % 180 !== 0;
    const w = rotated ? this.naturalHeight : this.naturalWidth;
    const h = rotated ? this.naturalWidth : this.naturalHeight;
    const cw = Math.max(120, this.context.container.clientWidth - 48);
    const ch = Math.max(120, this.context.container.clientHeight - 48);

    if (mode === 'actual') return 1;
    if (mode === 'width') return clampZoom(cw / w);
    if (mode === 'page') return clampZoom(Math.min(cw / w, ch / h));
    // auto: fit inside viewport without upscaling small raster images
    return clampZoom(Math.min(1, cw / w, ch / h));
  }

  private applyTransform(): void {
    if (!this.imgEl || !this.frameEl) return;
    const displayW = Math.max(1, Math.round(this.naturalWidth * this.zoom));
    const displayH = Math.max(1, Math.round(this.naturalHeight * this.zoom));
    const rotated = this.rotation % 180 !== 0;

    // Frame reserves exact rotated bounding dimensions so centering & scrolling never clip
    const frameW = rotated ? displayH : displayW;
    const frameH = rotated ? displayW : displayH;
    this.frameEl.style.width = `${frameW}px`;
    this.frameEl.style.height = `${frameH}px`;

    this.imgEl.style.width = `${displayW}px`;
    this.imgEl.style.height = `${displayH}px`;
    this.imgEl.style.transform = this.rotation
      ? `translate(-50%, -50%) rotate(${this.rotation}deg)`
      : 'translate(-50%, -50%)';
  }

  private setupResizeObserver(): void {
    this.resizeObserver?.disconnect();
    if (!this.context || typeof ResizeObserver === 'undefined') return;
    let lastW = this.context.container.clientWidth;
    let lastH = this.context.container.clientHeight;

    this.resizeObserver = new ResizeObserver(() => {
      if (!this.context || this.destroyed) return;
      const cw = this.context.container.clientWidth;
      const ch = this.context.container.clientHeight;
      if (cw <= 0 || ch <= 0 || (cw === lastW && ch === lastH)) return;
      lastW = cw;
      lastH = ch;
      if (this.fitMode !== 'actual') {
        this.zoom = this.computeFitZoom(this.fitMode);
        this.applyTransform();
        this.context.callbacks.onZoomChange?.(this.zoom, this.fitMode);
      }
    });
    this.resizeObserver.observe(this.context.container);
  }

  setZoom(zoom: number): void {
    this.zoom = clampZoom(zoom);
    this.fitMode = 'actual';
    this.applyTransform();
    this.context?.callbacks.onZoomChange?.(this.zoom, this.fitMode);
  }

  getZoom(): number {
    return this.zoom;
  }

  setFitMode(mode: FitMode): void {
    this.fitMode = mode;
    this.zoom = this.computeFitZoom(mode);
    this.applyTransform();
    this.context?.callbacks.onZoomChange?.(this.zoom, this.fitMode);
  }

  rotate(degrees: number): void {
    this.rotation = ((degrees % 360) + 360) % 360;
    if (this.fitMode !== 'actual') {
      this.zoom = this.computeFitZoom(this.fitMode);
      this.context?.callbacks.onZoomChange?.(this.zoom, this.fitMode);
    }
    this.applyTransform();
  }

  getRotation(): number {
    return this.rotation;
  }

  async print(): Promise<void> {
    if (!this.objectUrl) return;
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
      '<!doctype html><html><head><title>Print Image</title><style>body{margin:0;display:flex;justify-content:center;align-items:center;min-height:100vh}img{max-width:100%;max-height:100vh;image-orientation:from-image}</style></head><body></body></html>',
    );
    doc.close();
    const img = doc.createElement('img');
    img.src = this.objectUrl;
    doc.body.append(img);
    img.onload = () => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => iframe.remove(), 1000);
    };
  }

  destroy(): void {
    this.destroyed = true;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    if (this.imgEl) {
      this.imgEl.removeAttribute('src');
    }
    this.imgEl = null;
    this.frameEl = null;
    this.stageEl?.remove();
    this.stageEl = null;
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
    this.context = null;
  }
}
