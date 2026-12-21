import { DocumentViewerError } from '../core/errors.js';
import type { SecurityPolicy } from '../types/index.js';

export function assertFileSizeAllowed(
  byteLength: number,
  policy: Pick<SecurityPolicy, 'maxFileSizeBytes'>,
  filename?: string,
): void {
  if (byteLength === 0) {
    throw new DocumentViewerError(
      'EMPTY_FILE',
      filename ? `The file "${filename}" is empty (0 bytes).` : 'The document is empty (0 bytes).',
    );
  }
  if (byteLength > policy.maxFileSizeBytes) {
    const actualMb = (byteLength / (1024 * 1024)).toFixed(2);
    const limitMb = (policy.maxFileSizeBytes / (1024 * 1024)).toFixed(2);
    throw new DocumentViewerError(
      'FILE_TOO_LARGE',
      `File size (${actualMb} MB) exceeds the configured limit of ${limitMb} MB.`,
    );
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
