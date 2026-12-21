import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { detectDocumentFormat, detectFormatHint } from '../../src/core/magic-bytes.js';

const fixturesDir = resolve(import.meta.dirname, '../fixtures/files');
const readFixture = (name: string): Uint8Array => new Uint8Array(readFileSync(resolve(fixturesDir, name)));

describe('detectDocumentFormat', () => {
  it('detects real binary PDF via magic bytes', () => {
    const res = detectDocumentFormat(readFixture('sample.pdf'), 'sample.pdf');
    expect(res.format).toBe('pdf');
    expect(res.category).toBe('pdf');
    expect(res.detectedBy).toBe('magic-bytes');
    expect(res.mismatchWarning).toBeUndefined();
  });

  it('detects spoofed extension (PDF disguised as .txt)', () => {
    const res = detectDocumentFormat(readFixture('spoofed.txt'), 'spoofed.txt', 'text/plain');
    expect(res.format).toBe('pdf');
    expect(res.detectedBy).toBe('magic-bytes');
    expect(res.mismatchWarning).toBeDefined();
  });

  it('detects DOCX and PPTX via ZIP structure', () => {
    const docx = detectDocumentFormat(readFixture('sample.docx'), 'sample.docx');
    expect(docx.format).toBe('docx');
    expect(docx.detectedBy).toBe('zip-structure');

    const pptx = detectDocumentFormat(readFixture('sample.pptx'), 'sample.pptx');
    expect(pptx.format).toBe('pptx');
    expect(pptx.category).toBe('presentation');

    const odp = detectDocumentFormat(readFixture('sample.odp'), 'sample.odp');
    expect(odp.format).toBe('odp');
    expect(odp.category).toBe('convertible');
  });

  it('detects XLSX and XLS spreadsheets', () => {
    expect(detectDocumentFormat(readFixture('sample.xlsx'), 'sample.xlsx').format).toBe('xlsx');
    expect(detectDocumentFormat(readFixture('sample.xls'), 'sample.xls').format).toBe('xls');
  });

  it('detects PNG, GIF, BMP, WAV via magic bytes', () => {
    expect(detectDocumentFormat(readFixture('sample.png'), 'x.bin').format).toBe('png');
    expect(detectDocumentFormat(readFixture('sample.gif'), 'x.bin').format).toBe('gif');
    expect(detectDocumentFormat(readFixture('sample.bmp'), 'x.bin').format).toBe('bmp');
    expect(detectDocumentFormat(readFixture('sample.wav'), 'x.bin').format).toBe('wav');
  });

  it('detects SVG even when declared as .txt', () => {
    const res = detectDocumentFormat(readFixture('clean.svg'), 'fake.txt', 'text/plain');
    expect(res.format).toBe('svg');
    expect(res.detectedBy).toBe('text-heuristic');
  });

  it('detects JSON and XML heuristics without extension', () => {
    expect(detectDocumentFormat(readFixture('sample.json')).format).toBe('json');
    expect(detectDocumentFormat(readFixture('sample.xml')).format).toBe('xml');
  });

  it('returns unknown for unrecognized binary bytes and extension', () => {
    expect(detectDocumentFormat(readFixture('unsupported.xyz'), 'unsupported.xyz').format).toBe('unknown');
  });

  it('detects format hints from filename or MIME type', () => {
    expect(detectFormatHint('report.docx')).toBe('docx');
    expect(detectFormatHint(undefined, 'application/pdf')).toBe('pdf');
    expect(detectFormatHint('archive.unknown')).toBe('unknown');
  });
});
