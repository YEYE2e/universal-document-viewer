import { DocumentViewerError } from '../core/errors.js';
import type { SecurityPolicy } from '../types/index.js';

interface ZipEntryHeader {
  name: string;
  compressedSize: number;
  uncompressedSize: number;
}

const EOCD_SIGNATURE = 0x06054b50;
const CD_SIGNATURE = 0x02014b50;

/**
 * Pure zero-dependency ZIP central directory inspector.
 * Protects DOCX and XLSX renderers from zip bombs before handing bytes to JSZip or SheetJS.
 */
export function inspectZipArchive(
  bytes: Uint8Array,
  policy: Pick<
    SecurityPolicy,
    'maxZipEntries' | 'maxZipUncompressedBytes' | 'maxZipCompressionRatio'
  >,
): string[] {
  if (bytes.byteLength < 22) {
    throw new DocumentViewerError('CORRUPT_FILE', 'Archive is truncated or not a valid ZIP file.');
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Scan backwards for End of Central Directory record (max comment size 65535)
  const searchStart = Math.max(0, bytes.byteLength - 22 - 65535);
  let eocdOffset = -1;
  for (let i = bytes.byteLength - 22; i >= searchStart; i--) {
    if (view.getUint32(i, true) === EOCD_SIGNATURE) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset === -1) {
    throw new DocumentViewerError('CORRUPT_FILE', 'ZIP End of Central Directory record not found.');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);

  if (totalEntries > policy.maxZipEntries) {
    throw new DocumentViewerError(
      'SECURITY_VIOLATION',
      `Archive contains ${totalEntries} entries, exceeding the safety limit of ${policy.maxZipEntries}.`,
    );
  }

  if (cdOffset + cdSize > bytes.byteLength) {
    throw new DocumentViewerError('CORRUPT_FILE', 'ZIP central directory exceeds file bounds.');
  }

  const decoder = new TextDecoder('utf-8', { fatal: false });
  const entries: ZipEntryHeader[] = [];
  let offset = cdOffset;
  let totalUncompressed = 0;

  for (let i = 0; i < totalEntries; i++) {
    if (offset + 46 > bytes.byteLength || view.getUint32(offset, true) !== CD_SIGNATURE) {
      throw new DocumentViewerError('CORRUPT_FILE', 'Corrupt ZIP central directory entry.');
    }

    const compressedSize = view.getUint32(offset + 20, true);
    const uncompressedSize = view.getUint32(offset + 24, true);
    const fileNameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);

    const nameStart = offset + 46;
    const nameEnd = nameStart + fileNameLen;
    if (nameEnd > bytes.byteLength) {
      throw new DocumentViewerError('CORRUPT_FILE', 'Truncated ZIP entry filename.');
    }

    const name = decoder.decode(bytes.subarray(nameStart, nameEnd));
    if (name.includes('..') || name.startsWith('/') || name.startsWith('\\')) {
      throw new DocumentViewerError(
        'SECURITY_VIOLATION',
        `Archive contains unsafe entry path "${name}".`,
      );
    }

    totalUncompressed += uncompressedSize;
    if (totalUncompressed > policy.maxZipUncompressedBytes) {
      throw new DocumentViewerError(
        'SECURITY_VIOLATION',
        `Archive uncompressed size exceeds safety limit of ${Math.round(policy.maxZipUncompressedBytes / (1024 * 1024))} MB.`,
      );
    }

    if (compressedSize > 0 && uncompressedSize / compressedSize > policy.maxZipCompressionRatio) {
      throw new DocumentViewerError(
        'SECURITY_VIOLATION',
        `Archive entry "${name}" has suspicious compression ratio (potential zip bomb).`,
      );
    }

    entries.push({ name, compressedSize, uncompressedSize });
    offset = nameEnd + extraLen + commentLen;
  }

  return entries.map((e) => e.name);
}

/**
 * Best-effort list of ZIP entry names for format detection without throwing on non-standard archives.
 */
export function tryListZipEntries(bytes: Uint8Array): string[] {
  try {
    return inspectZipArchive(bytes, {
      maxZipEntries: 5000,
      maxZipUncompressedBytes: 512 * 1024 * 1024,
      maxZipCompressionRatio: 10000,
    });
  } catch {
    return [];
  }
}
