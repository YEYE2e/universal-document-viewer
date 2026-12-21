import { DocumentViewerError } from '../../core/errors.js';
import { getTranslations } from '../../core/i18n.js';
import { sanitizeSvgToBlobUrl } from '../../security/sanitizer.js';
import { inspectZipArchive } from '../../security/zip-guard.js';
import type {
  DocumentRenderer,
  FitMode,
  LoadDocumentMetadata,
  RendererCapabilities,
  RendererContext,
  ThumbnailItem,
  ViewerLanguage,
} from '../../types/index.js';
import {
  parsePptxArchive,
  type PptxElement,
  type PptxFill,
  type PptxImageElement,
  type PptxPresentation,
  type PptxShapeElement,
  type PptxTableElement,
  type PptxTextBody,
} from './parser.js';
import {
  buildPresetGeometryPath,
  cssDashArray,
  isLineGeometry,
  presetClipPathCss,
} from './shapes.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 3.0;

function clampZoom(z: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(z * 100) / 100));
}

function escapeXml(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function svgNode<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function applyBaseTransform(el: HTMLElement, item: PptxElement): void {
  el.style.left = `${item.leftPx}px`;
  el.style.top = `${item.topPx}px`;
  el.style.width = `${item.widthPx}px`;
  el.style.height = `${item.heightPx}px`;
  if (item.opacity < 0.999) {
    el.style.opacity = String(item.opacity);
  }
  const transforms: string[] = [];
  if (item.rotationDeg) transforms.push(`rotate(${item.rotationDeg}deg)`);
  if (item.flipH) transforms.push('scaleX(-1)');
  if (item.flipV) transforms.push('scaleY(-1)');
  if (transforms.length > 0) {
    el.style.transform = transforms.join(' ');
  }
}

function renderTextBodyDom(tb: PptxTextBody): HTMLDivElement {
  const box = document.createElement('div');
  box.className = 'udv-pptx-text-box';
  box.style.padding = `${tb.marginTopPx}px ${tb.marginRightPx}px ${tb.marginBottomPx}px ${tb.marginLeftPx}px`;
  box.style.justifyContent =
    tb.verticalAlign === 'middle'
      ? 'center'
      : tb.verticalAlign === 'bottom'
        ? 'flex-end'
        : 'flex-start';

  for (const p of tb.paragraphs) {
    const pEl = document.createElement('p');
    pEl.className = 'udv-pptx-paragraph';
    pEl.style.textAlign = p.align;
    if (p.spaceBeforePt) pEl.style.marginTop = `${p.spaceBeforePt}pt`;
    if (p.spaceAfterPt) pEl.style.marginBottom = `${p.spaceAfterPt}pt`;
    if (p.lineHeight) pEl.style.lineHeight = String(p.lineHeight);

    if (p.bullet) {
      const bSpan = document.createElement('span');
      bSpan.textContent = `${p.bullet} `;
      bSpan.style.fontWeight = '600';
      if (p.runs[0]) {
        bSpan.style.color = p.runs[0].color;
        bSpan.style.fontSize = `${p.runs[0].fontSizePt}pt`;
      }
      pEl.append(bSpan);
    }

    for (const run of p.runs) {
      const span = document.createElement('span');
      span.textContent = run.text;
      span.style.fontSize = `${run.fontSizePt}pt`;
      span.style.fontFamily = `'${run.fontFamily}', Calibri, Arial, sans-serif`;
      span.style.color = run.color;
      if (run.bold) span.style.fontWeight = '700';
      if (run.italic) span.style.fontStyle = 'italic';
      const deco: string[] = [];
      if (run.underline) deco.push('underline');
      if (run.strike) deco.push('line-through');
      if (deco.length > 0) span.style.textDecoration = deco.join(' ');
      pEl.append(span);
    }

    box.append(pEl);
  }

  return box;
}

export class PptxRenderer implements DocumentRenderer {
  readonly id = 'pptx';
  readonly supportedFormats = ['pptx'] as const;

  private context: RendererContext | null = null;
  private language: ViewerLanguage = 'en';
  private presentation: PptxPresentation | null = null;
  private zoom = 1;
  private fitMode: FitMode = 'auto';
  private currentPage = 1;
  private pageCount = 1;
  private rootEl: HTMLDivElement | null = null;
  private sizers: HTMLDivElement[] = [];
  private slideEls: HTMLDivElement[] = [];
  private mountedSlides = new Set<number>();
  private blobUrls: string[] = [];
  private intersectionObserver: IntersectionObserver | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private scrollCleanup: (() => void) | null = null;
  private uidCounter = 0;
  private destroyed = false;

  getCapabilities(): RendererCapabilities {
    return {
      pagination: true,
      zoom: true,
      rotation: false,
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
    this.destroyed = false;

    inspectZipArchive(context.bytes, context.securityPolicy);

    try {
      this.presentation = await parsePptxArchive(context.bytes);
    } catch (error) {
      throw new DocumentViewerError(
        'CORRUPT_FILE',
        error instanceof Error ? error.message : 'Unable to parse PPTX presentation.',
        { format: 'pptx', cause: error },
      );
    }

    if (this.destroyed || context.abortSignal.aborted) {
      throw new DocumentViewerError('ABORTED', 'PPTX loading was cancelled.', {
        recoverable: true,
      });
    }

    if (this.presentation.slides.length === 0) {
      throw new DocumentViewerError('CORRUPT_FILE', 'Presentation contains no slides.', {
        format: 'pptx',
      });
    }

    this.pageCount = this.presentation.slides.length;
    this.currentPage = Math.min(Math.max(1, context.initialPage || 1), this.pageCount);

    const t = getTranslations(this.language);
    return {
      pageCount: this.pageCount,
      zoom: this.zoom,
      rotation: 0,
      fidelityNote: t.fidelityNotePptx,
    };
  }

  async render(): Promise<void> {
    if (!this.context || !this.presentation || this.destroyed) return;
    const container = this.context.container;
    container.replaceChildren();

    this.revokeBlobUrls();
    this.sizers = [];
    this.slideEls = [];
    this.mountedSlides.clear();

    const root = document.createElement('div');
    root.className = 'udv-pptx-root';
    this.rootEl = root;

    const { widthPx, heightPx, slides } = this.presentation;

    for (let i = 0; i < slides.length; i++) {
      const sizer = document.createElement('div');
      sizer.className = 'udv-pptx-slide-sizer';
      sizer.dataset['slideNumber'] = String(i + 1);

      const slideEl = document.createElement('div');
      slideEl.className = 'udv-pptx-slide';
      slideEl.style.width = `${widthPx}px`;
      slideEl.style.height = `${heightPx}px`;
      slideEl.setAttribute('role', 'region');
      slideEl.setAttribute('aria-label', `Slide ${i + 1} of ${slides.length}`);

      const ph = document.createElement('div');
      ph.className = 'udv-pptx-slide-placeholder';
      ph.textContent = `Slide ${i + 1}`;
      slideEl.append(ph);

      sizer.append(slideEl);
      root.append(sizer);
      this.sizers.push(sizer);
      this.slideEls.push(slideEl);
    }

    container.append(root);

    if (this.fitMode !== 'actual') {
      this.zoom = this.computeFitZoom(this.fitMode);
    }
    this.applyZoom();

    // Eagerly mount the initial visible slides immediately for instant paint & visual tests
    const initialIdx = Math.max(0, this.currentPage - 1);
    const eagerSet = new Set([0, initialIdx, Math.min(slides.length - 1, initialIdx + 1)]);
    for (const idx of eagerSet) {
      await this.mountSlide(idx);
    }

    this.setupLazyObserver();
    this.setupScrollTracking();
    this.setupResizeObserver();

    this.context.callbacks.onPageChange?.(this.currentPage, this.pageCount);
    this.context.callbacks.onZoomChange?.(this.zoom, this.fitMode);

    if (this.currentPage > 1) {
      this.goToPage(this.currentPage);
    }
  }

  private async toMediaUrl(bytes: Uint8Array, mimeType: string): Promise<string> {
    let url: string;
    if (mimeType === 'image/svg+xml') {
      const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      url = await sanitizeSvgToBlobUrl(text);
    } else {
      const buf = new ArrayBuffer(bytes.byteLength);
      new Uint8Array(buf).set(bytes);
      url = URL.createObjectURL(new Blob([buf], { type: mimeType }));
    }
    this.blobUrls.push(url);
    return url;
  }

  private async applyBackground(el: HTMLElement, bg: PptxFill): Promise<void> {
    if (bg.kind === 'solid' && bg.color) {
      el.style.backgroundColor = bg.color;
    } else if (bg.kind === 'gradient' && bg.gradientCss) {
      el.style.backgroundImage = bg.gradientCss;
    } else if (bg.kind === 'image' && bg.imageBytes) {
      const url = await this.toMediaUrl(bg.imageBytes, bg.imageMimeType ?? 'image/png');
      el.style.backgroundImage = `url("${url}")`;
      el.style.backgroundSize = 'cover';
      el.style.backgroundPosition = 'center';
      el.style.backgroundRepeat = 'no-repeat';
    } else {
      el.style.backgroundColor = '#ffffff';
    }
  }

  private async mountSlide(index: number): Promise<void> {
    if (this.destroyed || this.mountedSlides.has(index) || !this.presentation) return;
    const slide = this.presentation.slides[index];
    const slideEl = this.slideEls[index];
    if (!slide || !slideEl) return;

    this.mountedSlides.add(index);
    const frag = document.createDocumentFragment();
    await this.applyBackground(slideEl, slide.background);

    for (const item of slide.elements) {
      const node = await this.renderElement(item);
      if (node) frag.append(node);
    }

    if (!this.destroyed) {
      slideEl.replaceChildren(frag);
    }
  }

  private async renderElement(item: PptxElement): Promise<HTMLElement | null> {
    switch (item.kind) {
      case 'shape':
        return this.renderShape(item);
      case 'image':
        return this.renderImage(item);
      case 'table':
        return this.renderTable(item);
      case 'group': {
        const grp = document.createElement('div');
        grp.className = 'udv-pptx-el udv-pptx-group';
        applyBaseTransform(grp, item);
        const sx = item.widthPx / Math.max(1, item.childWidthPx);
        const sy = item.heightPx / Math.max(1, item.childHeightPx);
        const inner = document.createElement('div');
        inner.style.position = 'relative';
        inner.style.width = `${item.childWidthPx}px`;
        inner.style.height = `${item.childHeightPx}px`;
        inner.style.transformOrigin = 'top left';
        if (Math.abs(sx - 1) > 0.001 || Math.abs(sy - 1) > 0.001) {
          inner.style.transform = `scale(${sx}, ${sy})`;
        }
        for (const ch of item.children) {
          const chNode = await this.renderElement(ch);
          if (chNode) inner.append(chNode);
        }
        grp.append(inner);
        return grp;
      }
    }
  }

  private async renderShape(item: PptxShapeElement): Promise<HTMLDivElement> {
    const wrap = document.createElement('div');
    wrap.className = 'udv-pptx-el udv-pptx-shape';
    applyBaseTransform(wrap, item);

    const w = Math.max(1, item.widthPx);
    const h = Math.max(1, item.heightPx);
    const hasVisual =
      item.fill.kind !== 'none' || Boolean(item.stroke) || isLineGeometry(item.preset);

    if (hasVisual) {
      const svg = svgNode('svg', {
        class: 'udv-pptx-svg-layer',
        viewBox: `0 0 ${item.customPath ? item.customPath.w : w} ${item.customPath ? item.customPath.h : h}`,
        preserveAspectRatio: 'none',
      });

      const defs = svgNode('defs', {});
      let hasDefs = false;
      let fillAttr = 'none';

      if (item.fill.kind === 'solid' && item.fill.color) {
        fillAttr = item.fill.color;
      } else if (item.fill.kind === 'gradient' && item.fill.gradientStops?.length) {
        const gradId = `udv-pptx-grad-${++this.uidCounter}`;
        const rad = (((item.fill.gradientAngleDeg ?? 90) - 90) * Math.PI) / 180;
        const x1 = 50 - Math.cos(rad) * 50;
        const y1 = 50 - Math.sin(rad) * 50;
        const x2 = 50 + Math.cos(rad) * 50;
        const y2 = 50 + Math.sin(rad) * 50;
        const lg = svgNode('linearGradient', {
          id: gradId,
          x1: `${x1.toFixed(1)}%`,
          y1: `${y1.toFixed(1)}%`,
          x2: `${x2.toFixed(1)}%`,
          y2: `${y2.toFixed(1)}%`,
        });
        for (const stop of item.fill.gradientStops) {
          lg.append(
            svgNode('stop', {
              offset: `${stop.offsetPct}%`,
              'stop-color': stop.color,
            }),
          );
        }
        defs.append(lg);
        hasDefs = true;
        fillAttr = `url(#${gradId})`;
      } else if (item.fill.kind === 'image' && item.fill.imageBytes) {
        const patId = `udv-pptx-pat-${++this.uidCounter}`;
        const url = await this.toMediaUrl(item.fill.imageBytes, item.fill.imageMimeType ?? 'image/png');
        const pat = svgNode('pattern', {
          id: patId,
          width: '100%',
          height: '100%',
          patternContentUnits: 'objectBoundingBox',
        });
        const im = svgNode('image', {
          href: url,
          width: 1,
          height: 1,
          preserveAspectRatio: 'xMidYMid slice',
        });
        pat.append(im);
        defs.append(pat);
        hasDefs = true;
        fillAttr = `url(#${patId})`;
      }

      const strokeAttrs: Record<string, string | number> = {};
      if (item.stroke) {
        strokeAttrs['stroke'] = item.stroke.color;
        strokeAttrs['stroke-width'] = item.stroke.widthPx;
        const dash = cssDashArray(item.stroke.dash, item.stroke.widthPx);
        if (dash) strokeAttrs['stroke-dasharray'] = dash;

        if (item.stroke.tailEnd) {
          const mId = `udv-pptx-end-${++this.uidCounter}`;
          const marker = svgNode('marker', {
            id: mId,
            viewBox: '0 0 10 10',
            refX: 8,
            refY: 5,
            markerWidth: 6,
            markerHeight: 6,
            orient: 'auto-start-reverse',
          });
          marker.append(svgNode('path', { d: 'M0,1 L10,5 L0,9 z', fill: item.stroke.color }));
          defs.append(marker);
          hasDefs = true;
          strokeAttrs['marker-end'] = `url(#${mId})`;
        }
        if (item.stroke.headEnd) {
          const mId = `udv-pptx-start-${++this.uidCounter}`;
          const marker = svgNode('marker', {
            id: mId,
            viewBox: '0 0 10 10',
            refX: 2,
            refY: 5,
            markerWidth: 6,
            markerHeight: 6,
            orient: 'auto',
          });
          marker.append(svgNode('path', { d: 'M10,1 L0,5 L10,9 z', fill: item.stroke.color }));
          defs.append(marker);
          hasDefs = true;
          strokeAttrs['marker-start'] = `url(#${mId})`;
        }
      }

      if (hasDefs) svg.append(defs);

      const d = item.customPath
        ? item.customPath.d
        : buildPresetGeometryPath(item.preset, w, h, item.adjustRatio);
      svg.append(
        svgNode('path', {
          d,
          fill: isLineGeometry(item.preset) ? 'none' : fillAttr,
          ...strokeAttrs,
        }),
      );
      wrap.append(svg);
    }

    if (item.textBody) {
      wrap.append(renderTextBodyDom(item.textBody));
    }

    return wrap;
  }

  private async renderImage(item: PptxImageElement): Promise<HTMLDivElement> {
    const wrap = document.createElement('div');
    wrap.className = 'udv-pptx-el udv-pptx-image-wrap';
    applyBaseTransform(wrap, item);
    wrap.style.overflow = 'hidden';

    if (item.clipPreset === 'roundRect') {
      wrap.style.borderRadius = '8%';
    } else {
      const clipCss = presetClipPathCss(item.clipPreset);
      if (clipCss) wrap.style.clipPath = clipCss;
    }
    if (item.stroke) {
      wrap.style.border = `${item.stroke.widthPx}px solid ${item.stroke.color}`;
    }

    const url = await this.toMediaUrl(item.bytes, item.mimeType);
    const img = document.createElement('img');
    img.className = 'udv-pptx-img';
    img.src = url;
    img.alt = item.alt;
    img.draggable = false;

    if (item.crop) {
      const { l, t, r, b } = item.crop;
      const visW = Math.max(0.05, 1 - l - r);
      const visH = Math.max(0.05, 1 - t - b);
      img.style.position = 'absolute';
      img.style.width = `${(100 / visW).toFixed(3)}%`;
      img.style.height = `${(100 / visH).toFixed(3)}%`;
      img.style.left = `${((-l / visW) * 100).toFixed(3)}%`;
      img.style.top = `${((-t / visH) * 100).toFixed(3)}%`;
      img.style.objectFit = 'fill';
    } else {
      img.style.width = '100%';
      img.style.height = '100%';
      img.style.objectFit = 'fill';
    }

    wrap.append(img);
    return wrap;
  }

  private renderTable(item: PptxTableElement): HTMLDivElement {
    const wrap = document.createElement('div');
    wrap.className = 'udv-pptx-el udv-pptx-table-wrap';
    applyBaseTransform(wrap, item);

    const table = document.createElement('table');
    table.className = 'udv-pptx-table';

    if (item.colWidthsPx.length > 0) {
      const colgroup = document.createElement('colgroup');
      const totalColW = item.colWidthsPx.reduce((a, b) => a + b, 0) || 1;
      for (const cw of item.colWidthsPx) {
        const col = document.createElement('col');
        col.style.width = `${((cw / totalColW) * 100).toFixed(3)}%`;
        colgroup.append(col);
      }
      table.append(colgroup);
    }

    const tbody = document.createElement('tbody');
    item.rows.forEach((rowCells, rIdx) => {
      const tr = document.createElement('tr');
      const rh = item.rowHeightsPx[rIdx];
      if (rh) tr.style.height = `${rh}px`;

      for (const cell of rowCells) {
        if (cell.hidden) continue;
        const td = document.createElement('td');
        if (cell.rowSpan > 1) td.rowSpan = cell.rowSpan;
        if (cell.colSpan > 1) td.colSpan = cell.colSpan;
        if (cell.fill) td.style.backgroundColor = cell.fill;
        if (cell.borderTop) td.style.borderTop = cell.borderTop;
        if (cell.borderRight) td.style.borderRight = cell.borderRight;
        if (cell.borderBottom) td.style.borderBottom = cell.borderBottom;
        if (cell.borderLeft) td.style.borderLeft = cell.borderLeft;

        if (cell.textBody) {
          const tb = renderTextBodyDom(cell.textBody);
          tb.style.position = 'static';
          tb.style.padding = '2px 4px';
          td.append(tb);
        }
        tr.append(td);
      }
      tbody.append(tr);
    });
    table.append(tbody);
    wrap.append(table);
    return wrap;
  }

  private computeFitZoom(mode: FitMode): number {
    if (!this.context || !this.presentation) return 1;
    const cw = Math.max(200, this.context.container.clientWidth - 40);
    const ch = Math.max(160, this.context.container.clientHeight - 40);
    const sw = this.presentation.widthPx;
    const sh = this.presentation.heightPx;
    if (mode === 'actual') return 1;
    if (mode === 'width') return clampZoom(cw / sw);
    if (mode === 'page') return clampZoom(Math.min(cw / sw, ch / sh));
    return clampZoom(Math.min(cw / sw, ch / sh, 1.25));
  }

  private applyZoom(): void {
    if (!this.presentation) return;
    const w = Math.round(this.presentation.widthPx * this.zoom);
    const h = Math.round(this.presentation.heightPx * this.zoom);
    for (let i = 0; i < this.sizers.length; i++) {
      const sizer = this.sizers[i];
      const slideEl = this.slideEls[i];
      if (!sizer || !slideEl) continue;
      sizer.style.width = `${w}px`;
      sizer.style.height = `${h}px`;
      slideEl.style.transform = this.zoom === 1 ? '' : `scale(${this.zoom})`;
    }
  }

  private setupLazyObserver(): void {
    this.intersectionObserver?.disconnect();
    if (typeof IntersectionObserver === 'undefined' || !this.context) return;
    this.intersectionObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const num = Number((entry.target as HTMLElement).dataset['slideNumber']);
            if (num >= 1) void this.mountSlide(num - 1);
          }
        }
      },
      { root: this.context.container, rootMargin: '400px 0px' },
    );
    for (const sizer of this.sizers) {
      this.intersectionObserver.observe(sizer);
    }
  }

  private setupScrollTracking(): void {
    if (!this.context || this.sizers.length <= 1) return;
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
        for (let i = 0; i < this.sizers.length; i++) {
          const s = this.sizers[i];
          if (!s) continue;
          const r = s.getBoundingClientRect();
          const dist = Math.abs(r.top + r.height / 2 - mid);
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
        this.applyZoom();
        this.context.callbacks.onZoomChange?.(this.zoom, this.fitMode);
      }
    });
    this.resizeObserver.observe(this.context.container);
  }

  async getThumbnail(page: number, maxWidth = 140): Promise<ThumbnailItem | null> {
    if (!this.presentation) return null;
    const slide = this.presentation.slides[page - 1];
    if (!slide) return null;
    const { widthPx, heightPx } = this.presentation;
    const thumbW = Math.max(80, Math.round(maxWidth));
    const thumbH = Math.max(45, Math.round((heightPx / widthPx) * thumbW));

    const parts: string[] = [];
    parts.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${widthPx} ${heightPx}" width="${thumbW}" height="${thumbH}">`);
    const bgFill = slide.background.kind === 'solid' && slide.background.color
      ? slide.background.color
      : slide.background.kind === 'gradient' && slide.background.gradientStops?.[0]
        ? slide.background.gradientStops[0].color
        : '#FFFFFF';
    parts.push(`<rect width="${widthPx}" height="${heightPx}" fill="${escapeXml(bgFill)}"/>`);

    const renderThumbEls = (els: PptxElement[], ox = 0, oy = 0): void => {
      for (const el of els) {
        const x = ox + el.leftPx;
        const y = oy + el.topPx;
        if (el.kind === 'shape') {
          const fill = el.fill.kind === 'solid' && el.fill.color ? el.fill.color : 'none';
          const stroke = el.stroke?.color ?? 'none';
          const d = el.customPath
            ? el.customPath.d
            : buildPresetGeometryPath(el.preset, el.widthPx, el.heightPx, el.adjustRatio);
          parts.push(`<g transform="translate(${x.toFixed(1)},${y.toFixed(1)})"><path d="${d}" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="${el.stroke?.widthPx ?? 0}"/></g>`);
          const label = el.textBody?.paragraphs[0]?.runs.map((r) => r.text).join('').slice(0, 26);
          if (label) {
            const fc = el.textBody?.paragraphs[0]?.runs[0]?.color ?? '#111827';
            const fs = Math.max(14, el.textBody?.paragraphs[0]?.runs[0]?.fontSizePt ?? 24);
            parts.push(`<text x="${(x + 16).toFixed(1)}" y="${(y + fs + 16).toFixed(1)}" fill="${escapeXml(fc)}" font-family="sans-serif" font-size="${fs}">${escapeXml(label)}</text>`);
          }
        } else if (el.kind === 'image') {
          parts.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${el.widthPx.toFixed(1)}" height="${el.heightPx.toFixed(1)}" fill="#cbd5e1" rx="4"/>`);
        } else if (el.kind === 'table') {
          parts.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${el.widthPx.toFixed(1)}" height="${el.heightPx.toFixed(1)}" fill="#f1f5f9" stroke="#94a3b8" stroke-width="2"/>`);
        } else if (el.kind === 'group') {
          renderThumbEls(el.children, x, y);
        }
      }
    };
    renderThumbEls(slide.elements);
    parts.push('</svg>');

    const svgStr = parts.join('');
    const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgStr)}`;
    return { pageNumber: page, dataUrl, width: thumbW, height: thumbH };
  }

  async goToPage(page: number): Promise<void> {
    const clamped = Math.min(this.pageCount, Math.max(1, Math.floor(page)));
    this.currentPage = clamped;
    await this.mountSlide(clamped - 1);
    const target = this.sizers[clamped - 1];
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
    this.zoom = this.computeFitZoom(mode);
    this.applyZoom();
    this.context?.callbacks.onZoomChange?.(this.zoom, this.fitMode);
  }

  async print(): Promise<void> {
    if (!this.presentation || !this.rootEl) return;
    for (let i = 0; i < this.presentation.slides.length; i++) {
      await this.mountSlide(i);
    }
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
    doc.write(`<!doctype html><html><head><title>Print Presentation</title><style>body{margin:0}.udv-pptx-slide{page-break-after:always;position:relative;overflow:hidden;border:none;transform:none!important}.udv-pptx-el{position:absolute;box-sizing:border-box}.udv-pptx-text-box{position:absolute;inset:0;display:flex;flex-direction:column}.udv-pptx-paragraph{margin:0}</style></head><body></body></html>`);
    doc.close();
    for (const slideEl of this.slideEls) {
      doc.body.append(doc.importNode(slideEl, true));
    }
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => iframe.remove(), 1000);
  }

  setLanguage(language: ViewerLanguage): void {
    this.language = language;
  }

  private revokeBlobUrls(): void {
    for (const url of this.blobUrls) {
      URL.revokeObjectURL(url);
    }
    this.blobUrls = [];
  }

  destroy(): void {
    this.destroyed = true;
    this.intersectionObserver?.disconnect();
    this.intersectionObserver = null;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.scrollCleanup?.();
    this.scrollCleanup = null;
    this.revokeBlobUrls();
    this.sizers = [];
    this.slideEls = [];
    this.mountedSlides.clear();
    this.presentation = null;
    this.rootEl?.remove();
    this.rootEl = null;
    this.context = null;
  }
}
