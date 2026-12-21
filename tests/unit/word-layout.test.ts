import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { extractWordLayoutInfo } from '../../src/renderers/word/ooxml-layout-fix.js';

const fixturesDir = resolve(import.meta.dirname, '../fixtures/files');

describe('extractWordLayoutInfo', () => {
  it('extracts A4 paper dimensions, floating anchors, wrapSquare, behindDoc, crop srcRect, and rotation', async () => {
    const bytes = new Uint8Array(readFileSync(resolve(fixturesDir, 'word-layout.docx')));
    const info = await extractWordLayoutInfo(bytes);

    expect(info.sections.length).toBeGreaterThanOrEqual(1);
    // A4 portrait: 11906 twips = ~794 px, 16838 twips = ~1123 px
    expect(info.sections[0]?.widthPx).toBeCloseTo(794, 0);
    expect(info.sections[0]?.heightPx).toBeCloseTo(1123, 0);

    expect(
      info.bodyDrawings.some((d) => d.isAnchor && d.behindDoc && d.wrapType === 'none'),
    ).toBe(true);
    expect(
      info.bodyDrawings.some(
        (d) => d.isAnchor && d.wrapType === 'square' && d.posH.align === 'right',
      ),
    ).toBe(true);
    expect(
      info.bodyDrawings.some(
        (d) =>
          Math.abs(d.rotDeg - 12) < 0.5 &&
          d.srcRect !== null &&
          Math.abs(d.srcRect.l - 0.2) < 0.02,
      ),
    ).toBe(true);
    expect(info.headerDrawings.length).toBeGreaterThanOrEqual(1);
  });
});
