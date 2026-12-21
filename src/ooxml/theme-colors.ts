import { attr, child, children, numAttr, parseXml, type XmlNode } from './xml-parser.js';

/**
 * Standard ECMA-376 Excel indexed color palette (indices 0..65).
 */
export const EXCEL_INDEXED_COLORS: readonly string[] = [
  '000000', 'FFFFFF', 'FF0000', '00FF00', '0000FF', 'FFFF00', 'FF00FF', '00FFFF',
  '000000', 'FFFFFF', 'FF0000', '00FF00', '0000FF', 'FFFF00', 'FF00FF', '00FFFF',
  '800000', '008000', '000080', '808000', '800080', '008080', 'C0C0C0', '808080',
  '9999FF', '993366', 'FFFFCC', 'CCFFFF', '660066', 'FF8080', '0066CC', 'CCCCFF',
  '000080', 'FF00FF', 'FFFF00', '00FFFF', '800080', '800000', '008080', '0000FF',
  '00CCFF', 'CCFFFF', 'CCFFCC', 'FFFF99', '99CCFF', 'FF99CC', 'CC99FF', 'FFCC99',
  '3366FF', '33CCCC', '99CC00', 'FFCC00', 'FF9900', 'FF6600', '666699', '969696',
  '003366', '339966', '003300', '333300', '993300', '993366', '333399', '333333',
  '000000', 'FFFFFF',
];

const DRAWING_PRESET_COLORS: Readonly<Record<string, string>> = {
  black: '000000',
  white: 'FFFFFF',
  red: 'FF0000',
  green: '008000',
  lime: '00FF00',
  blue: '0000FF',
  yellow: 'FFFF00',
  cyan: '00FFFF',
  aqua: '00FFFF',
  magenta: 'FF00FF',
  fuchsia: 'FF00FF',
  silver: 'C0C0C0',
  gray: '808080',
  grey: '808080',
  maroon: '800000',
  olive: '808000',
  purple: '800080',
  teal: '008080',
  navy: '000080',
  orange: 'FFA500',
  gold: 'FFD700',
  darkBlue: '00008B',
  darkGreen: '006400',
  darkRed: '8B0000',
  darkGray: 'A9A9A9',
  lightGray: 'D3D3D3',
  steelBlue: '4682B4',
  slateGray: '708090',
};

export interface OoxmlTheme {
  colors: Record<string, string>;
  /** Indexed 0..11 following SpreadsheetML convention: lt1, dk1, lt2, dk2, accent1..6, hlink, folHlink */
  indexedThemeColors: string[];
  majorFont: string;
  minorFont: string;
}

export const DEFAULT_OFFICE_THEME: OoxmlTheme = {
  colors: {
    dk1: '000000',
    lt1: 'FFFFFF',
    dk2: '44546A',
    lt2: 'E7E6E6',
    accent1: '4472C4',
    accent2: 'ED7D31',
    accent3: 'A5A5A5',
    accent4: 'FFC000',
    accent5: '5B9BD5',
    accent6: '70AD47',
    hlink: '0563C1',
    folHlink: '954F72',
  },
  indexedThemeColors: [
    'FFFFFF', '000000', 'E7E6E6', '44546A',
    '4472C4', 'ED7D31', 'A5A5A5', 'FFC000',
    '5B9BD5', '70AD47', '0563C1', '954F72',
  ],
  majorFont: 'Calibri Light',
  minorFont: 'Calibri',
};

function extractColorFromSchemeChild(node: XmlNode | undefined): string | undefined {
  if (!node) return undefined;
  const srgb = child(node, 'srgbClr');
  if (srgb) return attr(srgb, 'val')?.replace('#', '').toUpperCase();
  const sys = child(node, 'sysClr');
  if (sys) return (attr(sys, 'lastClr') ?? attr(sys, 'val'))?.replace('#', '').toUpperCase();
  return undefined;
}

export function parseThemeXml(xml: string | null | undefined): OoxmlTheme {
  if (!xml) return DEFAULT_OFFICE_THEME;
  const doc = parseXml(xml);
  const themeElements = child(doc, 'themeElements') ?? doc;
  const clrScheme = child(themeElements, 'clrScheme');
  const fontScheme = child(themeElements, 'fontScheme');

  const colors: Record<string, string> = { ...DEFAULT_OFFICE_THEME.colors };
  if (clrScheme) {
    for (const key of Object.keys(DEFAULT_OFFICE_THEME.colors)) {
      const hex = extractColorFromSchemeChild(child(clrScheme, key));
      if (hex && /^[0-9A-F]{6}$/.test(hex)) {
        colors[key] = hex;
      }
    }
  }

  const indexedThemeColors = [
    colors['lt1'] ?? 'FFFFFF',
    colors['dk1'] ?? '000000',
    colors['lt2'] ?? 'E7E6E6',
    colors['dk2'] ?? '44546A',
    colors['accent1'] ?? '4472C4',
    colors['accent2'] ?? 'ED7D31',
    colors['accent3'] ?? 'A5A5A5',
    colors['accent4'] ?? 'FFC000',
    colors['accent5'] ?? '5B9BD5',
    colors['accent6'] ?? '70AD47',
    colors['hlink'] ?? '0563C1',
    colors['folHlink'] ?? '954F72',
  ];

  const majorFont = attr(child(child(fontScheme, 'majorFont'), 'latin'), 'typeface') || 'Calibri Light';
  const minorFont = attr(child(child(fontScheme, 'minorFont'), 'latin'), 'typeface') || 'Calibri';

  return { colors, indexedThemeColors, majorFont, minorFont };
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').slice(-6);
  const r = Number.parseInt(clean.slice(0, 2), 16) || 0;
  const g = Number.parseInt(clean.slice(2, 4), 16) || 0;
  const b = Number.parseInt(clean.slice(4, 6), 16) || 0;
  return [r, g, b];
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    clampByte(r).toString(16).padStart(2, '0') +
    clampByte(g).toString(16).padStart(2, '0') +
    clampByte(b).toString(16).padStart(2, '0')
  ).toUpperCase();
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
  else if (max === gn) h = ((bn - rn) / d + 2) / 6;
  else h = ((rn - gn) / d + 4) / 6;
  return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const v = clampByte(l * 255);
    return [v, v, v];
  }
  const hue2rgb = (p: number, q: number, tInput: number): number => {
    let t = tInput;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    clampByte(hue2rgb(p, q, h + 1 / 3) * 255),
    clampByte(hue2rgb(p, q, h) * 255),
    clampByte(hue2rgb(p, q, h - 1 / 3) * 255),
  ];
}

/**
 * Applies ECMA-376 SpreadsheetML tint (-1.0 to +1.0) in HSL luminance space.
 */
export function applyExcelTint(hex: string, tint: number): string {
  if (!tint || !Number.isFinite(tint)) return `#${hex.replace('#', '').slice(-6)}`;
  const [r, g, b] = hexToRgb(hex);
  const [h, s, l] = rgbToHsl(r, g, b);
  const newL = tint < 0 ? l * (1 + tint) : l * (1 - tint) + tint;
  const [nr, ng, nb] = hslToRgb(h, s, Math.max(0, Math.min(1, newL)));
  return `#${rgbToHex(nr, ng, nb)}`;
}

/**
 * Resolves a SpreadsheetML `<color>` element (`rgb`, `theme`, `indexed`, `tint`).
 */
export function resolveSpreadsheetColor(
  node: XmlNode | undefined,
  theme: OoxmlTheme,
): string | undefined {
  if (!node) return undefined;
  const rgb = attr(node, 'rgb');
  const tintStr = attr(node, 'tint');
  const tint = tintStr !== undefined ? Number(tintStr) : 0;

  let baseHex: string | undefined;
  if (rgb) {
    const clean = rgb.replace('#', '').toUpperCase();
    baseHex = clean.length === 8 ? clean.slice(2) : clean;
  } else {
    const themeAttr = attr(node, 'theme');
    if (themeAttr !== undefined) {
      const idx = Number.parseInt(themeAttr, 10);
      baseHex = theme.indexedThemeColors[idx];
    } else {
      const indexedAttr = attr(node, 'indexed');
      if (indexedAttr !== undefined) {
        const idx = Number.parseInt(indexedAttr, 10);
        if (idx >= 0 && idx < EXCEL_INDEXED_COLORS.length) {
          baseHex = EXCEL_INDEXED_COLORS[idx];
        }
      }
    }
  }

  if (!baseHex) return undefined;
  if (tint !== 0) {
    return applyExcelTint(baseHex, tint);
  }
  return `#${baseHex}`;
}

export function normalizeHexArgb(argb: string | undefined): { hex: string; alpha: number } | undefined {
  if (!argb) return undefined;
  const clean = argb.replace('#', '').toUpperCase();
  if (clean.length === 8) {
    const alpha = (Number.parseInt(clean.slice(0, 2), 16) || 255) / 255;
    return { hex: clean.slice(2), alpha };
  }
  if (clean.length === 6) {
    return { hex: clean, alpha: 1 };
  }
  return undefined;
}

/**
 * Resolves a DrawingML color container node (`<a:solidFill>`, `<a:gs>`, `<a:ln>`, etc.)
 * supporting `srgbClr`, `schemeClr`, `sysClr`, `prstClr`, and `lumMod`/`lumOff`/`tint`/`shade`/`satMod`/`alpha`.
 */
export function resolveDrawingColor(
  container: XmlNode | undefined,
  theme: OoxmlTheme,
  clrMap?: Readonly<Record<string, string>>,
): string | undefined {
  if (!container) return undefined;
  const srgb = child(container, 'srgbClr');
  const scheme = child(container, 'schemeClr');
  const sys = child(container, 'sysClr');
  const prst = child(container, 'prstClr');
  const colorNode = srgb ?? scheme ?? sys ?? prst;
  if (!colorNode) return undefined;

  let baseHex: string | undefined;
  if (srgb) {
    baseHex = attr(srgb, 'val')?.replace('#', '').toUpperCase();
  } else if (scheme) {
    const rawKey = attr(scheme, 'val') ?? '';
    const mappedKey = clrMap?.[rawKey] ?? rawKey;
    const defaultAlias: Record<string, string> = {
      bg1: 'lt1',
      tx1: 'dk1',
      bg2: 'lt2',
      tx2: 'dk2',
    };
    const finalKey = defaultAlias[mappedKey] ?? mappedKey;
    baseHex = theme.colors[finalKey] ?? theme.colors[rawKey];
  } else if (sys) {
    baseHex = (attr(sys, 'lastClr') ?? attr(sys, 'val'))?.replace('#', '').toUpperCase();
  } else if (prst) {
    const name = attr(prst, 'val') ?? '';
    baseHex = DRAWING_PRESET_COLORS[name];
  }

  if (!baseHex || !/^[0-9A-F]{6}$/.test(baseHex)) return undefined;

  let [r, g, b] = hexToRgb(baseHex);
  let alpha = 1;

  for (const mod of children(colorNode)) {
    const val = numAttr(mod, 'val', 0) / 100000;
    switch (mod.localName) {
      case 'alpha':
        alpha = Math.max(0, Math.min(1, val));
        break;
      case 'tint':
        r = clampByte(r + (255 - r) * (1 - val));
        g = clampByte(g + (255 - g) * (1 - val));
        b = clampByte(b + (255 - b) * (1 - val));
        break;
      case 'shade':
        r = clampByte(r * val);
        g = clampByte(g * val);
        b = clampByte(b * val);
        break;
      case 'lumMod': {
        const [h, s, l] = rgbToHsl(r, g, b);
        [r, g, b] = hslToRgb(h, s, Math.max(0, Math.min(1, l * val)));
        break;
      }
      case 'lumOff': {
        const [h, s, l] = rgbToHsl(r, g, b);
        [r, g, b] = hslToRgb(h, s, Math.max(0, Math.min(1, l + val)));
        break;
      }
      case 'satMod': {
        const [h, s, l] = rgbToHsl(r, g, b);
        [r, g, b] = hslToRgb(h, Math.max(0, Math.min(1, s * val)), l);
        break;
      }
    }
  }

  if (alpha < 0.999) {
    return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
  }
  return `#${rgbToHex(r, g, b)}`;
}

/**
 * Resolves font references such as `+mj-lt` / `+mn-lt` against the active theme.
 */
export function resolveThemeFont(typeface: string | undefined, theme: OoxmlTheme): string | undefined {
  if (!typeface) return undefined;
  if (typeface.startsWith('+mj')) return theme.majorFont;
  if (typeface.startsWith('+mn')) return theme.minorFont;
  return typeface;
}
