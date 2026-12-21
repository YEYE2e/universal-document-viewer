import { tryListZipEntries } from '../security/zip-guard.js';
import type {
  DocumentCategory,
  DocumentDetectionResult,
  DocumentFormat,
} from '../types/index.js';

export const FORMAT_CATEGORIES: Readonly<Record<DocumentFormat, DocumentCategory>> = {
  pdf: 'pdf',
  docx: 'word',
  xlsx: 'spreadsheet',
  xls: 'spreadsheet',
  csv: 'spreadsheet',
  png: 'image',
  jpeg: 'image',
  webp: 'image',
  gif: 'image',
  bmp: 'image',
  svg: 'image',
  txt: 'text',
  json: 'text',
  xml: 'text',
  log: 'text',
  markdown: 'text',
  mp4: 'media',
  webm: 'media',
  mp3: 'media',
  wav: 'media',
  pptx: 'presentation',
  ppt: 'convertible',
  doc: 'convertible',
  odt: 'convertible',
  ods: 'convertible',
  odp: 'convertible',
  unknown: 'unknown',
};

export const FORMAT_MIME_TYPES: Readonly<Record<DocumentFormat, string>> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  csv: 'text/csv',
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  txt: 'text/plain',
  json: 'application/json',
  xml: 'application/xml',
  log: 'text/plain',
  markdown: 'text/markdown',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  ppt: 'application/vnd.ms-powerpoint',
  doc: 'application/msword',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  odp: 'application/vnd.oasis.opendocument.presentation',
  unknown: 'application/octet-stream',
};

const EXTENSION_MAP: Readonly<Record<string, DocumentFormat>> = {
  pdf: 'pdf',
  docx: 'docx',
  xlsx: 'xlsx',
  xls: 'xls',
  csv: 'csv',
  png: 'png',
  jpg: 'jpeg',
  jpeg: 'jpeg',
  webp: 'webp',
  gif: 'gif',
  bmp: 'bmp',
  svg: 'svg',
  txt: 'txt',
  json: 'json',
  xml: 'xml',
  log: 'log',
  md: 'markdown',
  markdown: 'markdown',
  mp4: 'mp4',
  m4v: 'mp4',
  webm: 'webm',
  mp3: 'mp3',
  wav: 'wav',
  pptx: 'pptx',
  ppt: 'ppt',
  doc: 'doc',
  odt: 'odt',
  ods: 'ods',
  odp: 'odp',
};

const MIME_MAP: Readonly<Record<string, DocumentFormat>> = {
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.ms-excel': 'xls',
  'text/csv': 'csv',
  'image/png': 'png',
  'image/jpeg': 'jpeg',
  'image/jpg': 'jpeg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/x-ms-bmp': 'bmp',
  'image/svg+xml': 'svg',
  'text/plain': 'txt',
  'application/json': 'json',
  'text/json': 'json',
  'application/xml': 'xml',
  'text/xml': 'xml',
  'text/markdown': 'markdown',
  'text/x-markdown': 'markdown',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/wave': 'wav',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'application/vnd.ms-powerpoint': 'ppt',
  'application/msword': 'doc',
  'application/vnd.oasis.opendocument.text': 'odt',
  'application/vnd.oasis.opendocument.spreadsheet': 'ods',
  'application/vnd.oasis.opendocument.presentation': 'odp',
};

function matchesPrefix(bytes: Uint8Array, prefix: readonly number[], offset = 0): boolean {
  if (bytes.byteLength < offset + prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) {
    if (bytes[offset + i] !== prefix[i]) return false;
  }
  return true;
}

function getExtension(filename: string | undefined): string {
  if (!filename) return '';
  const clean = filename.split('?')[0]?.split('#')[0] ?? '';
  const dotIdx = clean.lastIndexOf('.');
  if (dotIdx === -1 || dotIdx === clean.length - 1) return '';
  return clean.slice(dotIdx + 1).toLowerCase();
}

function normalizeMime(mimeType: string | undefined): string {
  if (!mimeType) return '';
  return mimeType.split(';')[0]?.trim().toLowerCase() ?? '';
}

function detectFormatByExtension(filename: string | undefined): DocumentFormat {
  const ext = getExtension(filename);
  return EXTENSION_MAP[ext] ?? 'unknown';
}

function detectFormatByMime(mimeType: string | undefined): DocumentFormat {
  const normalized = normalizeMime(mimeType);
  return MIME_MAP[normalized] ?? 'unknown';
}

function detectZipOfficeFormat(bytes: Uint8Array): DocumentFormat | null {
  const entries = tryListZipEntries(bytes);
  if (entries.length === 0) return null;

  const hasEntry = (prefix: string): boolean => entries.some((name) => name.startsWith(prefix));

  if (hasEntry('word/')) return 'docx';
  if (hasEntry('xl/')) return 'xlsx';
  if (hasEntry('ppt/')) return 'pptx';

  if (entries.includes('mimetype')) {
    // Check OpenDocument format by filename hint or content prefix
    const lowerEntries = entries.map((e) => e.toLowerCase());
    if (lowerEntries.some((e) => e.includes('presentation') || e.includes('content.xml'))) {
      // Fall back to extension/MIME disambiguation for ODF below
      return null;
    }
  }
  return null;
}

function detectOdfByMimeOrExt(
  bytes: Uint8Array,
  filename: string | undefined,
  mimeType: string | undefined,
): DocumentFormat | null {
  // ODF ZIP stores uncompressed mimetype near the beginning
  const head = new TextDecoder('ascii', { fatal: false }).decode(bytes.subarray(0, 128));
  if (head.includes('application/vnd.oasis.opendocument.text')) return 'odt';
  if (head.includes('application/vnd.oasis.opendocument.spreadsheet')) return 'ods';
  if (head.includes('application/vnd.oasis.opendocument.presentation')) return 'odp';

  const extFmt = detectFormatByExtension(filename);
  if (extFmt === 'odt' || extFmt === 'ods' || extFmt === 'odp') return extFmt;

  const mimeFmt = detectFormatByMime(mimeType);
  if (mimeFmt === 'odt' || mimeFmt === 'ods' || mimeFmt === 'odp') return mimeFmt;

  return null;
}

function detectOle2Format(
  filename: string | undefined,
  mimeType: string | undefined,
): DocumentFormat {
  const extFmt = detectFormatByExtension(filename);
  if (extFmt === 'doc' || extFmt === 'xls' || extFmt === 'ppt') return extFmt;

  const mimeFmt = detectFormatByMime(mimeType);
  if (mimeFmt === 'doc' || mimeFmt === 'xls' || mimeFmt === 'ppt') return mimeFmt;

  return 'doc';
}

function isLikelyText(sample: Uint8Array): boolean {
  if (sample.byteLength === 0) return false;
  let controlCount = 0;
  for (let i = 0; i < sample.byteLength; i++) {
    const b = sample[i];
    if (b === undefined) continue;
    if (b === 0) return false;
    if (b < 0x09 || (b > 0x0d && b < 0x20)) {
      controlCount++;
    }
  }
  return controlCount / sample.byteLength < 0.05;
}

function detectTextFormat(
  bytes: Uint8Array,
  extFmt: DocumentFormat,
  mimeFmt: DocumentFormat,
): DocumentFormat | null {
  const sample = bytes.subarray(0, Math.min(bytes.byteLength, 8192));
  if (!isLikelyText(sample)) return null;

  const text = new TextDecoder('utf-8', { fatal: false }).decode(sample).trimStart();
  const lower = text.toLowerCase();

  // Check SVG even if disguised as .txt or .xml
  if (
    lower.startsWith('<svg') ||
    (lower.startsWith('<?xml') && lower.includes('<svg')) ||
    lower.includes('xmlns="http://www.w3.org/2000/svg"')
  ) {
    return 'svg';
  }

  // Respect explicit text-family extension/MIME when content is genuinely text
  if (
    extFmt === 'csv' ||
    extFmt === 'json' ||
    extFmt === 'xml' ||
    extFmt === 'log' ||
    extFmt === 'markdown' ||
    extFmt === 'txt'
  ) {
    return extFmt;
  }

  if (
    mimeFmt === 'csv' ||
    mimeFmt === 'json' ||
    mimeFmt === 'xml' ||
    mimeFmt === 'markdown' ||
    mimeFmt === 'txt'
  ) {
    return mimeFmt;
  }

  // Heuristic detection for untyped text
  if (text.startsWith('{') || text.startsWith('[')) {
    try {
      JSON.parse(new TextDecoder('utf-8', { fatal: false }).decode(bytes));
      return 'json';
    } catch {
      // Not valid JSON
    }
  }

  if (lower.startsWith('<?xml') || /^<[a-zA-Z_][\w:.-]*[\s>]/.test(text)) {
    return 'xml';
  }

  return 'txt';
}

function buildResult(
  format: DocumentFormat,
  detectedBy: DocumentDetectionResult['detectedBy'],
  extFmt: DocumentFormat,
  mimeFmt: DocumentFormat,
): DocumentDetectionResult {
  let mismatchWarning: string | undefined;
  const claimed = extFmt !== 'unknown' ? extFmt : mimeFmt;
  if (
    claimed !== 'unknown' &&
    format !== 'unknown' &&
    claimed !== format &&
    !(claimed === 'xml' && format === 'svg') &&
    !(claimed === 'txt' && (format === 'log' || format === 'csv' || format === 'markdown' || format === 'json' || format === 'xml'))
  ) {
    mismatchWarning = `Declared format "${claimed}" does not match detected content "${format}". Using detected format.`;
  }

  return {
    format,
    category: FORMAT_CATEGORIES[format],
    mimeType: FORMAT_MIME_TYPES[format],
    detectedBy,
    ...(mismatchWarning ? { mismatchWarning } : {}),
  };
}

/**
 * Detects a document's true format using binary magic bytes, archive structure,
 * and text heuristics before trusting extension or MIME type.
 */
export function detectDocumentFormat(
  bytes: Uint8Array,
  filename?: string,
  mimeType?: string,
): DocumentDetectionResult {
  const extFmt = detectFormatByExtension(filename);
  const mimeFmt = detectFormatByMime(mimeType);

  // 1. PDF (%PDF-)
  if (matchesPrefix(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    return buildResult('pdf', 'magic-bytes', extFmt, mimeFmt);
  }

  // 2. Images
  if (matchesPrefix(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return buildResult('png', 'magic-bytes', extFmt, mimeFmt);
  }
  if (matchesPrefix(bytes, [0xff, 0xd8, 0xff])) {
    return buildResult('jpeg', 'magic-bytes', extFmt, mimeFmt);
  }
  if (matchesPrefix(bytes, [0x47, 0x49, 0x46, 0x38])) {
    return buildResult('gif', 'magic-bytes', extFmt, mimeFmt);
  }
  if (matchesPrefix(bytes, [0x42, 0x4d])) {
    return buildResult('bmp', 'magic-bytes', extFmt, mimeFmt);
  }
  if (
    matchesPrefix(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    matchesPrefix(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return buildResult('webp', 'magic-bytes', extFmt, mimeFmt);
  }

  // 3. Audio / Video
  if (
    matchesPrefix(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    matchesPrefix(bytes, [0x57, 0x41, 0x56, 0x45], 8)
  ) {
    return buildResult('wav', 'magic-bytes', extFmt, mimeFmt);
  }
  if (matchesPrefix(bytes, [0x1a, 0x45, 0xdf, 0xa3])) {
    return buildResult('webm', 'magic-bytes', extFmt, mimeFmt);
  }
  if (matchesPrefix(bytes, [0x66, 0x74, 0x79, 0x70], 4)) {
    return buildResult('mp4', 'magic-bytes', extFmt, mimeFmt);
  }
  if (
    matchesPrefix(bytes, [0x49, 0x44, 0x33]) || // ID3 tag
    matchesPrefix(bytes, [0xff, 0xfb]) ||
    matchesPrefix(bytes, [0xff, 0xf3]) ||
    matchesPrefix(bytes, [0xff, 0xf2])
  ) {
    return buildResult('mp3', 'magic-bytes', extFmt, mimeFmt);
  }

  // 4. ZIP-based Office / OpenDocument formats (PK\x03\x04)
  if (matchesPrefix(bytes, [0x50, 0x4b, 0x03, 0x04])) {
    const ooxml = detectZipOfficeFormat(bytes);
    if (ooxml) {
      return buildResult(ooxml, 'zip-structure', extFmt, mimeFmt);
    }
    const odf = detectOdfByMimeOrExt(bytes, filename, mimeType);
    if (odf) {
      return buildResult(odf, 'zip-structure', extFmt, mimeFmt);
    }
  }

  // 5. Legacy OLE2 Compound Document (.doc, .xls, .ppt)
  if (matchesPrefix(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
    return buildResult(detectOle2Format(filename, mimeType), 'magic-bytes', extFmt, mimeFmt);
  }

  // 6. Text-based formats (SVG, JSON, XML, CSV, LOG, Markdown, TXT)
  const textFmt = detectTextFormat(bytes, extFmt, mimeFmt);
  if (textFmt) {
    return buildResult(textFmt, 'text-heuristic', extFmt, mimeFmt);
  }

  // 7. Fallback to MIME / extension only when binary content didn't match known signatures
  if (mimeFmt !== 'unknown') {
    return buildResult(mimeFmt, 'mime', extFmt, mimeFmt);
  }
  if (extFmt !== 'unknown') {
    return buildResult(extFmt, 'extension', extFmt, mimeFmt);
  }

  return buildResult('unknown', 'unknown', extFmt, mimeFmt);
}

/**
 * Infers a best-effort format hint from filename/MIME before bytes finish downloading.
 */
export function detectFormatHint(filename?: string, mimeType?: string): DocumentFormat {
  const mimeFmt = detectFormatByMime(mimeType);
  if (mimeFmt !== 'unknown') return mimeFmt;
  return detectFormatByExtension(filename);
}
