import type { EmbeddedChart } from './ooxml-xlsx.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

/**
 * Renders an embedded Excel chart as a crisp, lightweight native SVG element
 * without pulling heavy charting dependencies (e.g., ECharts / Chart.js).
 */
export function renderEmbeddedChartSvg(chart: EmbeddedChart): SVGSVGElement {
  const w = Math.max(180, chart.widthPx);
  const h = Math.max(120, chart.heightPx);
  const svg = svgEl('svg', {
    viewBox: `0 0 ${w} ${h}`,
    width: w,
    height: h,
    role: 'img',
    'aria-label': chart.title || 'Spreadsheet chart',
    class: 'udv-sheet-chart-svg',
  });

  // White paper background with subtle border
  svg.append(
    svgEl('rect', {
      x: 0.5,
      y: 0.5,
      width: w - 1,
      height: h - 1,
      rx: 4,
      fill: '#ffffff',
      stroke: '#cbd5e1',
    }),
  );

  let topPad = 18;
  if (chart.title) {
    const title = svgEl('text', {
      x: w / 2,
      y: 22,
      'text-anchor': 'middle',
      fill: '#0f172a',
      'font-size': 13,
      'font-weight': 600,
      'font-family': 'system-ui, sans-serif',
    });
    title.textContent = chart.title;
    svg.append(title);
    topPad = 36;
  }

  const bottomPad = chart.series.length > 1 ? 48 : 30;
  const leftPad = 56;
  const rightPad = 18;
  const plotW = Math.max(40, w - leftPad - rightPad);
  const plotH = Math.max(40, h - topPad - bottomPad);

  if (chart.type === 'pie') {
    const ser = chart.series[0];
    if (!ser) return svg;
    const total = ser.values.reduce((a, b) => a + Math.max(0, b), 0) || 1;
    const cx = w / 2;
    const cy = topPad + plotH / 2;
    const r = Math.max(20, Math.min(plotW, plotH) / 2 - 8);
    const palette = ['#4472C4', '#ED7D31', '#A5A5A5', '#FFC000', '#5B9BD5', '#70AD47'];
    let angle = -Math.PI / 2;
    ser.values.forEach((val, idx) => {
      const slice = (Math.max(0, val) / total) * Math.PI * 2;
      if (slice <= 0) return;
      const x1 = cx + r * Math.cos(angle);
      const y1 = cy + r * Math.sin(angle);
      angle += slice;
      const x2 = cx + r * Math.cos(angle);
      const y2 = cy + r * Math.sin(angle);
      const large = slice > Math.PI ? 1 : 0;
      svg.append(
        svgEl('path', {
          d: `M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`,
          fill: palette[idx % palette.length] ?? ser.color,
          stroke: '#ffffff',
          'stroke-width': 1,
        }),
      );
    });
    return svg;
  }

  const allVals = chart.series.flatMap((s) => s.values);
  const rawMax = Math.max(1, ...allVals);
  const rawMin = Math.min(0, ...allVals);
  const rawStep = (rawMax - rawMin || 1) / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  const niceNorm = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  const step = niceNorm * mag;
  const minVal = Math.floor(rawMin / step) * step;
  const maxVal = Math.ceil(rawMax / step) * step;
  const range = maxVal - minVal || 1;
  const catCount = Math.max(1, chart.categories.length, ...chart.series.map((s) => s.values.length));

  // Gridlines + Y-axis labels
  const tickCount = Math.max(1, Math.round((maxVal - minVal) / step));
  for (let i = 0; i <= tickCount; i++) {
    const frac = i / tickCount;
    const y = topPad + plotH - frac * plotH;
    const labelVal = minVal + i * step;
    svg.append(
      svgEl('line', {
        x1: leftPad,
        y1: y,
        x2: leftPad + plotW,
        y2: y,
        stroke: i === 0 ? '#94a3b8' : '#e2e8f0',
        'stroke-width': 1,
      }),
    );
    const lbl = svgEl('text', {
      x: leftPad - 6,
      y: y + 3,
      'text-anchor': 'end',
      fill: '#475569',
      'font-size': 10,
      'font-family': 'system-ui, sans-serif',
    });
    lbl.textContent = Number.isInteger(labelVal)
      ? labelVal.toLocaleString('en-US')
      : labelVal.toLocaleString('en-US', { maximumFractionDigits: 1 });
    svg.append(lbl);
  }

  const yOf = (v: number): number => topPad + plotH - ((v - minVal) / range) * plotH;
  const zeroY = yOf(0);
  const groupW = plotW / catCount;

  if (chart.type === 'column' || chart.type === 'bar') {
    const serCount = Math.max(1, chart.series.length);
    const barW = Math.max(4, (groupW * 0.72) / serCount);
    chart.series.forEach((ser, sIdx) => {
      for (let i = 0; i < catCount; i++) {
        const val = ser.values[i] ?? 0;
        const x = leftPad + i * groupW + groupW * 0.14 + sIdx * barW;
        const y = val >= 0 ? yOf(val) : zeroY;
        const bh = Math.max(1, Math.abs(yOf(val) - zeroY));
        svg.append(
          svgEl('rect', {
            x: x.toFixed(1),
            y: y.toFixed(1),
            width: Math.max(2, barW - 2).toFixed(1),
            height: bh.toFixed(1),
            fill: ser.color,
            rx: 1,
          }),
        );
      }
    });
  } else {
    // line / area
    chart.series.forEach((ser) => {
      const pts = ser.values.map((val, i) => ({
        x: leftPad + (i + 0.5) * groupW,
        y: yOf(val),
      }));
      if (pts.length === 0) return;
      const lineD = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
      if (chart.type === 'area') {
        const first = pts[0];
        const last = pts[pts.length - 1];
        if (first && last) {
          svg.append(
            svgEl('path', {
              d: `${lineD} L ${last.x.toFixed(1)} ${zeroY.toFixed(1)} L ${first.x.toFixed(1)} ${zeroY.toFixed(1)} Z`,
              fill: ser.color,
              opacity: 0.22,
            }),
          );
        }
      }
      svg.append(
        svgEl('path', {
          d: lineD,
          fill: 'none',
          stroke: ser.color,
          'stroke-width': 2,
        }),
      );
      for (const p of pts) {
        svg.append(svgEl('circle', { cx: p.x, cy: p.y, r: 3, fill: ser.color }));
      }
    });
  }

  // X-axis categories
  for (let i = 0; i < catCount; i++) {
    const label = chart.categories[i];
    if (!label) continue;
    const t = svgEl('text', {
      x: leftPad + (i + 0.5) * groupW,
      y: topPad + plotH + 14,
      'text-anchor': 'middle',
      fill: '#475569',
      'font-size': 10,
      'font-family': 'system-ui, sans-serif',
    });
    t.textContent = label.length > 14 ? `${label.slice(0, 12)}…` : label;
    svg.append(t);
  }

  // Legend
  if (chart.series.length > 1) {
    let lx = leftPad;
    const ly = h - 12;
    for (const ser of chart.series) {
      svg.append(svgEl('rect', { x: lx, y: ly - 8, width: 9, height: 9, fill: ser.color, rx: 1 }));
      const txt = svgEl('text', {
        x: lx + 13,
        y: ly,
        fill: '#334155',
        'font-size': 10,
        'font-family': 'system-ui, sans-serif',
      });
      txt.textContent = ser.name;
      svg.append(txt);
      lx += 24 + ser.name.length * 6;
    }
  }

  return svg;
}
