import JSZip from 'jszip';
import {
  getRelsPathForPart,
  inferMediaMimeType,
  parseRelationships,
  resolveOoxmlPath,
} from '../../ooxml/rels.js';
import {
  DEFAULT_OFFICE_THEME,
  parseThemeXml,
  resolveSpreadsheetColor,
  resolveThemeFont,
  type OoxmlTheme,
} from '../../ooxml/theme-colors.js';
import { emuToPx, excelColWidthToPx, ptToPx } from '../../ooxml/units.js';
import {
  attr,
  boolAttr,
  child,
  children,
  descendants,
  numAttr,
  parseXml,
  textOf,
  type XmlNode,
} from '../../ooxml/xml-parser.js';

export interface ExcelBorderSide {
  style: string;
  color: string;
}

export interface ResolvedCellStyle {
  fontFamily?: string;
  fontSizePt?: number;
  fontColor?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  bgColor?: string;
  hAlign?: string;
  vAlign?: string;
  wrapText?: boolean;
  indent?: number;
  textRotation?: number;
  borderTop?: ExcelBorderSide;
  borderRight?: ExcelBorderSide;
  borderBottom?: ExcelBorderSide;
  borderLeft?: ExcelBorderSide;
  /** Optional inline bar gradient percentage (0..100) for dataBar conditional formatting */
  dataBarColor?: string;
  dataBarPct?: number;
}

export interface EmbeddedImage {
  leftPx: number;
  topPx: number;
  widthPx: number;
  heightPx: number;
  mimeType: string;
  bytes: Uint8Array;
  alt: string;
}

export interface ChartSeries {
  name: string;
  values: number[];
  color: string;
}

export interface EmbeddedChart {
  type: 'bar' | 'column' | 'line' | 'pie' | 'area';
  title: string;
  categories: string[];
  series: ChartSeries[];
  leftPx: number;
  topPx: number;
  widthPx: number;
  heightPx: number;
}

export interface SheetVisualData {
  name: string;
  styleTable: ResolvedCellStyle[];
  /** Sparse map: "r:c" -> index in styleTable */
  cellStyles: Record<string, number>;
  /** Sparse map: "r:c" -> conditional override (dataBar, colorScale, cellIs dxf) */
  conditionalOverrides: Record<string, Partial<ResolvedCellStyle>>;
  /** Column widths in px (sparse indexed by 0-based col) */
  colWidths: Record<number, number>;
  hiddenCols: number[];
  /** Row heights in px (sparse indexed by 0-based row) */
  rowHeights: Record<number, number>;
  hiddenRows: number[];
  defaultColWidthPx: number;
  defaultRowHeightPx: number;
  images: EmbeddedImage[];
  charts: EmbeddedChart[];
}

const DEFAULT_COL_WIDTH_PX = 76;
const DEFAULT_ROW_HEIGHT_PX = 22;

const CHART_PALETTE = ['#4472C4', '#ED7D31', '#A5A5A5', '#FFC000', '#5B9BD5', '#70AD47'];

function mapBorderCss(styleAttr: string | undefined, color: string | undefined): ExcelBorderSide | undefined {
  if (!styleAttr || styleAttr === 'none') return undefined;
  const resolvedColor = color ?? '#000000';
  switch (styleAttr) {
    case 'thin':
    case 'hair':
      return { style: '1px solid', color: resolvedColor };
    case 'medium':
      return { style: '2px solid', color: resolvedColor };
    case 'thick':
      return { style: '3px solid', color: resolvedColor };
    case 'double':
      return { style: '3px double', color: resolvedColor };
    case 'dashed':
    case 'dashDot':
    case 'dashDotDot':
    case 'slantDashDot':
      return { style: '1px dashed', color: resolvedColor };
    case 'mediumDashed':
    case 'mediumDashDot':
    case 'mediumDashDotDot':
      return { style: '2px dashed', color: resolvedColor };
    case 'dotted':
      return { style: '1px dotted', color: resolvedColor };
    default:
      return { style: '1px solid', color: resolvedColor };
  }
}

function parseCellRef(ref: string): { r: number; c: number } | null {
  const m = /^([A-Za-z]+)(\d+)$/.exec(ref.trim());
  if (!m) return null;
  const colStr = m[1]?.toUpperCase() ?? '';
  const rowNum = Number.parseInt(m[2] ?? '', 10);
  if (!colStr || !Number.isFinite(rowNum) || rowNum < 1) return null;
  let col = 0;
  for (let i = 0; i < colStr.length; i++) {
    col = col * 26 + (colStr.charCodeAt(i) - 64);
  }
  return { r: rowNum - 1, c: col - 1 };
}

function parseRangeRef(range: string): { s: { r: number; c: number }; e: { r: number; c: number } } | null {
  const parts = range.split(':');
  const start = parseCellRef(parts[0] ?? '');
  if (!start) return null;
  const end = parts[1] ? parseCellRef(parts[1]) : start;
  if (!end) return null;
  return { s: start, e: end };
}

interface ParsedBorderSet {
  top?: ExcelBorderSide;
  right?: ExcelBorderSide;
  bottom?: ExcelBorderSide;
  left?: ExcelBorderSide;
}

interface ParsedDxfStyle {
  fontColor?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  bgColor?: string;
  borderTop?: ExcelBorderSide;
  borderRight?: ExcelBorderSide;
  borderBottom?: ExcelBorderSide;
  borderLeft?: ExcelBorderSide;
}

function parseBorderNode(borderNode: XmlNode | undefined, theme: OoxmlTheme): ParsedBorderSet {
  const out: ParsedBorderSet = {};
  if (!borderNode) return out;
  const readSide = (name: string): ExcelBorderSide | undefined => {
    const s = child(borderNode, name);
    if (!s) return undefined;
    const style = attr(s, 'style');
    const color = resolveSpreadsheetColor(child(s, 'color'), theme);
    return mapBorderCss(style, color);
  };
  const top = readSide('top');
  const right = readSide('right');
  const bottom = readSide('bottom');
  const left = readSide('left');
  if (top) out.top = top;
  if (right) out.right = right;
  if (bottom) out.bottom = bottom;
  if (left) out.left = left;
  return out;
}

function parseFillBgColor(fillNode: XmlNode | undefined, theme: OoxmlTheme): string | undefined {
  if (!fillNode) return undefined;
  const patternFill = child(fillNode, 'patternFill');
  if (patternFill) {
    const patternType = attr(patternFill, 'patternType') ?? 'none';
    if (patternType === 'none') return undefined;
    const fg = resolveSpreadsheetColor(child(patternFill, 'fgColor'), theme);
    if (fg) return fg;
    return resolveSpreadsheetColor(child(patternFill, 'bgColor'), theme);
  }
  const gradFill = child(fillNode, 'gradientFill');
  if (gradFill) {
    const stop = child(gradFill, 'stop');
    return resolveSpreadsheetColor(child(stop, 'color'), theme);
  }
  return undefined;
}

function parseStylesXml(xml: string | undefined, theme: OoxmlTheme): {
  styleTable: ResolvedCellStyle[];
  dxfs: ParsedDxfStyle[];
} {
  if (!xml) return { styleTable: [{}], dxfs: [] };
  const doc = parseXml(xml);

  // Fonts
  const fonts = children(child(doc, 'fonts'), 'font').map((f) => {
    const nameNode = child(f, 'name');
    const szNode = child(f, 'sz');
    const colorNode = child(f, 'color');
    const uNode = child(f, 'u');
    const bNode = child(f, 'b');
    const iNode = child(f, 'i');
    const strikeNode = child(f, 'strike');

    const rawName = attr(nameNode, 'val');
    const fontFamily = resolveThemeFont(rawName, theme);
    const sz = szNode ? numAttr(szNode, 'val', 11) : undefined;
    const fontColor = resolveSpreadsheetColor(colorNode, theme);
    const bold = bNode ? attr(bNode, 'val') !== '0' && attr(bNode, 'val') !== 'false' : false;
    const italic = iNode ? attr(iNode, 'val') !== '0' && attr(iNode, 'val') !== 'false' : false;
    const underline = uNode ? attr(uNode, 'val') !== 'none' : false;
    const strike = strikeNode
      ? attr(strikeNode, 'val') !== '0' && attr(strikeNode, 'val') !== 'false'
      : false;

    return { fontFamily, fontSizePt: sz, fontColor, bold, italic, underline, strike };
  });

  // Fills
  const fills = children(child(doc, 'fills'), 'fill').map((f) => parseFillBgColor(f, theme));

  // Borders
  const borders = children(child(doc, 'borders'), 'border').map((b) => parseBorderNode(b, theme));

  // cellXfs
  const styleTable: ResolvedCellStyle[] = [];
  for (const xf of children(child(doc, 'cellXfs'), 'xf')) {
    const fontId = numAttr(xf, 'fontId', -1);
    const fillId = numAttr(xf, 'fillId', -1);
    const borderId = numAttr(xf, 'borderId', -1);
    const alignNode = child(xf, 'alignment');

    const style: ResolvedCellStyle = {};
    const font = fonts[fontId];
    if (font) {
      if (font.fontFamily) style.fontFamily = font.fontFamily;
      if (font.fontSizePt) style.fontSizePt = font.fontSizePt;
      if (font.fontColor) style.fontColor = font.fontColor;
      if (font.bold) style.bold = true;
      if (font.italic) style.italic = true;
      if (font.underline) style.underline = true;
      if (font.strike) style.strike = true;
    }

    const bgColor = fills[fillId];
    if (bgColor) style.bgColor = bgColor;

    const border = borders[borderId];
    if (border) {
      if (border.top) style.borderTop = border.top;
      if (border.right) style.borderRight = border.right;
      if (border.bottom) style.borderBottom = border.bottom;
      if (border.left) style.borderLeft = border.left;
    }

    if (alignNode) {
      const h = attr(alignNode, 'horizontal');
      const v = attr(alignNode, 'vertical');
      if (h) style.hAlign = h;
      if (v) style.vAlign = v;
      if (boolAttr(alignNode, 'wrapText')) style.wrapText = true;
      const indent = numAttr(alignNode, 'indent', 0);
      if (indent > 0) style.indent = indent;
      const rot = numAttr(alignNode, 'textRotation', 0);
      if (rot !== 0) style.textRotation = rot;
    }

    styleTable.push(style);
  }

  // DXF differential styles (conditional formatting)
  const dxfs: ParsedDxfStyle[] = children(child(doc, 'dxfs'), 'dxf').map((dxf) => {
    const out: ParsedDxfStyle = {};
    const f = child(dxf, 'font');
    if (f) {
      const c = resolveSpreadsheetColor(child(f, 'color'), theme);
      if (c) out.fontColor = c;
      if (child(f, 'b')) out.bold = attr(child(f, 'b'), 'val') !== '0';
      if (child(f, 'i')) out.italic = attr(child(f, 'i'), 'val') !== '0';
      if (child(f, 'u')) out.underline = attr(child(f, 'u'), 'val') !== 'none';
      if (child(f, 'strike')) out.strike = attr(child(f, 'strike'), 'val') !== '0';
    }
    const bg = parseFillBgColor(child(dxf, 'fill'), theme);
    if (bg) out.bgColor = bg;
    const brd = parseBorderNode(child(dxf, 'border'), theme);
    if (brd.top) out.borderTop = brd.top;
    if (brd.right) out.borderRight = brd.right;
    if (brd.bottom) out.borderBottom = brd.bottom;
    if (brd.left) out.borderLeft = brd.left;
    return out;
  });

  if (styleTable.length === 0) styleTable.push({});
  return { styleTable, dxfs };
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const c = hex.replace('#', '').slice(-6);
  return [
    Number.parseInt(c.slice(0, 2), 16) || 0,
    Number.parseInt(c.slice(2, 4), 16) || 0,
    Number.parseInt(c.slice(4, 6), 16) || 0,
  ];
}

function interpolateHex(a: string, b: string, t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const [ar, ag, ab] = hexToRgbTuple(a);
  const [br, bg, bb] = hexToRgbTuple(b);
  const r = Math.round(ar + (br - ar) * clamped);
  const g = Math.round(ag + (bg - ag) * clamped);
  const bl = Math.round(ab + (bb - ab) * clamped);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${bl.toString(16).padStart(2, '0')}`;
}

function applyConditionalFormatting(
  sheetDoc: XmlNode,
  dxfs: readonly ParsedDxfStyle[],
  theme: OoxmlTheme,
  numericValues: Map<string, number>,
  stringValues: Map<string, string>,
): Record<string, Partial<ResolvedCellStyle>> {
  const overrides: Record<string, Partial<ResolvedCellStyle>> = {};
  const setOverride = (key: string, patch: Partial<ResolvedCellStyle>): void => {
    overrides[key] = { ...overrides[key], ...patch };
  };

  for (const cf of children(sheetDoc, 'conditionalFormatting')) {
    const sqref = attr(cf, 'sqref') ?? '';
    const ranges = sqref
      .split(/\s+/)
      .map((r) => parseRangeRef(r))
      .filter((r): r is NonNullable<typeof r> => r !== null);
    if (ranges.length === 0) continue;

    // Collect numeric values across range for colorScale/dataBar/top10/aboveAverage
    const rangeCells: Array<{ key: string; num: number | undefined; str: string }> = [];
    for (const rng of ranges) {
      for (let r = rng.s.r; r <= Math.min(rng.e.r, rng.s.r + 2000); r++) {
        for (let c = rng.s.c; c <= Math.min(rng.e.c, rng.s.c + 100); c++) {
          const key = `${r}:${c}`;
          rangeCells.push({
            key,
            num: numericValues.get(key),
            str: stringValues.get(key) ?? '',
          });
        }
      }
    }

    const nums = rangeCells.map((x) => x.num).filter((n): n is number => n !== undefined);
    const minVal = nums.length > 0 ? Math.min(...nums) : 0;
    const maxVal = nums.length > 0 ? Math.max(...nums) : 0;
    const avgVal = nums.length > 0 ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;

    for (const rule of children(cf, 'cfRule')) {
      const ruleType = attr(rule, 'type') ?? '';
      const dxfId = numAttr(rule, 'dxfId', -1);
      const dxf = dxfs[dxfId];

      if (ruleType === 'cellIs' && dxf) {
        const op = attr(rule, 'operator') ?? '';
        const formulas = children(rule, 'formula').map((f) => textOf(f).trim());
        const f1 = Number(formulas[0]);
        const f2 = Number(formulas[1]);
        for (const cell of rangeCells) {
          if (cell.num === undefined) continue;
          let matched = false;
          switch (op) {
            case 'greaterThan': matched = cell.num > f1; break;
            case 'lessThan': matched = cell.num < f1; break;
            case 'greaterThanOrEqual': matched = cell.num >= f1; break;
            case 'lessThanOrEqual': matched = cell.num <= f1; break;
            case 'equal': matched = cell.num === f1; break;
            case 'notEqual': matched = cell.num !== f1; break;
            case 'between': matched = cell.num >= Math.min(f1, f2) && cell.num <= Math.max(f1, f2); break;
            case 'notBetween': matched = cell.num < Math.min(f1, f2) || cell.num > Math.max(f1, f2); break;
          }
          if (matched) setOverride(cell.key, dxf);
        }
      } else if (ruleType === 'containsText' && dxf) {
        const needle = (attr(rule, 'text') ?? '').toLowerCase();
        if (!needle) continue;
        for (const cell of rangeCells) {
          if (cell.str.toLowerCase().includes(needle)) setOverride(cell.key, dxf);
        }
      } else if (ruleType === 'aboveAverage' && dxf && nums.length > 0) {
        const below = boolAttr(rule, 'aboveAverage') === false && attr(rule, 'aboveAverage') !== undefined;
        for (const cell of rangeCells) {
          if (cell.num === undefined) continue;
          if (below ? cell.num < avgVal : cell.num > avgVal) {
            setOverride(cell.key, dxf);
          }
        }
      } else if (ruleType === 'top10' && dxf && nums.length > 0) {
        const rank = numAttr(rule, 'rank', 10);
        const bottom = boolAttr(rule, 'bottom');
        const sorted = [...nums].sort((a, b) => (bottom ? a - b : b - a));
        const threshold = sorted[Math.min(rank - 1, sorted.length - 1)] ?? 0;
        for (const cell of rangeCells) {
          if (cell.num === undefined) continue;
          if (bottom ? cell.num <= threshold : cell.num >= threshold) {
            setOverride(cell.key, dxf);
          }
        }
      } else if (ruleType === 'colorScale' && nums.length > 0) {
        const cs = child(rule, 'colorScale');
        const colors = children(cs, 'color')
          .map((c) => resolveSpreadsheetColor(c, theme))
          .filter((c): c is string => Boolean(c));
        const span = maxVal - minVal || 1;
        if (colors.length >= 2) {
          for (const cell of rangeCells) {
            if (cell.num === undefined) continue;
            const t = (cell.num - minVal) / span;
            const bg =
              colors.length >= 3 && colors[0] && colors[1] && colors[2]
                ? t < 0.5
                  ? interpolateHex(colors[0], colors[1], t * 2)
                  : interpolateHex(colors[1], colors[2], (t - 0.5) * 2)
                : interpolateHex(colors[0] ?? '#ffffff', colors[1] ?? '#63be7b', t);
            setOverride(cell.key, { bgColor: bg });
          }
        }
      } else if (ruleType === 'dataBar' && nums.length > 0) {
        const db = child(rule, 'dataBar');
        const barColor = resolveSpreadsheetColor(child(db, 'color'), theme) ?? '#638EC6';
        const span = maxVal - Math.min(0, minVal) || 1;
        for (const cell of rangeCells) {
          if (cell.num === undefined) continue;
          const pct = Math.max(0, Math.min(100, Math.round((Math.max(0, cell.num) / span) * 100)));
          setOverride(cell.key, { dataBarColor: barColor, dataBarPct: pct });
        }
      }
    }
  }

  return overrides;
}

function sumRange(
  start: number,
  end: number,
  sparse: Record<number, number>,
  hiddenSet: Set<number>,
  defaultSize: number,
): number {
  let total = 0;
  for (let i = start; i < end; i++) {
    if (hiddenSet.has(i)) continue;
    total += sparse[i] ?? defaultSize;
  }
  return total;
}

function readAnchorMarker(node: XmlNode | undefined): { col: number; colOffPx: number; row: number; rowOffPx: number } {
  return {
    col: Number.parseInt(textOf(child(node, 'col')) || '0', 10) || 0,
    colOffPx: emuToPx(Number.parseFloat(textOf(child(node, 'colOff')) || '0') || 0),
    row: Number.parseInt(textOf(child(node, 'row')) || '0', 10) || 0,
    rowOffPx: emuToPx(Number.parseFloat(textOf(child(node, 'rowOff')) || '0') || 0),
  };
}

function parseChartXml(xml: string, theme: OoxmlTheme): Omit<EmbeddedChart, 'leftPx' | 'topPx' | 'widthPx' | 'heightPx'> | null {
  const doc = parseXml(xml);
  const plotArea = descendants(doc, 'plotArea')[0];
  if (!plotArea) return null;

  const barNode = child(plotArea, 'barChart');
  const lineNode = child(plotArea, 'lineChart');
  const pieNode = child(plotArea, 'pieChart') ?? child(plotArea, 'doughnutChart');
  const areaNode = child(plotArea, 'areaChart');
  const chartNode = barNode ?? lineNode ?? pieNode ?? areaNode;
  if (!chartNode) return null;

  let chartType: EmbeddedChart['type'] = 'column';
  if (barNode) {
    const dir = attr(child(barNode, 'barDir'), 'val');
    chartType = dir === 'bar' ? 'bar' : 'column';
  } else if (lineNode) chartType = 'line';
  else if (pieNode) chartType = 'pie';
  else if (areaNode) chartType = 'area';

  const titleNode = descendants(doc, 'title')[0];
  const title = titleNode ? descendants(titleNode, 't').map(textOf).join('').trim() : '';

  const categories: string[] = [];
  const series: ChartSeries[] = [];

  for (const [idx, ser] of children(chartNode, 'ser').entries()) {
    const txNode = child(ser, 'tx');
    const serName = txNode ? descendants(txNode, 'v').map(textOf).join(' ').trim() || `Series ${idx + 1}` : `Series ${idx + 1}`;

    if (categories.length === 0) {
      const catNode = child(ser, 'cat');
      const pts = catNode ? descendants(catNode, 'pt') : [];
      pts.sort((a, b) => numAttr(a, 'idx', 0) - numAttr(b, 'idx', 0));
      for (const pt of pts) {
        categories.push(textOf(child(pt, 'v')));
      }
    }

    const valNode = child(ser, 'val');
    const valPts = valNode ? descendants(valNode, 'pt') : [];
    valPts.sort((a, b) => numAttr(a, 'idx', 0) - numAttr(b, 'idx', 0));
    const values = valPts.map((pt) => Number.parseFloat(textOf(child(pt, 'v'))) || 0);

    const spPr = child(ser, 'spPr');
    const solidFill = child(spPr, 'solidFill');
    const color =
      (solidFill ? resolveSpreadsheetColor(child(solidFill, 'srgbClr'), theme) : undefined) ??
      (attr(child(solidFill, 'srgbClr'), 'val')
        ? `#${attr(child(solidFill, 'srgbClr'), 'val')?.replace('#', '')}`
        : undefined) ??
      CHART_PALETTE[idx % CHART_PALETTE.length] ??
      '#4472C4';

    series.push({ name: serName, values, color });
  }

  return { type: chartType, title, categories, series };
}

/**
 * Extracts full OOXML visual fidelity data (styles, theme colors, tints, borders,
 * alignments, heights/widths, hidden rows/cols, conditional formatting, images, charts)
 * from an XLSX archive without executing macros or formulas.
 */
export async function parseXlsxVisualData(bytes: Uint8Array): Promise<Map<string, SheetVisualData>> {
  const result = new Map<string, SheetVisualData>();
  const zip = await JSZip.loadAsync(bytes);

  const readText = async (path: string): Promise<string | undefined> => {
    const file = zip.file(path);
    return file ? await file.async('string') : undefined;
  };

  const themeXml = await readText('xl/theme/theme1.xml');
  const theme = themeXml ? parseThemeXml(themeXml) : DEFAULT_OFFICE_THEME;

  const stylesXml = await readText('xl/styles.xml');
  const { styleTable, dxfs } = parseStylesXml(stylesXml, theme);

  const workbookXml = await readText('xl/workbook.xml');
  if (!workbookXml) return result;
  const workbookDoc = parseXml(workbookXml);
  const wbRels = parseRelationships(await readText('xl/_rels/workbook.xml.rels'));

  const sheetsNode = child(workbookDoc, 'sheets');
  for (const sheetElem of children(sheetsNode, 'sheet')) {
    const sheetName = attr(sheetElem, 'name') ?? '';
    const rId = attr(sheetElem, 'id') ?? attr(sheetElem, 'r:id') ?? '';
    const rel = wbRels.get(rId);
    if (!sheetName || !rel) continue;

    const sheetPath = resolveOoxmlPath('xl/workbook.xml', rel.target);
    const sheetXml = await readText(sheetPath);
    if (!sheetXml) continue;
    const sheetDoc = parseXml(sheetXml);

    const sheetFmtPr = child(sheetDoc, 'sheetFormatPr');
    const defaultColChars = numAttr(sheetFmtPr, 'defaultColWidth', 0);
    const defaultColWidthPx =
      defaultColChars > 0 ? excelColWidthToPx(defaultColChars) : DEFAULT_COL_WIDTH_PX;
    const defaultRowHeightPt = numAttr(sheetFmtPr, 'defaultRowHeight', 0);
    const defaultRowHeightPx =
      defaultRowHeightPt > 0 ? Math.max(16, Math.round(ptToPx(defaultRowHeightPt))) : DEFAULT_ROW_HEIGHT_PX;

    const colWidths: Record<number, number> = {};
    const hiddenColsSet = new Set<number>();
    for (const colNode of children(child(sheetDoc, 'cols'), 'col')) {
      const min = Math.max(1, numAttr(colNode, 'min', 1)) - 1;
      const max = Math.min(2000, Math.max(min + 1, numAttr(colNode, 'max', min + 1))) - 1;
      const width = numAttr(colNode, 'width', 0);
      const isHidden = boolAttr(colNode, 'hidden');
      for (let c = min; c <= max; c++) {
        if (isHidden) hiddenColsSet.add(c);
        else if (width > 0) colWidths[c] = excelColWidthToPx(width);
      }
    }

    const rowHeights: Record<number, number> = {};
    const hiddenRowsSet = new Set<number>();
    const cellStyles: Record<string, number> = {};
    const numericValues = new Map<string, number>();
    const stringValues = new Map<string, string>();

    const sheetData = child(sheetDoc, 'sheetData');
    for (const rowNode of children(sheetData, 'row')) {
      const rowIdx = Math.max(1, numAttr(rowNode, 'r', 1)) - 1;
      const ht = numAttr(rowNode, 'ht', 0);
      if (ht > 0) rowHeights[rowIdx] = Math.max(14, Math.round(ptToPx(ht)));
      if (boolAttr(rowNode, 'hidden')) hiddenRowsSet.add(rowIdx);

      for (const cNode of children(rowNode, 'c')) {
        const ref = attr(cNode, 'r');
        const parsed = ref ? parseCellRef(ref) : null;
        if (!parsed) continue;
        const key = `${parsed.r}:${parsed.c}`;
        const sAttr = attr(cNode, 's');
        if (sAttr !== undefined) {
          const sIdx = Number.parseInt(sAttr, 10);
          if (Number.isFinite(sIdx) && sIdx >= 0 && sIdx < styleTable.length) {
            cellStyles[key] = sIdx;
          }
        }
        const cellType = attr(cNode, 't') ?? '';
        const vNode = child(cNode, 'v');
        const rawV = textOf(vNode);
        if (rawV && (cellType === '' || cellType === 'n')) {
          const n = Number(rawV);
          if (Number.isFinite(n)) numericValues.set(key, n);
        } else if (cellType === 'inlineStr') {
          stringValues.set(key, descendants(cNode, 't').map(textOf).join(''));
        }
      }
    }

    const conditionalOverrides = applyConditionalFormatting(
      sheetDoc,
      dxfs,
      theme,
      numericValues,
      stringValues,
    );

    // Embedded drawings (images + charts)
    const images: EmbeddedImage[] = [];
    const charts: EmbeddedChart[] = [];
    const drawingElem = child(sheetDoc, 'drawing');
    const drawingRelId = attr(drawingElem, 'id') ?? attr(drawingElem, 'r:id');
    if (drawingRelId) {
      const sheetRels = parseRelationships(await readText(getRelsPathForPart(sheetPath)));
      const dRel = sheetRels.get(drawingRelId);
      if (dRel) {
        const drawingPath = resolveOoxmlPath(sheetPath, dRel.target);
        const drawingXml = await readText(drawingPath);
        if (drawingXml) {
          const drawingRels = parseRelationships(await readText(getRelsPathForPart(drawingPath)));
          const drawingDoc = parseXml(drawingXml);

          for (const anchor of children(drawingDoc)) {
            if (anchor.localName !== 'twoCellAnchor' && anchor.localName !== 'oneCellAnchor') {
              continue;
            }
            const from = readAnchorMarker(child(anchor, 'from'));
            const leftPx =
              sumRange(0, from.col, colWidths, hiddenColsSet, defaultColWidthPx) + from.colOffPx;
            const topPx =
              sumRange(0, from.row, rowHeights, hiddenRowsSet, defaultRowHeightPx) + from.rowOffPx;

            let widthPx: number;
            let heightPx: number;
            if (anchor.localName === 'twoCellAnchor') {
              const to = readAnchorMarker(child(anchor, 'to'));
              const rightPx =
                sumRange(0, to.col, colWidths, hiddenColsSet, defaultColWidthPx) + to.colOffPx;
              const bottomPx =
                sumRange(0, to.row, rowHeights, hiddenRowsSet, defaultRowHeightPx) + to.rowOffPx;
              widthPx = Math.max(16, Math.round(rightPx - leftPx));
              heightPx = Math.max(16, Math.round(bottomPx - topPx));
            } else {
              const ext = child(anchor, 'ext');
              widthPx = Math.max(16, Math.round(emuToPx(numAttr(ext, 'cx', 9525 * 120))));
              heightPx = Math.max(16, Math.round(emuToPx(numAttr(ext, 'cy', 9525 * 80))));
            }

            // Image (<xdr:pic>)
            const pic = child(anchor, 'pic');
            if (pic) {
              const blip = descendants(pic, 'blip')[0];
              const embedId = attr(blip, 'embed') ?? attr(blip, 'r:embed');
              const mediaRel = embedId ? drawingRels.get(embedId) : undefined;
              if (mediaRel) {
                const mediaPath = resolveOoxmlPath(drawingPath, mediaRel.target);
                const mediaFile = zip.file(mediaPath);
                if (mediaFile) {
                  const mediaBytes = await mediaFile.async('uint8array');
                  const cNvPr = descendants(pic, 'cNvPr')[0];
                  images.push({
                    leftPx: Math.round(leftPx),
                    topPx: Math.round(topPx),
                    widthPx,
                    heightPx,
                    mimeType: inferMediaMimeType(mediaPath),
                    bytes: mediaBytes,
                    alt: attr(cNvPr, 'descr') ?? attr(cNvPr, 'name') ?? 'Embedded image',
                  });
                }
              }
            }

            // Chart (<xdr:graphicFrame> -> <c:chart r:id="..."/>)
            const chartRef = descendants(anchor, 'chart')[0];
            const chartRelId = attr(chartRef, 'id') ?? attr(chartRef, 'r:id');
            const chartRel = chartRelId ? drawingRels.get(chartRelId) : undefined;
            if (chartRel) {
              const chartPath = resolveOoxmlPath(drawingPath, chartRel.target);
              const chartXml = await readText(chartPath);
              if (chartXml) {
                const parsedChart = parseChartXml(chartXml, theme);
                if (parsedChart) {
                  charts.push({
                    ...parsedChart,
                    leftPx: Math.round(leftPx),
                    topPx: Math.round(topPx),
                    widthPx,
                    heightPx,
                  });
                }
              }
            }
          }
        }
      }
    }

    result.set(sheetName, {
      name: sheetName,
      styleTable,
      cellStyles,
      conditionalOverrides,
      colWidths,
      hiddenCols: Array.from(hiddenColsSet),
      rowHeights,
      hiddenRows: Array.from(hiddenRowsSet),
      defaultColWidthPx,
      defaultRowHeightPx,
      images,
      charts,
    });
  }

  return result;
}
