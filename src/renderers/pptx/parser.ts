import {
  getRelsPathForPart,
  inferMediaMimeType,
  type OoxmlRelationship,
  parseRelationships,
  resolveOoxmlPath,
} from '../../ooxml/rels.js';
import {
  DEFAULT_OFFICE_THEME,
  type OoxmlTheme,
  parseThemeXml,
  resolveDrawingColor,
  resolveThemeFont,
} from '../../ooxml/theme-colors.js';
import { angleToDeg, emuToPx, hundredthPtToPt } from '../../ooxml/units.js';
import {
  attr,
  boolAttr,
  child,
  children,
  numAttr,
  parseXml,
  textOf,
  type XmlNode,
} from '../../ooxml/xml-parser.js';

export interface PptxFill {
  kind: 'none' | 'solid' | 'gradient' | 'image';
  color?: string;
  gradientCss?: string;
  gradientStops?: Array<{ offsetPct: number; color: string }>;
  gradientAngleDeg?: number;
  imageBytes?: Uint8Array;
  imageMimeType?: string;
}

export interface PptxStroke {
  color: string;
  widthPx: number;
  dash?: string;
  headEnd?: string;
  tailEnd?: string;
}

export interface PptxTextRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  fontSizePt: number;
  fontFamily: string;
  color: string;
}

export interface PptxParagraph {
  align: 'left' | 'center' | 'right' | 'justify';
  bullet?: string;
  spaceBeforePt?: number;
  spaceAfterPt?: number;
  lineHeight?: number;
  runs: PptxTextRun[];
}

export interface PptxTextBody {
  verticalAlign: 'top' | 'middle' | 'bottom';
  marginLeftPx: number;
  marginRightPx: number;
  marginTopPx: number;
  marginBottomPx: number;
  paragraphs: PptxParagraph[];
}

export interface PptxBaseElement {
  leftPx: number;
  topPx: number;
  widthPx: number;
  heightPx: number;
  rotationDeg: number;
  flipH: boolean;
  flipV: boolean;
  opacity: number;
}

export interface PptxShapeElement extends PptxBaseElement {
  kind: 'shape';
  preset: string;
  adjustRatio?: number;
  customPath?: { d: string; w: number; h: number };
  fill: PptxFill;
  stroke?: PptxStroke;
  textBody?: PptxTextBody;
}

export interface PptxImageElement extends PptxBaseElement {
  kind: 'image';
  bytes: Uint8Array;
  mimeType: string;
  alt: string;
  crop?: { l: number; t: number; r: number; b: number };
  clipPreset?: string;
  stroke?: PptxStroke;
}

export interface PptxTableCell {
  rowSpan: number;
  colSpan: number;
  hidden: boolean;
  fill?: string;
  borderTop?: string;
  borderRight?: string;
  borderBottom?: string;
  borderLeft?: string;
  textBody?: PptxTextBody;
}

export interface PptxTableElement extends PptxBaseElement {
  kind: 'table';
  colWidthsPx: number[];
  rowHeightsPx: number[];
  rows: PptxTableCell[][];
}

export interface PptxGroupElement extends PptxBaseElement {
  kind: 'group';
  childWidthPx: number;
  childHeightPx: number;
  children: PptxElement[];
}

export type PptxElement =
  | PptxShapeElement
  | PptxImageElement
  | PptxTableElement
  | PptxGroupElement;

export interface PptxSlide {
  index: number;
  background: PptxFill;
  elements: PptxElement[];
}

export interface PptxPresentation {
  widthPx: number;
  heightPx: number;
  slides: PptxSlide[];
  theme: OoxmlTheme;
}

interface PlaceholderKey {
  type?: string;
  idx?: string;
}

interface PlaceholderBox {
  leftPx: number;
  topPx: number;
  widthPx: number;
  heightPx: number;
  fontSizePt?: number;
  align?: PptxParagraph['align'];
  bold?: boolean;
  color?: string;
}

interface ParseContext {
  theme: OoxmlTheme;
  clrMap: Record<string, string>;
  rels: Map<string, OoxmlRelationship>;
  partPath: string;
  mediaCache: Map<string, Uint8Array>;
  placeholders: Map<string, PlaceholderBox>;
  zipFile: (path: string) => Promise<Uint8Array | null>;
}

const DEFAULT_FONT_SIZE_PT = 18;

function placeholderLookupKey(type?: string, idx?: string): string {
  return `${type ?? ''}:${idx ?? ''}`;
}

function parseColorMap(node: XmlNode | undefined): Record<string, string> {
  const map: Record<string, string> = {};
  if (!node) return map;
  for (const [k, v] of Object.entries(node.attrs)) {
    if (!k.startsWith('xmlns')) {
      map[k] = v;
    }
  }
  return map;
}

function parseTransform(
  spPr: XmlNode | undefined,
): {
  leftPx: number;
  topPx: number;
  widthPx: number;
  heightPx: number;
  rotationDeg: number;
  flipH: boolean;
  flipV: boolean;
} | null {
  const xfrm = child(spPr, 'xfrm');
  if (!xfrm) return null;
  const off = child(xfrm, 'off');
  const ext = child(xfrm, 'ext');
  if (!off && !ext) return null;

  return {
    leftPx: emuToPx(numAttr(off, 'x', 0)),
    topPx: emuToPx(numAttr(off, 'y', 0)),
    widthPx: emuToPx(numAttr(ext, 'cx', 0)),
    heightPx: emuToPx(numAttr(ext, 'cy', 0)),
    rotationDeg: angleToDeg(numAttr(xfrm, 'rot', 0)),
    flipH: boolAttr(xfrm, 'flipH', false),
    flipV: boolAttr(xfrm, 'flipV', false),
  };
}

function parseFill(
  node: XmlNode | undefined,
  ctx: ParseContext,
  mediaBytesMap: Map<string, Uint8Array>,
): PptxFill {
  if (!node) return { kind: 'none' };
  if (child(node, 'noFill')) return { kind: 'none' };

  const solid = child(node, 'solidFill');
  if (solid) {
    const color = resolveDrawingColor(solid, ctx.theme, ctx.clrMap);
    if (color) return { kind: 'solid', color };
  }

  const grad = child(node, 'gradFill');
  if (grad) {
    const gsLst = child(grad, 'gsLst');
    const stops: Array<{ offsetPct: number; color: string }> = [];
    for (const gs of children(gsLst, 'gs')) {
      const pos = Math.max(0, Math.min(100, numAttr(gs, 'pos', 0) / 1000));
      const color = resolveDrawingColor(gs, ctx.theme, ctx.clrMap);
      if (color) stops.push({ offsetPct: pos, color });
    }
    stops.sort((a, b) => a.offsetPct - b.offsetPct);
    const lin = child(grad, 'lin');
    // OOXML angle 0 = left->right (CSS 90deg), 5400000 (90deg) = top->bottom (CSS 180deg)
    const ooxmlDeg = lin ? angleToDeg(numAttr(lin, 'ang', 0)) : 90;
    const cssDeg = (ooxmlDeg + 90) % 360;
    if (stops.length > 0) {
      const stopStr = stops.map((s) => `${s.color} ${s.offsetPct.toFixed(1)}%`).join(', ');
      return {
        kind: 'gradient',
        gradientStops: stops,
        gradientAngleDeg: cssDeg,
        gradientCss: `linear-gradient(${cssDeg.toFixed(1)}deg, ${stopStr})`,
      };
    }
  }

  const blipFill = child(node, 'blipFill');
  if (blipFill) {
    const blip = child(blipFill, 'blip');
    const rId = attr(blip, 'embed') ?? attr(blip, 'r:embed');
    if (rId) {
      const rel = ctx.rels.get(rId);
      if (rel && rel.targetMode !== 'External') {
        const mediaPath = resolveOoxmlPath(ctx.partPath, rel.target);
        const bytes = mediaBytesMap.get(mediaPath);
        if (bytes) {
          return {
            kind: 'image',
            imageBytes: bytes,
            imageMimeType: inferMediaMimeType(mediaPath),
          };
        }
      }
    }
  }

  return { kind: 'none' };
}

function parseStroke(spPr: XmlNode | undefined, ctx: ParseContext): PptxStroke | undefined {
  const ln = child(spPr, 'ln');
  if (!ln || child(ln, 'noFill')) return undefined;
  const color = resolveDrawingColor(child(ln, 'solidFill'), ctx.theme, ctx.clrMap);
  if (!color) return undefined;
  const widthEmu = numAttr(ln, 'w', 12700);
  const prstDash = attr(child(ln, 'prstDash'), 'val');
  const headEnd = attr(child(ln, 'headEnd'), 'type');
  const tailEnd = attr(child(ln, 'tailEnd'), 'type');
  return {
    color,
    widthPx: Math.max(0.75, emuToPx(widthEmu)),
    ...(prstDash ? { dash: prstDash } : {}),
    ...(headEnd && headEnd !== 'none' ? { headEnd } : {}),
    ...(tailEnd && tailEnd !== 'none' ? { tailEnd } : {}),
  };
}

function parseBorderCss(ln: XmlNode | undefined, ctx: ParseContext): string | undefined {
  if (!ln) return undefined;
  if (child(ln, 'noFill')) return 'none';
  const color = resolveDrawingColor(child(ln, 'solidFill'), ctx.theme, ctx.clrMap);
  if (!color) return undefined;
  const wPx = Math.max(0.75, emuToPx(numAttr(ln, 'w', 12700)));
  const dash = attr(child(ln, 'prstDash'), 'val');
  const style = dash === 'dot' || dash === 'sysDot' ? 'dotted' : dash?.includes('dash') ? 'dashed' : 'solid';
  return `${wPx.toFixed(1)}px ${style} ${color}`;
}

function parseCustomPath(spPr: XmlNode | undefined): { d: string; w: number; h: number } | undefined {
  const custGeom = child(spPr, 'custGeom');
  const pathLst = child(custGeom, 'pathLst');
  const pathNode = child(pathLst, 'path');
  if (!pathNode) return undefined;
  const pw = numAttr(pathNode, 'w', 1000);
  const ph = numAttr(pathNode, 'h', 1000);
  const cmds: string[] = [];

  for (const cmd of children(pathNode)) {
    switch (cmd.localName) {
      case 'moveTo': {
        const pt = child(cmd, 'pt');
        if (pt) cmds.push(`M${numAttr(pt, 'x', 0)},${numAttr(pt, 'y', 0)}`);
        break;
      }
      case 'lnTo': {
        const pt = child(cmd, 'pt');
        if (pt) cmds.push(`L${numAttr(pt, 'x', 0)},${numAttr(pt, 'y', 0)}`);
        break;
      }
      case 'cubicBezTo': {
        const pts = children(cmd, 'pt');
        if (pts.length === 3) {
          cmds.push(
            `C${numAttr(pts[0], 'x', 0)},${numAttr(pts[0], 'y', 0)} ${numAttr(pts[1], 'x', 0)},${numAttr(pts[1], 'y', 0)} ${numAttr(pts[2], 'x', 0)},${numAttr(pts[2], 'y', 0)}`,
          );
        }
        break;
      }
      case 'quadBezTo': {
        const pts = children(cmd, 'pt');
        if (pts.length === 2) {
          cmds.push(
            `Q${numAttr(pts[0], 'x', 0)},${numAttr(pts[0], 'y', 0)} ${numAttr(pts[1], 'x', 0)},${numAttr(pts[1], 'y', 0)}`,
          );
        }
        break;
      }
      case 'close':
        cmds.push('Z');
        break;
    }
  }

  return cmds.length > 0 ? { d: cmds.join(' '), w: Math.max(1, pw), h: Math.max(1, ph) } : undefined;
}

function parseAlign(algn: string | undefined): PptxParagraph['align'] {
  switch (algn) {
    case 'ctr':
      return 'center';
    case 'r':
      return 'right';
    case 'just':
      return 'justify';
    default:
      return 'left';
  }
}

function parseTextBody(
  txBody: XmlNode | undefined,
  ctx: ParseContext,
  defaults?: {
    fontSizePt?: number;
    align?: PptxParagraph['align'];
    bold?: boolean;
    color?: string;
  },
): PptxTextBody | undefined {
  if (!txBody) return undefined;
  const bodyPr = child(txBody, 'bodyPr');
  const anchor = attr(bodyPr, 'anchor');
  const verticalAlign: PptxTextBody['verticalAlign'] =
    anchor === 'ctr' ? 'middle' : anchor === 'b' ? 'bottom' : 'top';

  const marginLeftPx = emuToPx(numAttr(bodyPr, 'lIns', 91440));
  const marginRightPx = emuToPx(numAttr(bodyPr, 'rIns', 91440));
  const marginTopPx = emuToPx(numAttr(bodyPr, 'tIns', 45720));
  const marginBottomPx = emuToPx(numAttr(bodyPr, 'bIns', 45720));

  const paragraphs: PptxParagraph[] = [];
  for (const pNode of children(txBody, 'p')) {
    const pPr = child(pNode, 'pPr');
    const align = parseAlign(attr(pPr, 'algn') ?? undefined);
    const finalAlign = attr(pPr, 'algn') ? align : (defaults?.align ?? 'left');

    let bullet: string | undefined;
    if (!child(pPr, 'buNone')) {
      const buChar = child(pPr, 'buChar');
      if (buChar) {
        bullet = attr(buChar, 'char') ?? '•';
      } else if (child(pPr, 'buAutoNum')) {
        bullet = `${paragraphs.length + 1}.`;
      }
    }

    const spcBefVal = numAttr(child(child(pPr, 'spcBef'), 'spcPts'), 'val', 0);
    const spcAftVal = numAttr(child(child(pPr, 'spcAft'), 'spcPts'), 'val', 0);
    const lnSpcPct = numAttr(child(child(pPr, 'lnSpc'), 'spcPct'), 'val', 0);

    const defRPr = child(pPr, 'defRPr');
    const runs: PptxTextRun[] = [];

    for (const c of children(pNode)) {
      if (c.localName === 'br') {
        runs.push({
          text: '\n',
          fontSizePt: defaults?.fontSizePt ?? DEFAULT_FONT_SIZE_PT,
          fontFamily: ctx.theme.minorFont,
          color: defaults?.color ?? `#${ctx.theme.colors['dk1'] ?? '000000'}`,
        });
        continue;
      }
      if (c.localName !== 'r' && c.localName !== 'fld') continue;
      const tNode = child(c, 't');
      const text = textOf(tNode);
      if (!text) continue;

      const rPr = child(c, 'rPr') ?? defRPr;
      const szRaw = attr(rPr, 'sz') ?? attr(defRPr, 'sz');
      const fontSizePt = szRaw ? hundredthPtToPt(Number(szRaw)) : (defaults?.fontSizePt ?? DEFAULT_FONT_SIZE_PT);

      const latinTypeface =
        attr(child(rPr, 'latin'), 'typeface') ??
        attr(child(defRPr, 'latin'), 'typeface');
      const fontFamily = resolveThemeFont(latinTypeface, ctx.theme) ?? ctx.theme.minorFont;

      const runColor =
        resolveDrawingColor(child(rPr, 'solidFill'), ctx.theme, ctx.clrMap) ??
        resolveDrawingColor(child(defRPr, 'solidFill'), ctx.theme, ctx.clrMap) ??
        defaults?.color ??
        `#${ctx.theme.colors['dk1'] ?? '000000'}`;

      const uAttr = attr(rPr, 'u');
      const strikeAttr = attr(rPr, 'strike');

      runs.push({
        text,
        bold: attr(rPr, 'b') !== undefined ? boolAttr(rPr, 'b') : (defaults?.bold ?? false),
        italic: boolAttr(rPr, 'i', false),
        underline: Boolean(uAttr && uAttr !== 'none'),
        strike: Boolean(strikeAttr && strikeAttr !== 'noStrike'),
        fontSizePt: Math.max(6, fontSizePt),
        fontFamily,
        color: runColor,
      });
    }

    if (runs.length > 0 || paragraphs.length === 0) {
      paragraphs.push({
        align: finalAlign,
        ...(bullet ? { bullet } : {}),
        ...(spcBefVal > 0 ? { spaceBeforePt: hundredthPtToPt(spcBefVal) } : {}),
        ...(spcAftVal > 0 ? { spaceAfterPt: hundredthPtToPt(spcAftVal) } : {}),
        ...(lnSpcPct > 0 ? { lineHeight: lnSpcPct / 100000 } : {}),
        runs,
      });
    }
  }

  return {
    verticalAlign,
    marginLeftPx,
    marginRightPx,
    marginTopPx,
    marginBottomPx,
    paragraphs,
  };
}

function getPlaceholderKey(node: XmlNode): PlaceholderKey | null {
  const nvPr = child(child(node, 'nvSpPr') ?? child(node, 'nvPicPr'), 'nvPr');
  const ph = child(nvPr, 'ph');
  if (!ph) return null;
  const type = attr(ph, 'type');
  const idx = attr(ph, 'idx');
  return {
    ...(type ? { type } : {}),
    ...(idx ? { idx } : {}),
  };
}

function extractPlaceholdersFromTree(
  spTree: XmlNode | undefined,
  out: Map<string, PlaceholderBox>,
  ctx: ParseContext,
): void {
  if (!spTree) return;
  for (const sp of children(spTree, 'sp')) {
    const key = getPlaceholderKey(sp);
    if (!key) continue;
    const xfrm = parseTransform(child(sp, 'spPr'));
    if (!xfrm) continue;

    // Inspect default font size/align from first lstStyle lvl1pPr
    const lstStyle = child(child(sp, 'txBody'), 'lstStyle');
    const lvl1 = child(lstStyle, 'lvl1pPr');
    const defRPr = child(lvl1, 'defRPr');
    const szRaw = attr(defRPr, 'sz');
    const fontSizePt = szRaw ? hundredthPtToPt(Number(szRaw)) : undefined;
    const color = resolveDrawingColor(child(defRPr, 'solidFill'), ctx.theme, ctx.clrMap);
    const algn = attr(lvl1, 'algn');

    const box: PlaceholderBox = {
      leftPx: xfrm.leftPx,
      topPx: xfrm.topPx,
      widthPx: xfrm.widthPx,
      heightPx: xfrm.heightPx,
      ...(fontSizePt ? { fontSizePt } : {}),
      ...(algn ? { align: parseAlign(algn) } : {}),
      ...(attr(defRPr, 'b') !== undefined ? { bold: boolAttr(defRPr, 'b') } : {}),
      ...(color ? { color } : {}),
    };

    out.set(placeholderLookupKey(key.type, key.idx), box);
    if (key.type) {
      out.set(placeholderLookupKey(key.type, undefined), box);
    }
    if (key.idx) {
      out.set(placeholderLookupKey(undefined, key.idx), box);
    }
  }
}

function parseOpacity(spPr: XmlNode | undefined): number {
  const alphaMod = child(child(spPr, 'effectLst'), 'alphaModFix');
  if (alphaMod) {
    return Math.max(0, Math.min(1, numAttr(alphaMod, 'amt', 100000) / 100000));
  }
  return 1;
}

function parseShapeFillWithStyle(
  sp: XmlNode,
  spPr: XmlNode | undefined,
  ctx: ParseContext,
  mediaBytesMap: Map<string, Uint8Array>,
): PptxFill {
  const directFill = parseFill(spPr, ctx, mediaBytesMap);
  if (directFill.kind !== 'none' || child(spPr, 'noFill')) {
    return directFill;
  }

  // Fallback to `<p:style><a:fillRef>` theme reference
  const styleNode = child(sp, 'style');
  const fillRef = child(styleNode, 'fillRef');
  if (fillRef && numAttr(fillRef, 'idx', 0) > 0) {
    const color = resolveDrawingColor(fillRef, ctx.theme, ctx.clrMap);
    if (color) return { kind: 'solid', color };
  }
  return { kind: 'none' };
}

function parseShapeStrokeWithStyle(
  sp: XmlNode,
  spPr: XmlNode | undefined,
  ctx: ParseContext,
): PptxStroke | undefined {
  const direct = parseStroke(spPr, ctx);
  if (direct) return direct;
  if (child(child(spPr, 'ln'), 'noFill')) return undefined;
  const lnRef = child(child(sp, 'style'), 'lnRef');
  if (lnRef && numAttr(lnRef, 'idx', 0) > 0) {
    const color = resolveDrawingColor(lnRef, ctx.theme, ctx.clrMap);
    if (color) {
      return { color, widthPx: 1.25 };
    }
  }
  return undefined;
}

function parseAdjustRatio(prstGeom: XmlNode | undefined): number | undefined {
  const gd = child(child(prstGeom, 'avLst'), 'gd');
  if (!gd) return undefined;
  const fmla = attr(gd, 'fmla');
  if (!fmla) return undefined;
  const m = fmla.match(/val\s+(-?\d+)/);
  if (!m?.[1]) return undefined;
  return Number(m[1]) / 100000;
}

function parseTableElement(
  frame: XmlNode,
  ctx: ParseContext,
): PptxTableElement | null {
  const xfrm = parseTransform(frame);
  if (!xfrm) return null;

  const graphicData = child(child(frame, 'graphic'), 'graphicData');
  const tbl = child(graphicData, 'tbl');
  if (!tbl) return null;

  const tblGrid = child(tbl, 'tblGrid');
  const colWidthsPx = children(tblGrid, 'gridCol').map((gc) =>
    Math.max(20, emuToPx(numAttr(gc, 'w', 914400))),
  );

  const rowNodes = children(tbl, 'tr');
  const rowHeightsPx: number[] = [];
  const rows: PptxTableCell[][] = [];

  for (const tr of rowNodes) {
    rowHeightsPx.push(Math.max(18, emuToPx(numAttr(tr, 'h', 370840))));
    const cells: PptxTableCell[] = [];
    for (const tc of children(tr, 'tc')) {
      const hMerge = boolAttr(tc, 'hMerge', false);
      const vMerge = boolAttr(tc, 'vMerge', false);
      const tcPr = child(tc, 'tcPr');
      const fillColor = resolveDrawingColor(child(tcPr, 'solidFill'), ctx.theme, ctx.clrMap);
      const txBody = parseTextBody(child(tc, 'txBody'), ctx, { fontSizePt: 13 });

      const borderTop = parseBorderCss(child(tcPr, 'lnT'), ctx);
      const borderRight = parseBorderCss(child(tcPr, 'lnR'), ctx);
      const borderBottom = parseBorderCss(child(tcPr, 'lnB'), ctx);
      const borderLeft = parseBorderCss(child(tcPr, 'lnL'), ctx);

      cells.push({
        rowSpan: Math.max(1, numAttr(tc, 'rowSpan', 1)),
        colSpan: Math.max(1, numAttr(tc, 'gridSpan', 1)),
        hidden: hMerge || vMerge,
        ...(fillColor ? { fill: fillColor } : {}),
        ...(borderTop ? { borderTop } : {}),
        ...(borderRight ? { borderRight } : {}),
        ...(borderBottom ? { borderBottom } : {}),
        ...(borderLeft ? { borderLeft } : {}),
        ...(txBody ? { textBody: txBody } : {}),
      });
    }
    rows.push(cells);
  }

  return {
    kind: 'table',
    ...xfrm,
    opacity: 1,
    colWidthsPx,
    rowHeightsPx,
    rows,
  };
}

function parseSpTreeElements(
  spTree: XmlNode | undefined,
  ctx: ParseContext,
  mediaBytesMap: Map<string, Uint8Array>,
): PptxElement[] {
  if (!spTree) return [];
  const elements: PptxElement[] = [];

  for (const node of children(spTree)) {
    if (node.localName === 'sp' || node.localName === 'cxnSp') {
      const spPr = child(node, 'spPr');
      const phKey = getPlaceholderKey(node);
      const phBox =
        (phKey && ctx.placeholders.get(placeholderLookupKey(phKey.type, phKey.idx))) ??
        (phKey?.type ? ctx.placeholders.get(placeholderLookupKey(phKey.type, undefined)) : undefined) ??
        (phKey?.idx ? ctx.placeholders.get(placeholderLookupKey(undefined, phKey.idx)) : undefined);

      const xfrm = parseTransform(spPr) ?? (phBox ? {
        leftPx: phBox.leftPx,
        topPx: phBox.topPx,
        widthPx: phBox.widthPx,
        heightPx: phBox.heightPx,
        rotationDeg: 0,
        flipH: false,
        flipV: false,
      } : null);
      if (!xfrm || (xfrm.widthPx <= 0 && xfrm.heightPx <= 0)) continue;

      const prstGeom = child(spPr, 'prstGeom');
      const preset = attr(prstGeom, 'prst') ?? (node.localName === 'cxnSp' ? 'line' : 'rect');
      const adjustRatio = parseAdjustRatio(prstGeom);
      const customPath = !prstGeom ? parseCustomPath(spPr) : undefined;
      const fill = node.localName === 'cxnSp'
        ? { kind: 'none' as const }
        : parseShapeFillWithStyle(node, spPr, ctx, mediaBytesMap);
      const stroke = parseShapeStrokeWithStyle(node, spPr, ctx);

      const defaultFontPt =
        phBox?.fontSizePt ??
        (phKey?.type === 'title' || phKey?.type === 'ctrTitle' ? 32 : phKey?.type === 'subTitle' ? 20 : DEFAULT_FONT_SIZE_PT);
      const textBody = parseTextBody(child(node, 'txBody'), ctx, {
        fontSizePt: defaultFontPt,
        ...(phBox?.align ? { align: phBox.align } : {}),
        ...(phBox?.bold !== undefined ? { bold: phBox.bold } : {}),
        ...(phBox?.color ? { color: phBox.color } : {}),
      });

      elements.push({
        kind: 'shape',
        ...xfrm,
        opacity: parseOpacity(spPr),
        preset,
        ...(adjustRatio !== undefined ? { adjustRatio } : {}),
        ...(customPath ? { customPath } : {}),
        fill,
        ...(stroke ? { stroke } : {}),
        ...(textBody ? { textBody } : {}),
      });
    } else if (node.localName === 'pic') {
      const spPr = child(node, 'spPr');
      const xfrm = parseTransform(spPr);
      if (!xfrm || xfrm.widthPx <= 0 || xfrm.heightPx <= 0) continue;

      const blipFill = child(node, 'blipFill');
      const blip = child(blipFill, 'blip');
      const rId = attr(blip, 'embed') ?? attr(blip, 'r:embed');
      if (!rId) continue;
      const rel = ctx.rels.get(rId);
      if (!rel || rel.targetMode === 'External') continue;

      const mediaPath = resolveOoxmlPath(ctx.partPath, rel.target);
      const bytes = mediaBytesMap.get(mediaPath);
      if (!bytes) continue;

      const cNvPr = child(child(node, 'nvPicPr'), 'cNvPr');
      const alt = attr(cNvPr, 'descr') ?? attr(cNvPr, 'name') ?? 'Slide image';

      const srcRect = child(blipFill, 'srcRect');
      const crop = srcRect
        ? {
            l: numAttr(srcRect, 'l', 0) / 100000,
            t: numAttr(srcRect, 't', 0) / 100000,
            r: numAttr(srcRect, 'r', 0) / 100000,
            b: numAttr(srcRect, 'b', 0) / 100000,
          }
        : undefined;

      const clipPreset = attr(child(spPr, 'prstGeom'), 'prst');
      const stroke = parseStroke(spPr, ctx);

      elements.push({
        kind: 'image',
        ...xfrm,
        opacity: parseOpacity(spPr),
        bytes,
        mimeType: inferMediaMimeType(mediaPath),
        alt,
        ...(crop && (crop.l || crop.t || crop.r || crop.b) ? { crop } : {}),
        ...(clipPreset ? { clipPreset } : {}),
        ...(stroke ? { stroke } : {}),
      });
    } else if (node.localName === 'graphicFrame') {
      const table = parseTableElement(node, ctx);
      if (table) elements.push(table);
    } else if (node.localName === 'grpSp') {
      const grpSpPr = child(node, 'grpSpPr');
      const xfrm = child(grpSpPr, 'xfrm');
      if (!xfrm) continue;
      const off = child(xfrm, 'off');
      const ext = child(xfrm, 'ext');
      const chOff = child(xfrm, 'chOff');
      const chExt = child(xfrm, 'chExt');

      const leftPx = emuToPx(numAttr(off, 'x', 0));
      const topPx = emuToPx(numAttr(off, 'y', 0));
      const widthPx = emuToPx(numAttr(ext, 'cx', 0));
      const heightPx = emuToPx(numAttr(ext, 'cy', 0));
      const childOffX = emuToPx(numAttr(chOff, 'x', numAttr(off, 'x', 0)));
      const childOffY = emuToPx(numAttr(chOff, 'y', numAttr(off, 'y', 0)));
      const childW = Math.max(1, emuToPx(numAttr(chExt, 'cx', numAttr(ext, 'cx', 1))));
      const childH = Math.max(1, emuToPx(numAttr(chExt, 'cy', numAttr(ext, 'cy', 1))));

      const groupChildren = parseSpTreeElements(node, ctx, mediaBytesMap).map((el) => ({
        ...el,
        leftPx: el.leftPx - childOffX,
        topPx: el.topPx - childOffY,
      }));

      elements.push({
        kind: 'group',
        leftPx,
        topPx,
        widthPx: widthPx || childW,
        heightPx: heightPx || childH,
        childWidthPx: childW,
        childHeightPx: childH,
        rotationDeg: angleToDeg(numAttr(xfrm, 'rot', 0)),
        flipH: boolAttr(xfrm, 'flipH', false),
        flipV: boolAttr(xfrm, 'flipV', false),
        opacity: parseOpacity(grpSpPr),
        children: groupChildren,
      });
    }
  }

  return elements;
}

function parseBackground(
  root: XmlNode | undefined,
  ctx: ParseContext,
  mediaBytesMap: Map<string, Uint8Array>,
): PptxFill | null {
  const bg = child(child(root, 'cSld'), 'bg');
  const bgPr = child(bg, 'bgPr');
  if (bgPr) {
    const f = parseFill(bgPr, ctx, mediaBytesMap);
    if (f.kind !== 'none') return f;
  }
  const bgRef = child(bg, 'bgRef');
  if (bgRef) {
    const color = resolveDrawingColor(bgRef, ctx.theme, ctx.clrMap);
    if (color) return { kind: 'solid', color };
  }
  return null;
}

/**
 * Parses a PPTX archive into structured slides, preserving theme colors,
 * layouts/masters, shapes, images, tables, grouped elements, rotations, and opacity.
 */
export async function parsePptxArchive(bytes: Uint8Array): Promise<PptxPresentation> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(bytes);

  const readText = async (path: string): Promise<string | null> => {
    const entry = zip.file(path);
    return entry ? entry.async('string') : null;
  };
  const readBytes = async (path: string): Promise<Uint8Array | null> => {
    const entry = zip.file(path);
    return entry ? entry.async('uint8array') : null;
  };

  // Preload media binaries once for fast slide parsing
  const mediaBytesMap = new Map<string, Uint8Array>();
  for (const [path, entry] of Object.entries(zip.files)) {
    if (!entry.dir && path.startsWith('ppt/media/')) {
      mediaBytesMap.set(path, await entry.async('uint8array'));
    }
  }

  const presXml = await readText('ppt/presentation.xml');
  if (!presXml) {
    throw new Error('Missing ppt/presentation.xml in PPTX archive.');
  }
  const presDoc = parseXml(presXml);
  const presRels = parseRelationships(await readText('ppt/_rels/presentation.xml.rels'));

  const sldSz = child(presDoc, 'sldSz');
  const widthPx = Math.max(320, Math.round(emuToPx(numAttr(sldSz, 'cx', 12192000))));
  const heightPx = Math.max(180, Math.round(emuToPx(numAttr(sldSz, 'cy', 6858000))));

  // Load default theme
  let theme: OoxmlTheme = DEFAULT_OFFICE_THEME;
  for (const rel of presRels.values()) {
    if (rel.type.endsWith('/theme')) {
      const themePath = resolveOoxmlPath('ppt/presentation.xml', rel.target);
      const tXml = await readText(themePath);
      if (tXml) {
        theme = parseThemeXml(tXml);
        break;
      }
    }
  }

  // Fallback theme location
  if (theme === DEFAULT_OFFICE_THEME) {
    const tXml = await readText('ppt/theme/theme1.xml');
    if (tXml) theme = parseThemeXml(tXml);
  }

  // Determine ordered slide paths
  const sldIdLst = child(presDoc, 'sldIdLst');
  const slidePaths: string[] = [];
  for (const sldId of children(sldIdLst, 'sldId')) {
    const rId = attr(sldId, 'id') && attr(sldId, 'r:id') ? attr(sldId, 'r:id') : attr(sldId, 'rId');
    const relId = rId ?? Object.entries(sldId.attrs).find(([k]) => k.endsWith(':id') || k === 'r:id')?.[1];
    if (!relId) continue;
    const rel = presRels.get(relId);
    if (rel) {
      slidePaths.push(resolveOoxmlPath('ppt/presentation.xml', rel.target));
    }
  }

  if (slidePaths.length === 0) {
    const fallback = Object.keys(zip.files)
      .filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    slidePaths.push(...fallback);
  }

  const masterCache = new Map<
    string,
    {
      doc: XmlNode;
      rels: Map<string, OoxmlRelationship>;
      clrMap: Record<string, string>;
      placeholders: Map<string, PlaceholderBox>;
      background: PptxFill | null;
      bgElements: PptxElement[];
      theme: OoxmlTheme;
    }
  >();

  const loadMaster = async (masterPath: string) => {
    const cached = masterCache.get(masterPath);
    if (cached) return cached;
    const xml = await readText(masterPath);
    if (!xml) return null;
    const doc = parseXml(xml);
    const rels = parseRelationships(await readText(getRelsPathForPart(masterPath)));
    const clrMap = parseColorMap(child(doc, 'clrMap'));

    let masterTheme = theme;
    for (const rel of rels.values()) {
      if (rel.type.endsWith('/theme')) {
        const tXml = await readText(resolveOoxmlPath(masterPath, rel.target));
        if (tXml) {
          masterTheme = parseThemeXml(tXml);
          break;
        }
      }
    }

    const placeholders = new Map<string, PlaceholderBox>();
    const ctx: ParseContext = {
      theme: masterTheme,
      clrMap,
      rels,
      partPath: masterPath,
      mediaCache: mediaBytesMap,
      placeholders,
      zipFile: readBytes,
    };

    const spTree = child(child(doc, 'cSld'), 'spTree');
    extractPlaceholdersFromTree(spTree, placeholders, ctx);
    const background = parseBackground(doc, ctx, mediaBytesMap);
    const bgElements = parseSpTreeElements(spTree, ctx, mediaBytesMap).filter((el) => {
      if (el.kind === 'shape' && el.textBody) {
        const joined = el.textBody.paragraphs.map((p) => p.runs.map((r) => r.text).join('')).join('').trim();
        if (joined.startsWith('Click to edit')) return false;
      }
      return true;
    });

    const loaded = { doc, rels, clrMap, placeholders, background, bgElements, theme: masterTheme };
    masterCache.set(masterPath, loaded);
    return loaded;
  };

  const slides: PptxSlide[] = [];

  for (let i = 0; i < slidePaths.length; i++) {
    const slidePath = slidePaths[i];
    if (!slidePath) continue;
    const xml = await readText(slidePath);
    if (!xml) continue;
    const doc = parseXml(xml);
    const rels = parseRelationships(await readText(getRelsPathForPart(slidePath)));

    // Resolve layout & master
    let layoutDoc: XmlNode | null = null;
    let layoutPath = '';
    let layoutRels = new Map<string, OoxmlRelationship>();
    let masterInfo: Awaited<ReturnType<typeof loadMaster>> = null;

    for (const rel of rels.values()) {
      if (rel.type.endsWith('/slideLayout')) {
        layoutPath = resolveOoxmlPath(slidePath, rel.target);
        const lXml = await readText(layoutPath);
        if (lXml) {
          layoutDoc = parseXml(lXml);
          layoutRels = parseRelationships(await readText(getRelsPathForPart(layoutPath)));
          for (const lRel of layoutRels.values()) {
            if (lRel.type.endsWith('/slideMaster')) {
              masterInfo = await loadMaster(resolveOoxmlPath(layoutPath, lRel.target));
              break;
            }
          }
        }
        break;
      }
    }

    const activeTheme = masterInfo?.theme ?? theme;
    const clrMap = masterInfo?.clrMap ?? {};
    const placeholders = new Map<string, PlaceholderBox>(masterInfo?.placeholders ?? []);

    if (layoutDoc) {
      const lCtx: ParseContext = {
        theme: activeTheme,
        clrMap,
        rels: layoutRels,
        partPath: layoutPath,
        mediaCache: mediaBytesMap,
        placeholders,
        zipFile: readBytes,
      };
      extractPlaceholdersFromTree(child(child(layoutDoc, 'cSld'), 'spTree'), placeholders, lCtx);
    }

    const slideCtx: ParseContext = {
      theme: activeTheme,
      clrMap,
      rels,
      partPath: slidePath,
      mediaCache: mediaBytesMap,
      placeholders,
      zipFile: readBytes,
    };

    let layoutBg: PptxFill | null = null;
    if (layoutDoc) {
      layoutBg = parseBackground(layoutDoc, {
        ...slideCtx,
        rels: layoutRels,
        partPath: layoutPath,
      }, mediaBytesMap);
    }

    const slideBg = parseBackground(doc, slideCtx, mediaBytesMap);
    const background: PptxFill =
      slideBg ?? layoutBg ?? masterInfo?.background ?? { kind: 'solid', color: '#FFFFFF' };

    const showMasterSp = attr(doc, 'showMasterSp') !== '0';
    const showLayoutSp = !layoutDoc || attr(layoutDoc, 'showMasterSp') !== '0';

    const bgElems: PptxElement[] = [];
    if (showMasterSp && showLayoutSp && masterInfo) {
      // Only include non-placeholder decorative shapes from master
      for (const el of masterInfo.bgElements) {
        if (el.kind === 'shape' && el.textBody?.paragraphs.some((p) => p.runs.length > 0)) continue;
        bgElems.push(el);
      }
    }

    const slideElems = parseSpTreeElements(
      child(child(doc, 'cSld'), 'spTree'),
      slideCtx,
      mediaBytesMap,
    );

    slides.push({
      index: i + 1,
      background,
      elements: [...bgElems, ...slideElems],
    });
  }

  return { widthPx, heightPx, slides, theme };
}
