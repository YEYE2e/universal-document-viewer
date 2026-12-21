import { getTranslations } from '../../core/i18n.js';
import { safeSetHTML } from '../../security/sanitizer.js';
import type {
  DocumentRenderer,
  LoadDocumentMetadata,
  RendererCapabilities,
  RendererContext,
  ViewerLanguage,
} from '../../types/index.js';

const MAX_DISPLAY_CHARS = 500_000;
const MAX_LINE_NUMBERS = 5_000;
const MIN_ZOOM = 0.6;
const MAX_ZOOM = 2.5;

function prettyPrintXml(xml: string): string {
  const tokens = xml.replace(/>\s*</g, '><').split(/(?=<)|(?<=>)/g);
  let indent = 0;
  const lines: string[] = [];

  for (const token of tokens) {
    const trimmed = token.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('</')) {
      indent = Math.max(0, indent - 1);
      lines.push(`${'  '.repeat(indent)}${trimmed}`);
    } else if (trimmed.startsWith('<?') || trimmed.startsWith('<!') || trimmed.endsWith('/>')) {
      lines.push(`${'  '.repeat(indent)}${trimmed}`);
    } else if (trimmed.startsWith('<')) {
      lines.push(`${'  '.repeat(indent)}${trimmed}`);
      indent++;
    } else {
      lines.push(`${'  '.repeat(indent)}${trimmed}`);
    }
  }
  return lines.join('\n');
}

export class TextRenderer implements DocumentRenderer {
  readonly id = 'text';
  readonly supportedFormats = ['txt', 'json', 'xml', 'log', 'markdown'] as const;

  private context: RendererContext | null = null;
  private language: ViewerLanguage = 'en';
  private rawText = '';
  private truncated = false;
  private rawMode = false;
  private zoom = 1;
  private rootEl: HTMLDivElement | null = null;
  private contentEl: HTMLElement | null = null;
  private destroyed = false;

  getCapabilities(): RendererCapabilities {
    const isRich =
      this.context?.format === 'markdown' ||
      this.context?.format === 'json' ||
      this.context?.format === 'xml';
    return {
      pagination: false,
      zoom: true,
      rotation: false,
      fitModes: ['actual'],
      print: true,
      download: true,
      thumbnails: false,
      sheets: false,
      textSelection: true,
      rawToggle: isRich,
      mediaControls: false,
    };
  }

  async load(context: RendererContext): Promise<LoadDocumentMetadata> {
    this.context = context;
    this.language = context.language;
    this.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, context.initialZoom || 1));
    this.rawMode = false;
    this.destroyed = false;

    const decoder = new TextDecoder('utf-8', { fatal: false });
    const fullText = decoder.decode(context.bytes);
    if (fullText.length > MAX_DISPLAY_CHARS) {
      this.rawText = fullText.slice(0, MAX_DISPLAY_CHARS);
      this.truncated = true;
    } else {
      this.rawText = fullText;
      this.truncated = false;
    }

    return {
      pageCount: 1,
      zoom: this.zoom,
      rotation: 0,
      rawMode: this.rawMode,
    };
  }

  async render(): Promise<void> {
    if (!this.context || this.destroyed) return;
    const container = this.context.container;
    container.replaceChildren();

    const root = document.createElement('div');
    root.className = 'udv-text-root';
    this.rootEl = root;

    if (this.truncated) {
      const banner = document.createElement('div');
      banner.className = 'udv-notice-banner';
      banner.setAttribute('role', 'status');
      banner.textContent = getTranslations(this.language).truncatedPreview;
      root.append(banner);
    }

    const format = this.context.format;
    if (format === 'markdown' && !this.rawMode) {
      await this.renderMarkdown(root);
    } else if (format === 'log') {
      this.renderLog(root);
    } else if (format === 'json' && !this.rawMode) {
      this.renderFormattedJson(root);
    } else if (format === 'xml' && !this.rawMode) {
      this.renderPre(root, prettyPrintXml(this.rawText), 'udv-code-xml');
    } else {
      this.renderPre(root, this.rawText, 'udv-code-plain');
    }

    this.applyZoom();
    container.append(root);
  }

  private async renderMarkdown(root: HTMLElement): Promise<void> {
    const { marked } = await import('marked');
    if (this.destroyed) return;

    const article = document.createElement('article');
    article.className = 'udv-markdown-body';
    const html = await marked.parse(this.rawText, { async: false, gfm: true, breaks: true });

    await safeSetHTML(article, String(html), {
      allowExternalResources: this.context?.securityPolicy.allowExternalResources ?? false,
    });
    this.contentEl = article;
    root.append(article);
  }

  private renderFormattedJson(root: HTMLElement): void {
    let text = this.rawText;
    try {
      text = JSON.stringify(JSON.parse(this.rawText), null, 2);
    } catch {
      // Fall back to raw text when JSON is malformed
    }
    this.renderPre(root, text, 'udv-code-json');
  }

  private renderLog(root: HTMLElement): void {
    const wrapper = document.createElement('div');
    wrapper.className = 'udv-log-view';

    const lines = this.rawText.split(/\r?\n/);
    const visibleLines = lines.slice(0, MAX_LINE_NUMBERS);
    const fragment = document.createDocumentFragment();

    for (let i = 0; i < visibleLines.length; i++) {
      const row = document.createElement('div');
      row.className = 'udv-log-line';

      const lineNo = document.createElement('span');
      lineNo.className = 'udv-log-num';
      lineNo.setAttribute('aria-hidden', 'true');
      lineNo.textContent = String(i + 1);

      const content = document.createElement('span');
      content.className = 'udv-log-text';
      content.textContent = visibleLines[i] ?? '';

      row.append(lineNo, content);
      fragment.append(row);
    }

    wrapper.append(fragment);
    if (lines.length > MAX_LINE_NUMBERS) {
      const more = document.createElement('div');
      more.className = 'udv-notice-banner';
      more.textContent = getTranslations(this.language).truncatedPreview;
      wrapper.append(more);
    }

    this.contentEl = wrapper;
    root.append(wrapper);
  }

  private renderPre(root: HTMLElement, text: string, className: string): void {
    const pre = document.createElement('pre');
    pre.className = `udv-text-pre ${className}`;
    const code = document.createElement('code');
    code.textContent = text;
    pre.append(code);
    this.contentEl = pre;
    root.append(pre);
  }

  private applyZoom(): void {
    if (!this.contentEl) return;
    this.contentEl.style.fontSize = `${Math.round(14 * this.zoom * 10) / 10}px`;
  }

  async setRawMode(raw: boolean): Promise<void> {
    if (this.rawMode === raw) return;
    this.rawMode = raw;
    await this.render();
  }

  setZoom(zoom: number): void {
    this.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(zoom * 100) / 100));
    this.applyZoom();
    this.context?.callbacks.onZoomChange?.(this.zoom, 'actual');
  }

  getZoom(): number {
    return this.zoom;
  }

  async print(): Promise<void> {
    if (!this.contentEl) return;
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
      '<!doctype html><html><head><title>Print Text</title><style>body{font:13px/1.5 system-ui,sans-serif;padding:24px}pre{white-space:pre-wrap;word-break:break-word;font-family:monospace}</style></head><body></body></html>',
    );
    doc.close();
    const clone = this.contentEl.cloneNode(true);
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
    this.rawText = '';
    this.contentEl = null;
    this.rootEl?.remove();
    this.rootEl = null;
    this.context = null;
  }
}
