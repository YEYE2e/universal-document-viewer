import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseXlsxVisualData } from '../../src/renderers/spreadsheet/ooxml-xlsx.js';

const fixturesDir = resolve(import.meta.dirname, '../fixtures/files');

describe('parseXlsxVisualData', () => {
  it('extracts styles, theme colors, tints, indexed colors, hidden rows/cols, conditional formatting, images, and charts', async () => {
    const bytes = new Uint8Array(readFileSync(resolve(fixturesDir, 'excel-styled.xlsx')));
    const visuals = await parseXlsxVisualData(bytes);

    const dashboard = visuals.get('Dashboard');
    expect(dashboard).toBeDefined();
    if (!dashboard) return;

    const styleAt = (r: number, c: number) => {
      const idx = dashboard.cellStyles[`${r}:${c}`];
      return idx !== undefined ? dashboard.styleTable[idx] : undefined;
    };

    // Title cell A1 has dark navy theme fill, bold white font
    const titleStyle = styleAt(0, 0);
    expect(titleStyle?.bold).toBe(true);
    expect(titleStyle?.fontColor?.toUpperCase()).toBe('#FFFFFF');
    expect(titleStyle?.bgColor?.toUpperCase()).toBe('#1E3A5F');
    expect(titleStyle?.fontSizePt).toBe(16);

    // Indexed color #42 cell
    const idxStyle = styleAt(9, 1);
    expect(idxStyle?.bgColor?.toUpperCase()).toBe('#CCFFCC');

    // Theme tint cell A10
    const tintStyle = styleAt(9, 0);
    expect(tintStyle?.bgColor).toBeDefined();
    expect(tintStyle?.bgColor?.toUpperCase()).not.toBe('#2563EB');

    // Hidden row 8 (0-based 7) and hidden column F (0-based 5)
    expect(dashboard.hiddenRows).toContain(7);
    expect(dashboard.hiddenCols).toContain(5);

    // Column width & row height extracted
    expect((dashboard.colWidths[0] ?? 0)).toBeGreaterThan(150);
    expect((dashboard.rowHeights[0] ?? 0)).toBeGreaterThan(36);

    // Conditional formatting dataBars/cellIs parsed
    expect(Object.keys(dashboard.conditionalOverrides).length).toBeGreaterThan(0);

    // Embedded PNG logo & bar chart extracted
    expect(dashboard.images.length).toBe(1);
    expect(dashboard.images[0]?.mimeType).toBe('image/png');
    expect(dashboard.charts.length).toBe(1);
    expect(dashboard.charts[0]?.title).toContain('Q1 vs Q2');
    expect(dashboard.charts[0]?.series.length).toBe(2);
  });
});
