import type { DocumentErrorCode, DocumentFormat } from '../types/index.js';

export class DocumentViewerError extends Error {
  readonly code: DocumentErrorCode;
  readonly statusCode: number | undefined;
  readonly format: DocumentFormat | undefined;
  readonly recoverable: boolean;

  constructor(
    code: DocumentErrorCode,
    message: string,
    options?: {
      statusCode?: number;
      format?: DocumentFormat;
      recoverable?: boolean;
      cause?: unknown;
    },
  ) {
    super(message, options?.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'DocumentViewerError';
    this.code = code;
    this.statusCode = options?.statusCode;
    this.format = options?.format;
    this.recoverable = options?.recoverable ?? false;
  }
}

export function isAbortError(error: unknown): boolean {
  if (error instanceof DocumentViewerError && error.code === 'ABORTED') {
    return true;
  }
  if (error instanceof DOMException && error.name === 'AbortError') {
    return true;
  }
  return error instanceof Error && error.name === 'AbortError';
}
