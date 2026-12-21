import JSZip from 'jszip';
import { emuToPx, twipsToPx } from '../../ooxml/units.js';
import {
  attr,
  boolAttr,
  child,
  descendants,
  numAttr,
  parseXml,
  textOf,
  type XmlNode,
} from '../../ooxml/xml-parser.js';

export type WordWrapType = 'inline' | 'none' | 'square' | 'tight' | 'through' | 'topAndBottom';

export interface WordPositionSpec {
  relativeFrom: string;
  offsetPx?: number;
  align?: string;
}

export interface WordDrawingDescriptor {
  isAnchor: boolean;
  behindDoc: boolean;
  cxPx: number;
  cyPx: number;
  posH: WordPositionSpec;
  posV: WordPositionSpec;
  wrapType: WordWrapType;
  wrapText: string;
  distTopPx: number;
  distBottomPx: number;
  distLeftPx: number;
  distRightPx: number;
  rotDeg: number;
  flipH: boolean;
  flipV: boolean;
  srcRect: { l: number; t: number; r: number; b: number } | null;
  part: 'body' | 'header' | 'footer';
}

export interface WordSectionGeometry {
  widthPx: number;
  heightPx: number;
  marginTopPx: number;
  marginRightPx: number;
  marginBottomPx: number;
  marginLeftPx: number;
}

export interface WordLayoutInfo {
  sections: WordSectionGeometry[];
  bodyDrawings: WordDrawingDescriptor[];
  headerDrawings: WordDrawingDescriptor[];
  footerDrawings: WordDrawingDescriptor[];
}

function parsePosition(node: XmlNode | undefined, fallbackRel: string): WordPositionSpec {
  if (!node) return { relativeFrom: fallbackRel };
  const relativeFrom = attr(node, 'relativeFrom') ?? fallbackRel;
  const alignNode = child(node, 'align');
  const offsetNode = child(node, 'posOffset');
  const spec: WordPositionSpec = { relativeFrom };
  if (alignNode) {
    spec.align = textOf(alignNode).trim();
  }
  if (offsetNode) {
    const raw = Number.parseFloat(textOf(offsetNode).trim());
    if (Number.isFinite(raw)) spec.offsetPx = emuToPx(raw);
  }
  return spec;
}

function parseDrawingNode(
  drawingNode: XmlNode,
  part: WordDrawingDescriptor['part'],
): WordDrawingDescriptor | null {
  const inlineNode = child(drawingNode, 'inline');
  const anchorNode = child(drawingNode, 'anchor');
  const wrapper = anchorNode ?? inlineNode;
  if (!wrapper) return null;

  const isAnchor = Boolean(anchorNode);
  const behindDoc = isAnchor && boolAttr(wrapper, 'behindDoc');
  const extent = child(wrapper, 'extent');
  const cxPx = Math.max(1, emuToPx(numAttr(extent, 'cx', 0)));
  const cyPx = Math.max(1, emuToPx(numAttr(extent, 'cy', 0)));

  const distTopPx = emuToPx(numAttr(wrapper, 'distT', 0));
  const distBottomPx = emuToPx(numAttr(wrapper, 'distB', 0));
  const distLeftPx = emuToPx(numAttr(wrapper, 'distL', 0));
  const distRightPx = emuToPx(numAttr(wrapper, 'distR', 0));

  let posH: WordPositionSpec = { relativeFrom: 'column' };
  let posV: WordPositionSpec = { relativeFrom: 'paragraph' };
  let wrapType: WordWrapType = isAnchor ? 'none' : 'inline';
  let wrapText = 'bothSides';

  if (isAnchor) {
    const simplePos = boolAttr(wrapper, 'simplePos');
    if (simplePos) {
      const sp = child(wrapper, 'simplePos');
      posH = { relativeFrom: 'page', offsetPx: emuToPx(numAttr(sp, 'x', 0)) };
      posV = { relativeFrom: 'page', offsetPx: emuToPx(numAttr(sp, 'y', 0)) };
    } else {
      posH = parsePosition(child(wrapper, 'positionH'), 'column');
      posV = parsePosition(child(wrapper, 'positionV'), 'paragraph');
    }

    const wrapSquare = child(wrapper, 'wrapSquare');
    const wrapTight = child(wrapper, 'wrapTight');
    const wrapThrough = child(wrapper, 'wrapThrough');
    const wrapTopBottom = child(wrapper, 'wrapTopAndBottom');
    const wrapNone = child(wrapper, 'wrapNone');

    if (wrapSquare) {
      wrapType = 'square';
      wrapText = attr(wrapSquare, 'wrapText') ?? 'bothSides';
    } else if (wrapTight) {
      wrapType = 'tight';
      wrapText = attr(wrapTight, 'wrapText') ?? 'bothSides';
    } else if (wrapThrough) {
      wrapType = 'through';
      wrapText = attr(wrapThrough, 'wrapText') ?? 'bothSides';
    } else if (wrapTopBottom) {
      wrapType = 'topAndBottom';
    } else if (wrapNone) {
      wrapType = 'none';
    }
  }

  let rotDeg = 0;
  let flipH = false;
  let flipV = false;
  let srcRect: WordDrawingDescriptor['srcRect'] = null;

  const pic = descendants(wrapper, 'pic')[0];
  if (pic) {
    const spPr = child(pic, 'spPr');
    const xfrm = child(spPr, 'xfrm');
    if (xfrm) {
      rotDeg = numAttr(xfrm, 'rot', 0) / 60000;
      flipH = boolAttr(xfrm, 'flipH');
      flipV = boolAttr(xfrm, 'flipV');
    }
    const blipFill = child(pic, 'blipFill');
    const rect = child(blipFill, 'srcRect');
    if (rect) {
      const l = numAttr(rect, 'l', 0) / 100000;
      const t = numAttr(rect, 't', 0) / 100000;
      const r = numAttr(rect, 'r', 0) / 100000;
      const b = numAttr(rect, 'b', 0) / 100000;
      if (l !== 0 || t !== 0 || r !== 0 || b !== 0) {
        srcRect = { l, t, r, b };
      }
    }
  }

  return {
    isAnchor,
    behindDoc,
    cxPx,
    cyPx,
    posH,
    posV,
    wrapType,
    wrapText,
    distTopPx,
    distBottomPx,
    distLeftPx,
    distRightPx,
    rotDeg,
    flipH,
    flipV,
    srcRect,
    part,
  };
}

export async function extractWordLayoutInfo(bytes: Uint8Array): Promise<WordLayoutInfo> {
  const zip = await JSZip.loadAsync(bytes);
  const readText = async (path: string): Promise<string | undefined> => {
    const f = zip.file(path);
    return f ? await f.async('string') : undefined;
  };

  const sections: WordSectionGeometry[] = [];
  const bodyDrawings: WordDrawingDescriptor[] = [];
  const headerDrawings: WordDrawingDescriptor[] = [];
  const footerDrawings: WordDrawingDescriptor[] = [];

  const docXml = await readText('word/document.xml');
  if (docXml) {
    const doc = parseXml(docXml);
    for (const sectPr of descendants(doc, 'sectPr')) {
      const pgSz = child(sectPr, 'pgSz');
      const pgMar = child(sectPr, 'pgMar');
      sections.push({
        widthPx: twipsToPx(numAttr(pgSz, 'w', 11906)),
        heightPx: twipsToPx(numAttr(pgSz, 'h', 16838)),
        marginTopPx: twipsToPx(numAttr(pgMar, 'top', 1440)),
        marginRightPx: twipsToPx(numAttr(pgMar, 'right', 1440)),
        marginBottomPx: twipsToPx(numAttr(pgMar, 'bottom', 1440)),
        marginLeftPx: twipsToPx(numAttr(pgMar, 'left', 1440)),
      });
    }
    for (const d of descendants(doc, 'drawing')) {
      const parsed = parseDrawingNode(d, 'body');
      if (parsed) bodyDrawings.push(parsed);
    }
  }

  for (const name of Object.keys(zip.files).sort()) {
    if (/^word\/header\d*\.xml$/i.test(name)) {
      const xml = await readText(name);
      if (!xml) continue;
      const doc = parseXml(xml);
      for (const d of descendants(doc, 'drawing')) {
        const parsed = parseDrawingNode(d, 'header');
        if (parsed) headerDrawings.push(parsed);
      }
    } else if (/^word\/footer\d*\.xml$/i.test(name)) {
      const xml = await readText(name);
      if (!xml) continue;
      const doc = parseXml(xml);
      for (const d of descendants(doc, 'drawing')) {
        const parsed = parseDrawingNode(d, 'footer');
        if (parsed) footerDrawings.push(parsed);
      }
    }
  }

  return { sections, bodyDrawings, headerDrawings, footerDrawings };
}

function applyCrossBrowserCrop(
  img: HTMLImageElement,
  descriptor: WordDrawingDescriptor,
): void {
  const srcRect = descriptor.srcRect;
  if (!srcRect) return;
  const visibleW = Math.max(0.05, 1 - srcRect.l - srcRect.r);
  const visibleH = Math.max(0.05, 1 - srcRect.t - srcRect.b);

  const parent = img.parentElement;
  if (!parent) return;

  // Replace docx-preview's buggy clip-path: rect() with cross-browser overflow:hidden crop box
  img.style.removeProperty('clip-path');
  parent.style.overflow = 'hidden';

  const scaleW = descriptor.cxPx / visibleW;
  const scaleH = descriptor.cyPx / visibleH;
  img.style.width = `${scaleW}px`;
  img.style.height = `${scaleH}px`;
  img.style.maxWidth = 'none';
  img.style.maxHeight = 'none';
  img.style.position = 'relative';
  img.style.left = `${-srcRect.l * scaleW}px`;
  img.style.top = `${-srcRect.t * scaleH}px`;
}

function reconcileSingleDrawing(
  img: HTMLImageElement,
  descriptor: WordDrawingDescriptor,
  sectionEl: HTMLElement | null,
  sectionGeom: WordSectionGeometry | undefined,
): void {
  const wrapper = img.parentElement;
  if (!wrapper || wrapper.tagName !== 'DIV') return;

  wrapper.style.boxSizing = 'border-box';
  wrapper.style.width = `${descriptor.cxPx}px`;
  wrapper.style.height = `${descriptor.cyPx}px`;
  wrapper.style.textIndent = '0px';
  wrapper.style.maxWidth = 'none';

  // Ensure table cells constrain inline/block images nicely without overflowing column width
  const insideTableCell = Boolean(wrapper.closest('td, th'));
  if (insideTableCell && !descriptor.isAnchor) {
    wrapper.style.maxWidth = '100%';
    wrapper.style.height = 'auto';
    img.style.maxWidth = '100%';
    img.style.height = 'auto';
  } else {
    img.style.width = `${descriptor.cxPx}px`;
    img.style.height = `${descriptor.cyPx}px`;
  }
  img.style.display = 'block';
  img.style.objectFit = descriptor.srcRect ? 'fill' : 'contain';
  img.style.position = 'static';
  img.style.left = '';
  img.style.top = '';
  img.style.removeProperty('transform');
  img.style.removeProperty('clip-path');

  // Apply crop cleanly before applying outer transform
  applyCrossBrowserCrop(img, descriptor);

  // Apply rotation / flip on outer wrapper so cropping stays aligned with image axes
  const transforms: string[] = [];
  if (descriptor.rotDeg !== 0) transforms.push(`rotate(${descriptor.rotDeg}deg)`);
  if (descriptor.flipH) transforms.push('scaleX(-1)');
  if (descriptor.flipV) transforms.push('scaleY(-1)');
  if (transforms.length > 0) {
    wrapper.style.transform = transforms.join(' ');
    wrapper.style.transformOrigin = 'center center';
  }

  if (!descriptor.isAnchor) {
    wrapper.style.display = 'inline-block';
    wrapper.style.position = 'relative';
    wrapper.style.verticalAlign = 'baseline';
    if (descriptor.rotDeg !== 0) {
      // Reserve rotated axis-aligned bounding box so adjacent headings never overlap
      const rad = (descriptor.rotDeg * Math.PI) / 180;
      const bbW =
        Math.abs(descriptor.cxPx * Math.cos(rad)) + Math.abs(descriptor.cyPx * Math.sin(rad));
      const bbH =
        Math.abs(descriptor.cxPx * Math.sin(rad)) + Math.abs(descriptor.cyPx * Math.cos(rad));
      const vPad = Math.max(0, (bbH - descriptor.cyPx) / 2) + 4;
      const hPad = Math.max(0, (bbW - descriptor.cxPx) / 2) + 2;
      wrapper.style.marginTop = `${vPad.toFixed(1)}px`;
      wrapper.style.marginBottom = `${vPad.toFixed(1)}px`;
      wrapper.style.marginLeft = `${hPad.toFixed(1)}px`;
      wrapper.style.marginRight = `${hPad.toFixed(1)}px`;
    }
    return;
  }

  // Clear docx-preview's broken inline overrides
  wrapper.style.left = '';
  wrapper.style.top = '';
  wrapper.style.right = '';
  wrapper.style.bottom = '';
  wrapper.style.float = '';

  const distT = `${descriptor.distTopPx}px`;
  const distB = `${descriptor.distBottomPx}px`;
  const distL = `${descriptor.distLeftPx}px`;
  const distR = `${descriptor.distRightPx}px`;

  if (descriptor.wrapType === 'topAndBottom') {
    wrapper.style.display = 'block';
    wrapper.style.position = 'relative';
    wrapper.style.marginTop = distT || '4px';
    wrapper.style.marginBottom = distB || '4px';
    if (descriptor.posH.align === 'center') {
      wrapper.style.marginLeft = 'auto';
      wrapper.style.marginRight = 'auto';
    } else if (descriptor.posH.align === 'right') {
      wrapper.style.marginLeft = 'auto';
      wrapper.style.marginRight = '0';
    } else {
      wrapper.style.marginLeft = `${descriptor.posH.offsetPx ?? 0}px`;
      wrapper.style.marginRight = 'auto';
    }
    return;
  }

  if (
    descriptor.wrapType === 'square' ||
    descriptor.wrapType === 'tight' ||
    descriptor.wrapType === 'through'
  ) {
    wrapper.style.display = 'block';
    wrapper.style.position = 'relative';
    wrapper.style.zIndex = descriptor.behindDoc ? '0' : '2';
    wrapper.style.marginTop = distT;
    wrapper.style.marginBottom = distB;

    if (descriptor.posH.align === 'right' || descriptor.wrapText === 'left') {
      wrapper.style.float = 'right';
      wrapper.style.marginLeft = distL || '12px';
      wrapper.style.marginRight = distR;
    } else if (descriptor.posH.align === 'center') {
      wrapper.style.float = 'none';
      wrapper.style.marginLeft = 'auto';
      wrapper.style.marginRight = 'auto';
    } else {
      wrapper.style.float = 'left';
      wrapper.style.marginRight = distR || '12px';
      wrapper.style.marginLeft = distL;
    }
    return;
  }

  // wrapType === 'none' -> true absolute positioning relative to page/margin or paragraph
  const hRel = descriptor.posH.relativeFrom;
  const vRel = descriptor.posV.relativeFrom;
  const isVerticalPageRelative =
    vRel === 'page' || vRel === 'margin' || vRel === 'topMargin' || vRel === 'bottomMargin';
  const isPageRelative = sectionEl !== null && isVerticalPageRelative;

  const padL = sectionGeom?.marginLeftPx ?? 0;
  const padT = sectionGeom?.marginTopPx ?? 0;

  if (isPageRelative && sectionEl) {
    sectionEl.style.position = 'relative';
    // Reparent directly into section so absolute coordinates map cleanly to paper/margin origin
    sectionEl.append(wrapper);
    wrapper.style.position = 'absolute';
    wrapper.style.display = 'block';
    wrapper.style.zIndex = descriptor.behindDoc ? '0' : '3';
    wrapper.style.pointerEvents = descriptor.behindDoc ? 'none' : 'auto';

    if (descriptor.posH.align === 'right') {
      wrapper.style.right = hRel === 'margin' ? `${sectionGeom?.marginRightPx ?? 0}px` : '0px';
    } else if (descriptor.posH.align === 'center') {
      wrapper.style.left = '50%';
      wrapper.style.transform = `${wrapper.style.transform ? `${wrapper.style.transform} ` : ''}translateX(-50%)`;
    } else {
      const baseX = hRel === 'margin' ? padL : 0;
      wrapper.style.left = `${baseX + (descriptor.posH.offsetPx ?? 0)}px`;
    }

    if (descriptor.posV.align === 'bottom') {
      wrapper.style.bottom = vRel === 'margin' ? `${sectionGeom?.marginBottomPx ?? 0}px` : '0px';
    } else if (descriptor.posV.align === 'center') {
      wrapper.style.top = '50%';
      wrapper.style.transform = `${wrapper.style.transform ? `${wrapper.style.transform} ` : ''}translateY(-50%)`;
    } else {
      const baseY = vRel === 'margin' ? padT : 0;
      wrapper.style.top = `${baseY + (descriptor.posV.offsetPx ?? 0)}px`;
    }
    return;
  }

  // Paragraph / column / line relative
  const paragraph = wrapper.closest('p') ?? wrapper.parentElement;
  if (paragraph) {
    paragraph.style.position = 'relative';
  }
  wrapper.style.position = 'absolute';
  wrapper.style.display = 'block';
  wrapper.style.zIndex = descriptor.behindDoc ? '0' : '3';
  wrapper.style.left = `${descriptor.posH.offsetPx ?? 0}px`;
  wrapper.style.top = `${descriptor.posV.offsetPx ?? 0}px`;
}

/**
 * Reconciles DOM produced by `docx-preview` with exact OOXML drawing descriptors
 * and section paper geometry to fix displaced, clipped, or mis-wrapped images.
 */
export function reconcileWordLayout(bodyContainer: HTMLElement, layout: WordLayoutInfo): void {
  const sections = Array.from(bodyContainer.querySelectorAll<HTMLElement>('section.udv-docx'));
  sections.forEach((sectionEl, idx) => {
    const geom = layout.sections[idx] ?? layout.sections[layout.sections.length - 1];
    sectionEl.style.position = 'relative';
    sectionEl.style.boxSizing = 'border-box';
    sectionEl.style.maxWidth = 'none';
    if (geom) {
      sectionEl.style.width = `${geom.widthPx}px`;
      sectionEl.style.minHeight = `${geom.heightPx}px`;
    }
    // Keep normal text paragraphs above behindDoc watermark images
    for (const p of Array.from(sectionEl.querySelectorAll<HTMLElement>('p, table'))) {
      if (!p.style.position) p.style.position = 'relative';
      if (!p.style.zIndex) p.style.zIndex = '1';
    }
  });

  const bodyImgs: HTMLImageElement[] = [];
  const headerImgs: HTMLImageElement[] = [];
  const footerImgs: HTMLImageElement[] = [];

  for (const img of Array.from(bodyContainer.querySelectorAll<HTMLImageElement>('img'))) {
    if (img.closest('header')) headerImgs.push(img);
    else if (img.closest('footer')) footerImgs.push(img);
    else bodyImgs.push(img);
  }

  const applyList = (imgs: HTMLImageElement[], descriptors: WordDrawingDescriptor[]): void => {
    for (let i = 0; i < imgs.length; i++) {
      const img = imgs[i];
      const desc = descriptors[i];
      if (!img || !desc) continue;
      const sectionEl = img.closest<HTMLElement>('section.udv-docx');
      const secIdx = sectionEl ? sections.indexOf(sectionEl) : 0;
      const geom = layout.sections[secIdx >= 0 ? secIdx : 0] ?? layout.sections[0];
      reconcileSingleDrawing(img, desc, sectionEl, geom);
    }
  };

  applyList(headerImgs, layout.headerDrawings);
  applyList(footerImgs, layout.footerDrawings);
  applyList(bodyImgs, layout.bodyDrawings);
}
