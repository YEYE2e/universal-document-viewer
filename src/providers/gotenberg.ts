import { DocumentViewerError, isAbortError } from '../core/errors.js';
import { validateDocumentUrl } from '../security/url-validator.js';
import type {
  ConversionInput,
  ConversionProvider,
  ConversionResult,
  DocumentFormat,
} from '../types/index.js';

export const CONVERTIBLE_OFFICE_FORMATS: readonly DocumentFormat[] = [
  'pptx',
  'ppt',
  'doc',
  'odt',
  'ods',
  'odp',
];

export interface GotenbergProviderOptions {
  /**
   * URL of your authenticated backend proxy or local Gotenberg LibreOffice endpoint
   * (e.g., `/api/convert` or `http://localhost:3000/forms/libreoffice/convert`).
   * Never expose API keys or Gotenberg credentials directly in browser attributes.
   */
  endpointUrl: string;
  /** Multipart form field name. Defaults to `'files'` (Gotenberg standard). */
  fieldName?: string;
  /** Timeout in milliseconds. Defaults to `45000`. */
  timeoutMs?: number;
  /** Maximum upload size allowed for conversion. Defaults to `25 MB`. */
  maxFileSizeBytes?: number;
  /** Optional credentials mode for backend proxy authentication cookies. */
  credentials?: RequestCredentials;
  /** Optional dynamic headers provider (for backend proxy CSRF/session headers). */
  headers?:
    | Record<string, string>
    | (() => Record<string, string> | Promise<Record<string, string>>);
  /** Optional custom fetch implementation. */
  fetch?: typeof fetch;
  /** Supported formats override. Defaults to PPTX, PPT, DOC, ODT, ODS, ODP. */
  supportedFormats?: readonly DocumentFormat[];
}

/**
 * Reference `ConversionProvider` implementation targeting Gotenberg's LibreOffice route
 * (ideally accessed through an authenticated backend proxy).
 *
 * This provider is opt-in and never sends files to external services automatically.
 */
export class GotenbergConversionProvider implements ConversionProvider {
  readonly name = 'gotenberg';
  readonly supportedFormats: readonly DocumentFormat[];

  private readonly endpointUrl: string;
  private readonly fieldName: string;
  private readonly timeoutMs: number;
  private readonly maxFileSizeBytes: number;
  private readonly credentials: RequestCredentials | undefined;
  private readonly headers: GotenbergProviderOptions['headers'];
  private readonly fetchFn: typeof fetch;

  constructor(options: GotenbergProviderOptions) {
    const validated = validateDocumentUrl(options.endpointUrl);
    this.endpointUrl = validated.href;
    this.fieldName = options.fieldName ?? 'files';
    this.timeoutMs = options.timeoutMs ?? 45_000;
    this.maxFileSizeBytes = options.maxFileSizeBytes ?? 25 * 1024 * 1024;
    this.credentials = options.credentials;
    this.headers = options.headers;
    this.fetchFn = options.fetch ?? globalThis.fetch.bind(globalThis);
    this.supportedFormats = options.supportedFormats ?? CONVERTIBLE_OFFICE_FORMATS;
  }

  async convert(input: ConversionInput, signal: AbortSignal): Promise<ConversionResult> {
    if (!this.supportedFormats.includes(input.format)) {
      throw new DocumentViewerError(
        'UNSUPPORTED_FORMAT',
        `Conversion provider "${this.name}" does not support format "${input.format}".`,
        { format: input.format },
      );
    }

    if (input.bytes.byteLength === 0) {
      throw new DocumentViewerError('EMPTY_FILE', 'Cannot convert an empty file.', {
        format: input.format,
      });
    }

    if (input.bytes.byteLength > this.maxFileSizeBytes) {
      throw new DocumentViewerError(
        'FILE_TOO_LARGE',
        `File exceeds conversion limit of ${(this.maxFileSizeBytes / (1024 * 1024)).toFixed(1)} MB.`,
        { format: input.format },
      );
    }

    const controller = new AbortController();
    let timedOut = false;
    const onParentAbort = (): void => controller.abort(signal.reason);
    if (signal.aborted) {
      controller.abort(signal.reason);
    } else {
      signal.addEventListener('abort', onParentAbort, { once: true });
    }
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort(new DOMException('Conversion timed out', 'TimeoutError'));
    }, this.timeoutMs);

    try {
      const formData = new FormData();
      const buffer = new ArrayBuffer(input.bytes.byteLength);
      new Uint8Array(buffer).set(input.bytes);
      const blob = new Blob([buffer], { type: input.mimeType || 'application/octet-stream' });
      formData.append(this.fieldName, blob, input.filename);

      const resolvedHeaders =
        typeof this.headers === 'function'
          ? await this.headers()
          : this.headers
            ? { ...this.headers }
            : undefined;

      const response = await this.fetchFn(this.endpointUrl, {
        method: 'POST',
        body: formData,
        ...(resolvedHeaders ? { headers: resolvedHeaders } : {}),
        ...(this.credentials ? { credentials: this.credentials } : {}),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new DocumentViewerError(
          'CONVERSION_FAILED',
          `Conversion service returned HTTP ${response.status}.`,
          { statusCode: response.status, format: input.format, recoverable: response.status >= 500 },
        );
      }

      const resultBytes = new Uint8Array(await response.arrayBuffer());
      if (resultBytes.byteLength === 0) {
        throw new DocumentViewerError(
          'CONVERSION_FAILED',
          'Conversion service returned an empty PDF.',
          { format: input.format },
        );
      }

      const pdfName = input.filename.replace(/\.[^.]+$/, '') + '.pdf';
      return {
        bytes: resultBytes,
        filename: pdfName,
        mimeType: 'application/pdf',
      };
    } catch (error) {
      if (error instanceof DocumentViewerError) {
        throw error;
      }
      if (timedOut) {
        throw new DocumentViewerError('TIMEOUT', 'Document conversion timed out.', {
          format: input.format,
          recoverable: true,
          cause: error,
        });
      }
      if (isAbortError(error) || signal.aborted) {
        throw new DocumentViewerError('ABORTED', 'Document conversion was cancelled.', {
          format: input.format,
          recoverable: true,
          cause: error,
        });
      }
      throw new DocumentViewerError(
        'CONVERSION_FAILED',
        error instanceof Error ? error.message : 'Document conversion failed.',
        { format: input.format, recoverable: true, cause: error },
      );
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', onParentAbort);
    }
  }
}
