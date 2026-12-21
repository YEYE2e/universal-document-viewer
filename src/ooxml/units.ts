/**
 * ECMA-376 OOXML unit conversion helpers at standard 96 DPI CSS reference pixels.
 */

export const EMU_PER_PX = 9525;
export const EMU_PER_PT = 12700;
export const EMU_PER_INCH = 914400;
export const TWIPS_PER_PX = 15;
export const TWIPS_PER_PT = 20;

export function emuToPx(emu: number): number {
  return emu / EMU_PER_PX;
}

export function emuToPt(emu: number): number {
  return emu / EMU_PER_PT;
}

export function twipsToPx(twips: number): number {
  return twips / TWIPS_PER_PX;
}

export function ptToPx(pt: number): number {
  return pt * (96 / 72);
}

export function hundredthPtToPt(val: number): number {
  return val / 100;
}

export function angleToDeg(rot: number): number {
  return rot / 60000;
}

/**
 * Converts Excel column width (in default character units) to CSS pixels.
 * Follows the ECMA-376 / Excel MDW=7 formula.
 */
export function excelColWidthToPx(widthChars: number): number {
  if (!Number.isFinite(widthChars) || widthChars <= 0) return 0;
  return Math.max(8, Math.round(widthChars * 7 + 12));
}
