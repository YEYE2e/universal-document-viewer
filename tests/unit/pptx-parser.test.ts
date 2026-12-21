import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parsePptxArchive } from '../../src/renderers/pptx/parser.js';

const fixturesDir = resolve(import.meta.dirname, '../fixtures/files');

describe('parsePptxArchive', () => {
  it('parses 16:9 presentation with gradient bg, shapes, group, cropped image, merged table, and connectors', async () => {
    const bytes = new Uint8Array(readFileSync(resolve(fixturesDir, 'presentation.pptx')));
    const pres = await parsePptxArchive(bytes);

    expect(pres.widthPx).toBeCloseTo(1280, -1);
    expect(pres.heightPx).toBeCloseTo(720, -1);
    expect(pres.slides.length).toBe(4);

    // Slide 1: gradient bg + hero image + title text
    const s1 = pres.slides[0];
    expect(s1?.background.kind).toBe('gradient');
    expect(s1?.elements.some((e) => e.kind === 'image')).toBe(true);

    // Slide 2: rotated shape + group (<p:grpSp>)
    const s2 = pres.slides[1];
    expect(s2?.elements.some((e) => e.kind === 'shape' && Math.abs(e.rotationDeg - 12) < 0.5)).toBe(true);
    const grp = s2?.elements.find((e) => e.kind === 'group');
    expect(grp).toBeDefined();
    if (grp?.kind === 'group') {
      expect(grp.children.length).toBe(3);
    }

    // Slide 3: table with gridSpan=3 + cropped image
    const s3 = pres.slides[2];
    const tbl = s3?.elements.find((e) => e.kind === 'table');
    expect(tbl).toBeDefined();
    if (tbl?.kind === 'table') {
      expect(tbl.rows[0]?.[0]?.colSpan).toBe(3);
    }
    const pic = s3?.elements.find((e) => e.kind === 'image');
    expect(pic?.kind === 'image' ? pic.crop?.l : 0).toBeCloseTo(0.1, 2);

    // Slide 4: dark bg + connectors with arrowheads
    const s4 = pres.slides[3];
    expect(s4?.background.kind).toBe('solid');
    expect(s4?.background.color?.toUpperCase()).toBe('#0F172A');
    expect(s4?.elements.some((e) => e.kind === 'shape' && e.stroke?.tailEnd === 'triangle')).toBe(true);
  });
});
