import { getTranslations } from '../../core/i18n.js';
import type {
  DocumentRenderer,
  LoadDocumentMetadata,
  RendererCapabilities,
  RendererContext,
  ViewerLanguage,
} from '../../types/index.js';

export class MediaRenderer implements DocumentRenderer {
  readonly id = 'media';
  readonly supportedFormats = ['mp4', 'webm', 'mp3', 'wav'] as const;

  private context: RendererContext | null = null;
  private language: ViewerLanguage = 'en';
  private objectUrl: string | null = null;
  private mediaEl: HTMLMediaElement | null = null;
  private rootEl: HTMLDivElement | null = null;

  getCapabilities(): RendererCapabilities {
    return {
      pagination: false,
      zoom: false,
      rotation: false,
      fitModes: [],
      print: false,
      download: true,
      thumbnails: false,
      sheets: false,
      textSelection: false,
      rawToggle: false,
      mediaControls: true,
    };
  }

  async load(context: RendererContext): Promise<LoadDocumentMetadata> {
    this.context = context;
    this.language = context.language;

    const buffer = new ArrayBuffer(context.bytes.byteLength);
    new Uint8Array(buffer).set(context.bytes);
    const blob = new Blob([buffer], { type: context.mimeType || 'application/octet-stream' });
    this.objectUrl = URL.createObjectURL(blob);

    return {
      pageCount: 1,
      zoom: 1,
      rotation: 0,
    };
  }

  async render(): Promise<void> {
    if (!this.context || !this.objectUrl) return;
    const t = getTranslations(this.language);
    const container = this.context.container;
    container.replaceChildren();

    const root = document.createElement('div');
    root.className = 'udv-media-stage';

    const isVideo = this.context.format === 'mp4' || this.context.format === 'webm';
    const media = document.createElement(isVideo ? 'video' : 'audio');
    media.className = isVideo ? 'udv-video-el' : 'udv-audio-el';
    media.controls = true;
    media.preload = 'metadata';
    media.setAttribute('aria-label', this.context.filename || 'Media file');

    if (isVideo) {
      (media as HTMLVideoElement).playsInline = true;
    }

    const fallback = document.createElement('p');
    fallback.className = 'udv-media-fallback';
    fallback.hidden = true;
    fallback.setAttribute('role', 'alert');
    fallback.textContent = t.mediaUnsupported;

    media.addEventListener('error', () => {
      fallback.hidden = false;
    });

    if (!isVideo) {
      const card = document.createElement('div');
      card.className = 'udv-audio-card';
      const title = document.createElement('div');
      title.className = 'udv-audio-title';
      title.textContent = this.context.filename || 'Audio';
      card.append(title, media, fallback);
      root.append(card);
    } else {
      root.append(media, fallback);
    }

    media.src = this.objectUrl;
    this.mediaEl = media;
    this.rootEl = root;
    container.append(root);
  }

  setLanguage(language: ViewerLanguage): void {
    this.language = language;
  }

  destroy(): void {
    if (this.mediaEl) {
      try {
        this.mediaEl.pause();
        this.mediaEl.removeAttribute('src');
        this.mediaEl.load();
      } catch {
        // Ignore teardown issues in headless DOMs
      }
      this.mediaEl = null;
    }
    this.rootEl?.remove();
    this.rootEl = null;
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
    this.context = null;
  }
}
