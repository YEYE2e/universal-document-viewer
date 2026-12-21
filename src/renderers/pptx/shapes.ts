/**
 * Generates normalized SVG shape markup in a `0 0 w h` coordinate box
 * for common ECMA-376 DrawingML `<a:prstGeom prst="...">` presets.
 */

export interface ShapeStyleAttrs {
  fill: string;
  fillOpacity?: number;
  stroke: string;
  strokeWidth: number;
  strokeDasharray?: string;
  strokeLinecap?: 'butt' | 'round' | 'square';
  strokeLinejoin?: 'miter' | 'round' | 'bevel';
  markerStart?: string;
  markerEnd?: string;
}

function regularPolygonPath(w: number, h: number, sides: number, startAngleDeg = -90): string {
  const cx = w / 2;
  const cy = h / 2;
  const rx = w / 2;
  const ry = h / 2;
  const pts: string[] = [];
  for (let i = 0; i < sides; i++) {
    const rad = ((startAngleDeg + (360 / sides) * i) * Math.PI) / 180;
    const x = cx + rx * Math.cos(rad);
    const y = cy + ry * Math.sin(rad);
    pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`);
  }
  return `${pts.join(' ')} Z`;
}

function starPath(w: number, h: number, points: number, innerRatio = 0.4): string {
  const cx = w / 2;
  const cy = h / 2;
  const rx = w / 2;
  const ry = h / 2;
  const pts: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const ratio = i % 2 === 0 ? 1 : innerRatio;
    const rad = ((-90 + (180 / points) * i) * Math.PI) / 180;
    const x = cx + rx * ratio * Math.cos(rad);
    const y = cy + ry * ratio * Math.sin(rad);
    pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`);
  }
  return `${pts.join(' ')} Z`;
}

/**
 * Returns an SVG path `d` attribute for a given preset geometry name and dimensions.
 * Returns `null` for `line` / `straightConnector1` or unknown presets handled separately.
 */
export function buildPresetGeometryPath(
  preset: string,
  w: number,
  h: number,
  adjustRatio?: number,
): string {
  const aw = Math.max(1, w);
  const ah = Math.max(1, h);
  const m = Math.min(aw, ah);

  switch (preset) {
    case 'roundRect': {
      const r = Math.max(0, Math.min(m / 2, m * (adjustRatio ?? 0.16)));
      return `M${r},0 H${aw - r} A${r},${r} 0 0 1 ${aw},${r} V${ah - r} A${r},${r} 0 0 1 ${aw - r},${ah} H${r} A${r},${r} 0 0 1 0,${ah - r} V${r} A${r},${r} 0 0 1 ${r},0 Z`;
    }
    case 'ellipse': {
      const rx = aw / 2;
      const ry = ah / 2;
      return `M${rx},0 A${rx},${ry} 0 1 0 ${rx},${ah} A${rx},${ry} 0 1 0 ${rx},0 Z`;
    }
    case 'triangle': {
      const topX = aw * (adjustRatio ?? 0.5);
      return `M${topX.toFixed(2)},0 L${aw},${ah} L0,${ah} Z`;
    }
    case 'rtTriangle':
      return `M0,0 L${aw},${ah} L0,${ah} Z`;
    case 'diamond':
      return `M${(aw / 2).toFixed(2)},0 L${aw},${(ah / 2).toFixed(2)} L${(aw / 2).toFixed(2)},${ah} L0,${(ah / 2).toFixed(2)} Z`;
    case 'parallelogram': {
      const off = m * (adjustRatio ?? 0.25);
      return `M${off.toFixed(2)},0 H${aw} L${(aw - off).toFixed(2)},${ah} H0 Z`;
    }
    case 'trapezoid': {
      const off = m * (adjustRatio ?? 0.22);
      return `M${off.toFixed(2)},0 H${(aw - off).toFixed(2)} L${aw},${ah} H0 Z`;
    }
    case 'pentagon':
    case 'homePlate':
      return `M0,0 H${(aw * 0.72).toFixed(2)} L${aw},${(ah / 2).toFixed(2)} L${(aw * 0.72).toFixed(2)},${ah} H0 Z`;
    case 'hexagon':
      return regularPolygonPath(aw, ah, 6, 0);
    case 'octagon':
      return regularPolygonPath(aw, ah, 8, 22.5);
    case 'star5':
      return starPath(aw, ah, 5, 0.382);
    case 'rightArrow': {
      const bodyTop = ah * 0.25;
      const bodyBot = ah * 0.75;
      const headStart = Math.max(0, aw - ah * 0.5);
      return `M0,${bodyTop.toFixed(2)} H${headStart.toFixed(2)} V0 L${aw},${(ah / 2).toFixed(2)} L${headStart.toFixed(2)},${ah} V${bodyBot.toFixed(2)} H0 Z`;
    }
    case 'leftArrow': {
      const bodyTop = ah * 0.25;
      const bodyBot = ah * 0.75;
      const headEnd = Math.min(aw, ah * 0.5);
      return `M${aw},${bodyTop.toFixed(2)} H${headEnd.toFixed(2)} V0 L0,${(ah / 2).toFixed(2)} L${headEnd.toFixed(2)},${ah} V${bodyBot.toFixed(2)} H${aw} Z`;
    }
    case 'upArrow': {
      const bodyL = aw * 0.25;
      const bodyR = aw * 0.75;
      const headEnd = Math.min(ah, aw * 0.5);
      return `M${bodyL.toFixed(2)},${ah} V${headEnd.toFixed(2)} H0 L${(aw / 2).toFixed(2)},0 L${aw},${headEnd.toFixed(2)} H${bodyR.toFixed(2)} V${ah} Z`;
    }
    case 'downArrow': {
      const bodyL = aw * 0.25;
      const bodyR = aw * 0.75;
      const headStart = Math.max(0, ah - aw * 0.5);
      return `M${bodyL.toFixed(2)},0 V${headStart.toFixed(2)} H0 L${(aw / 2).toFixed(2)},${ah} L${aw},${headStart.toFixed(2)} H${bodyR.toFixed(2)} V0 Z`;
    }
    case 'chevron': {
      const tip = Math.min(aw * 0.45, ah * 0.45);
      return `M0,0 H${(aw - tip).toFixed(2)} L${aw},${(ah / 2).toFixed(2)} L${(aw - tip).toFixed(2)},${ah} H0 L${tip.toFixed(2)},${(ah / 2).toFixed(2)} Z`;
    }
    case 'plus': {
      const t = Math.min(aw, ah) * 0.3;
      const x1 = (aw - t) / 2;
      const x2 = (aw + t) / 2;
      const y1 = (ah - t) / 2;
      const y2 = (ah + t) / 2;
      return `M${x1},0 H${x2} V${y1} H${aw} V${y2} H${x2} V${ah} H${x1} V${y2} H0 V${y1} H${x1} Z`;
    }
    case 'line':
    case 'straightConnector1':
      return `M0,0 L${aw},${ah}`;
    case 'rect':
    default:
      return `M0,0 H${aw} V${ah} H0 Z`;
  }
}

export function isLineGeometry(preset: string): boolean {
  return preset === 'line' || preset === 'straightConnector1';
}

export function cssDashArray(prstDash: string | undefined, strokeWidth: number): string | undefined {
  if (!prstDash || prstDash === 'solid') return undefined;
  const sw = Math.max(1, strokeWidth);
  switch (prstDash) {
    case 'dot':
    case 'sysDot':
      return `${sw} ${sw * 2}`;
    case 'dash':
    case 'sysDash':
      return `${sw * 4} ${sw * 2.5}`;
    case 'lgDash':
      return `${sw * 7} ${sw * 3}`;
    case 'dashDot':
    case 'sysDashDot':
      return `${sw * 4} ${sw * 2} ${sw} ${sw * 2}`;
    case 'lgDashDot':
      return `${sw * 7} ${sw * 2} ${sw} ${sw * 2}`;
    case 'lgDashDotDot':
      return `${sw * 7} ${sw * 2} ${sw} ${sw * 2} ${sw} ${sw * 2}`;
    default:
      return undefined;
  }
}

export function presetClipPathCss(preset: string | undefined): string | undefined {
  if (!preset || preset === 'rect') return undefined;
  switch (preset) {
    case 'ellipse':
      return 'ellipse(50% 50% at 50% 50%)';
    case 'roundRect':
      return 'inset(0 round 12%)';
    case 'diamond':
      return 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)';
    case 'triangle':
      return 'polygon(50% 0%, 100% 100%, 0% 100%)';
    default:
      return undefined;
  }
}
