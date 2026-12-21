import { assertFileSizeAllowed } from '../security/size-guard.js';
import { validateDocumentUrl } from '../security/url-validator.js';
import type {
  ContentProvider,
  DocumentSource,
  RequestConfig,
  SecurityPolicy,
} from '../types/index.js';
import { DocumentViewerError, isAbortError } from './errors.js';

export interface LoadedDocumentSource {
  sourceType: 'url' | 'file' | 'blob' | 'buffer' | 'provider';
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
  sourceUrl?: string;
  supportsRangeRequests: boolean;
}

interface InFlightEntry {
  promise: Promise<{ bytes: Uint8Array; mimeType: string; supportsRangeRequests: boolean }>;
  refCount: number;
}

const inFlightRequests = new Map<string, InFlightEntry>();

function isArrayBufferLike(value: unknown): value is ArrayBuffer {
  return (
    value instanceof ArrayBuffer || Object.prototype.toString.call(value) === '[object ArrayBuffer]'
  );
}

function isUint8ArrayLike(value: unknown): value is ArrayBufferView {
  return ArrayBuffer.isView(value);
}

function isBlobLike(value: unknown): value is Blob {
  if (typeof Blob !== 'undefined' && value instanceof Blob) return true;
  if (typeof value !== 'object' || value === null) return false;
  const tag = Object.prototype.toString.call(value);
  return tag === '[object Blob]' || tag === '[object File]';
}

export function isContentProvider(source: DocumentSource): source is ContentProvider {
  return (
    typeof source === 'object' &&
    source !== null &&
    !(source instanceof URL) &&
    !isBlobLike(source) &&
    !isArrayBufferLike(source) &&
    !isUint8ArrayLike(source) &&
    typeof (source as ContentProvider).load === 'function'
  );
}

export function extractFilenameFromUrl(url: string): string {
  try {
    const parsed = new URL(url, 'http://localhost/');
    const segment = parsed.pathname.split('/').filter(Boolean).pop() ?? 'document';
    return decodeURIComponent(segment);
  } catch {
    return 'document';
  }
}

async function resolveHeaders(
  headers: RequestConfig['headers'],
): Promise<Record<string, string> | undefined> {
  if (!headers) return undefined;
  return typeof headers === 'function' ? await headers() : { ...headers };
}

function createTimeoutSignal(
  parentSignal: AbortSignal,
  timeoutMs: number | undefined,
): { signal: AbortSignal; cleanup: () => void; timedOut: () => boolean } {
  const controller = new AbortController();
  let didTimeout = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const onParentAbort = (): void => {
    controller.abort(parentSignal.reason);
  };

  if (parentSignal.aborted) {
    controller.abort(parentSignal.reason);
  } else {
    parentSignal.addEventListener('abort', onParentAbort, { once: true });
  }

  if (timeoutMs && timeoutMs > 0) {
    timer = setTimeout(() => {
      didTimeout = true;
      controller.abort(new DOMException('Request timed out', 'TimeoutError'));
    }, timeoutMs);
  }

  return {
    signal: controller.signal,
    timedOut: () => didTimeout,
    cleanup: () => {
      if (timer !== undefined) clearTimeout(timer);
      parentSignal.removeEventListener('abort', onParentAbort);
    },
  };
}

async function fetchDocumentBytes(
  url: string,
  requestConfig: RequestConfig | undefined,
  securityPolicy: SecurityPolicy,
  parentSignal: AbortSignal,
  onProgress?: (loaded: number, total: number | undefined) => void,
): Promise<{ bytes: Uint8Array; mimeType: string; supportsRangeRequests: boolean }> {
  const canDeduplicate = !requestConfig?.fetch && !requestConfig?.headers && !onProgress;
  const cacheKey = `${requestConfig?.credentials ?? 'same-origin'}:${url}`;

  if (canDeduplicate) {
    const existing = inFlightRequests.get(cacheKey);
    if (existing) {
      existing.refCount++;
      try {
        return await existing.promise;
      } finally {
        existing.refCount--;
        if (existing.refCount <= 0) {
          inFlightRequests.delete(cacheKey);
        }
      }
    }
  }

  const runFetch = async (): Promise<{
    bytes: Uint8Array;
    mimeType: string;
    supportsRangeRequests: boolean;
  }> => {
    const { signal, cleanup, timedOut } = createTimeoutSignal(
      parentSignal,
      requestConfig?.timeoutMs ?? 60_000,
    );

    try {
      const headers = await resolveHeaders(requestConfig?.headers);
      const fetchFn = requestConfig?.fetch ?? globalThis.fetch;

      const response = await fetchFn(url, {
        method: 'GET',
        ...(headers ? { headers } : {}),
        ...(requestConfig?.credentials ? { credentials: requestConfig.credentials } : {}),
        signal,
      });

      if (!response.ok) {
        throw new DocumentViewerError(
          'HTTP_ERROR',
          `Failed to load document (HTTP ${response.status} ${response.statusText || ''}).`.trim(),
          { statusCode: response.status, recoverable: response.status >= 500 },
        );
      }

      const contentLengthHeader = response.headers.get('content-length');
      const totalBytes = contentLengthHeader ? Number.parseInt(contentLengthHeader, 10) : undefined;
      if (totalBytes && Number.isFinite(totalBytes) && totalBytes > securityPolicy.maxFileSizeBytes) {
        throw new DocumentViewerError(
          'FILE_TOO_LARGE',
          `File size (${(totalBytes / (1024 * 1024)).toFixed(2)} MB) exceeds the configured limit of ${(securityPolicy.maxFileSizeBytes / (1024 * 1024)).toFixed(2)} MB.`,
        );
      }

      const supportsRangeRequests =
        response.headers.get('accept-ranges')?.toLowerCase().includes('bytes') ?? false;
      const mimeType = response.headers.get('content-type') ?? '';

      let bytes: Uint8Array;
      if (response.body && onProgress) {
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let loaded = 0;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            loaded += value.byteLength;
            if (loaded > securityPolicy.maxFileSizeBytes) {
              await reader.cancel();
              throw new DocumentViewerError(
                'FILE_TOO_LARGE',
                `Streamed file exceeded the configured limit of ${(securityPolicy.maxFileSizeBytes / (1024 * 1024)).toFixed(2)} MB.`,
              );
            }
            chunks.push(value);
            onProgress(loaded, totalBytes && Number.isFinite(totalBytes) ? totalBytes : undefined);
          }
        }

        bytes = new Uint8Array(loaded);
        let offset = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, offset);
          offset += chunk.byteLength;
        }
      } else {
        const buffer = await response.arrayBuffer();
        bytes = new Uint8Array(buffer);
      }

      return { bytes, mimeType, supportsRangeRequests };
    } catch (error) {
      if (error instanceof DocumentViewerError) {
        throw error;
      }
      if (timedOut()) {
        throw new DocumentViewerError('TIMEOUT', 'The document request timed out.', {
          recoverable: true,
          cause: error,
        });
      }
      if (isAbortError(error) || parentSignal.aborted) {
        throw new DocumentViewerError('ABORTED', 'The document load was cancelled.', {
          recoverable: true,
          cause: error,
        });
      }
      throw new DocumentViewerError(
        'NETWORK_ERROR',
        error instanceof Error ? error.message : 'Network error while fetching document.',
        { recoverable: true, cause: error },
      );
    } finally {
      cleanup();
    }
  };

  if (!canDeduplicate) {
    return runFetch();
  }

  const promise = runFetch();
  const entry: InFlightEntry = { promise, refCount: 1 };
  inFlightRequests.set(cacheKey, entry);

  try {
    return await promise;
  } finally {
    entry.refCount--;
    if (entry.refCount <= 0) {
      inFlightRequests.delete(cacheKey);
    }
  }
}

export async function loadDocumentSource(
  source: DocumentSource,
  options: {
    filenameHint?: string;
    mimeTypeHint?: string;
    requestConfig?: RequestConfig;
    securityPolicy: SecurityPolicy;
    signal: AbortSignal;
    onProgress?: (loaded: number, total: number | undefined) => void;
  },
): Promise<LoadedDocumentSource> {
  if (typeof source === 'string' || source instanceof URL) {
    const validated = validateDocumentUrl(source);
    const filename = options.filenameHint || extractFilenameFromUrl(validated.href);
    const fetched = await fetchDocumentBytes(
      validated.href,
      options.requestConfig,
      options.securityPolicy,
      options.signal,
      options.onProgress,
    );
    assertFileSizeAllowed(fetched.bytes.byteLength, options.securityPolicy, filename);

    return {
      sourceType: 'url',
      bytes: fetched.bytes,
      filename,
      mimeType: options.mimeTypeHint || fetched.mimeType,
      sourceUrl: validated.href,
      supportsRangeRequests: fetched.supportsRangeRequests,
    };
  }

  if (isBlobLike(source)) {
    const isFile =
      (typeof File !== 'undefined' && source instanceof File) ||
      Object.prototype.toString.call(source) === '[object File]';
    const filename = options.filenameHint || (isFile ? (source as File).name : 'document');
    assertFileSizeAllowed(source.size, options.securityPolicy, filename);
    const buffer = await source.arrayBuffer();
    if (options.signal.aborted) {
      throw new DocumentViewerError('ABORTED', 'The document load was cancelled.', {
        recoverable: true,
      });
    }
    return {
      sourceType: isFile ? 'file' : 'blob',
      bytes: new Uint8Array(buffer),
      filename,
      mimeType: options.mimeTypeHint || source.type,
      supportsRangeRequests: false,
    };
  }

  if (isArrayBufferLike(source)) {
    const filename = options.filenameHint || 'document';
    assertFileSizeAllowed(source.byteLength, options.securityPolicy, filename);
    return {
      sourceType: 'buffer',
      bytes: new Uint8Array(source),
      filename,
      mimeType: options.mimeTypeHint || '',
      supportsRangeRequests: false,
    };
  }

  if (isUint8ArrayLike(source)) {
    const filename = options.filenameHint || 'document';
    assertFileSizeAllowed(source.byteLength, options.securityPolicy, filename);
    const view = new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
    return {
      sourceType: 'buffer',
      bytes: view,
      filename,
      mimeType: options.mimeTypeHint || '',
      supportsRangeRequests: false,
    };
  }

  if (isContentProvider(source)) {
    const filename = options.filenameHint || source.filename || 'document';
    const raw = await source.load(options.signal);
    if (options.signal.aborted) {
      throw new DocumentViewerError('ABORTED', 'The document load was cancelled.', {
        recoverable: true,
      });
    }
    const bytes =
      raw instanceof Uint8Array
        ? raw
        : raw instanceof ArrayBuffer
          ? new Uint8Array(raw)
          : new Uint8Array(await raw.arrayBuffer());

    assertFileSizeAllowed(bytes.byteLength, options.securityPolicy, filename);
    return {
      sourceType: 'provider',
      bytes,
      filename,
      mimeType: options.mimeTypeHint || source.mimeType || (raw instanceof Blob ? raw.type : ''),
      ...(source.url ? { sourceUrl: source.url } : {}),
      supportsRangeRequests: false,
    };
  }

  throw new DocumentViewerError('UNSUPPORTED_FORMAT', 'Unsupported document source type.');
}
