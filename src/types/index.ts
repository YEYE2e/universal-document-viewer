export type DocumentFormat =
  | 'pdf'
  | 'docx'
  | 'xlsx'
  | 'xls'
  | 'csv'
  | 'png'
  | 'jpeg'
  | 'webp'
  | 'gif'
  | 'bmp'
  | 'svg'
  | 'txt'
  | 'json'
  | 'xml'
  | 'log'
  | 'markdown'
  | 'mp4'
  | 'webm'
  | 'mp3'
  | 'wav'
  | 'pptx'
  | 'ppt'
  | 'doc'
  | 'odt'
  | 'ods'
  | 'odp'
  | 'unknown';

export type DocumentCategory =
  | 'pdf'
  | 'word'
  | 'spreadsheet'
  | 'image'
  | 'text'
  | 'media'
  | 'presentation'
  | 'convertible'
  | 'unknown';

export type ViewerTheme = 'light' | 'dark' | 'auto';
export type ViewerLanguage = 'en' | 'es';
export type FitMode = 'auto' | 'width' | 'page' | 'actual';

export interface ContentProvider {
  load(signal: AbortSignal): Promise<ArrayBuffer | Uint8Array | Blob>;
  filename?: string;
  mimeType?: string;
  url?: string;
}

export type DocumentSource =
  | string
  | URL
  | File
  | Blob
  | ArrayBuffer
  | Uint8Array
  | ContentProvider;

export interface RequestConfig {
  headers?:
    | Record<string, string>
    | (() => Record<string, string> | Promise<Record<string, string>>);
  credentials?: RequestCredentials;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export interface SecurityPolicy {
  maxFileSizeBytes: number;
  maxZipEntries: number;
  maxZipUncompressedBytes: number;
  maxZipCompressionRatio: number;
  allowExternalResources: boolean;
}

export const DEFAULT_SECURITY_POLICY: Readonly<SecurityPolicy> = {
  maxFileSizeBytes: 50 * 1024 * 1024,
  maxZipEntries: 2000,
  maxZipUncompressedBytes: 100 * 1024 * 1024,
  maxZipCompressionRatio: 100,
  allowExternalResources: false,
};

export interface RendererCapabilities {
  pagination: boolean;
  zoom: boolean;
  rotation: boolean;
  fitModes: readonly FitMode[];
  print: boolean;
  download: boolean;
  thumbnails: boolean;
  sheets: boolean;
  textSelection: boolean;
  rawToggle: boolean;
  mediaControls: boolean;
}

export interface SheetInfo {
  index: number;
  name: string;
  rowCount: number;
  columnCount: number;
}

export interface ThumbnailItem {
  pageNumber: number;
  dataUrl: string;
  width: number;
  height: number;
}

export interface RendererCallbacks {
  onPageChange?: (page: number, totalPages: number) => void;
  onZoomChange?: (zoom: number, fitMode: FitMode) => void;
  onSheetsLoaded?: (sheets: SheetInfo[], activeIndex: number) => void;
  onProgress?: (loaded: number, total: number | undefined) => void;
  onStatusMessage?: (message: string) => void;
}

export interface RendererContext {
  container: HTMLElement;
  abortSignal: AbortSignal;
  theme: ViewerTheme;
  language: ViewerLanguage;
  filename: string;
  mimeType: string;
  format: DocumentFormat;
  sourceUrl?: string;
  bytes: Uint8Array;
  blobUrl?: string;
  supportsRangeRequests?: boolean;
  initialPage: number;
  initialZoom: number;
  fitMode: FitMode;
  requestConfig?: RequestConfig;
  workerBaseUrl?: string;
  securityPolicy: SecurityPolicy;
  callbacks: RendererCallbacks;
}

export interface LoadDocumentMetadata {
  pageCount: number;
  zoom: number;
  rotation: number;
  sheets?: SheetInfo[];
  rawMode?: boolean;
  fidelityNote?: string;
}

export interface DocumentRenderer {
  readonly id: string;
  readonly supportedFormats: readonly DocumentFormat[];
  getCapabilities(): RendererCapabilities;
  load(context: RendererContext): Promise<LoadDocumentMetadata>;
  render(): Promise<void>;
  destroy(): void | Promise<void>;
  goToPage?(page: number): Promise<void> | void;
  getPageCount?(): number;
  getCurrentPage?(): number;
  setZoom?(zoom: number): Promise<void> | void;
  getZoom?(): number;
  setFitMode?(mode: FitMode): Promise<void> | void;
  rotate?(degrees: number): Promise<void> | void;
  getRotation?(): number;
  print?(): Promise<void> | void;
  getThumbnail?(page: number, maxWidth?: number): Promise<ThumbnailItem | null>;
  selectSheet?(index: number): Promise<void> | void;
  getSheets?(): SheetInfo[];
  setRawMode?(raw: boolean): Promise<void> | void;
  setTheme?(theme: ViewerTheme): void;
  setLanguage?(language: ViewerLanguage): void;
  cancel?(): void;
}

export type RendererFactory = () => Promise<DocumentRenderer> | DocumentRenderer;

export interface ConversionInput {
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
  format: DocumentFormat;
}

export interface ConversionResult {
  bytes: Uint8Array;
  filename: string;
  mimeType: 'application/pdf';
}

export interface ConversionProvider {
  readonly name: string;
  readonly supportedFormats: readonly DocumentFormat[];
  convert(input: ConversionInput, signal: AbortSignal): Promise<ConversionResult>;
}

export interface DocumentDetectionResult {
  format: DocumentFormat;
  category: DocumentCategory;
  mimeType: string;
  detectedBy: 'magic-bytes' | 'zip-structure' | 'text-heuristic' | 'mime' | 'extension' | 'unknown';
  mismatchWarning?: string;
}

export type DocumentErrorCode =
  | 'INVALID_URL'
  | 'NETWORK_ERROR'
  | 'HTTP_ERROR'
  | 'ABORTED'
  | 'EMPTY_FILE'
  | 'FILE_TOO_LARGE'
  | 'UNSUPPORTED_FORMAT'
  | 'CONVERSION_REQUIRED'
  | 'CONVERSION_FAILED'
  | 'CORRUPT_FILE'
  | 'SECURITY_VIOLATION'
  | 'PASSWORD_REQUIRED'
  | 'RENDER_ERROR'
  | 'TIMEOUT';

export interface DocumentLoadingEventDetail {
  sourceType: 'url' | 'file' | 'blob' | 'buffer' | 'provider';
  filename: string;
  format?: DocumentFormat;
}

export interface DocumentLoadedEventDetail {
  filename: string;
  format: DocumentFormat;
  category: DocumentCategory;
  mimeType: string;
  byteLength: number;
  pageCount: number;
  rendererId: string;
  capabilities: RendererCapabilities;
  convertedFrom?: DocumentFormat;
  durationMs: number;
}

export interface DocumentErrorEventDetail {
  code: DocumentErrorCode;
  message: string;
  filename?: string;
  format?: DocumentFormat;
  statusCode?: number;
  recoverable: boolean;
}

export interface DocumentPageChangeEventDetail {
  page: number;
  totalPages: number;
}

export interface DocumentZoomChangeEventDetail {
  zoom: number;
  fitMode: FitMode;
}

export interface DocumentActionEventDetail {
  filename: string;
  format: DocumentFormat;
}

export interface DocumentDestroyedEventDetail {
  filename?: string;
  reason: 'disconnected' | 'reload' | 'destroy';
}

export interface DocumentViewerEventMap {
  'document-loading': CustomEvent<DocumentLoadingEventDetail>;
  'document-loaded': CustomEvent<DocumentLoadedEventDetail>;
  'document-error': CustomEvent<DocumentErrorEventDetail>;
  'document-page-change': CustomEvent<DocumentPageChangeEventDetail>;
  'document-zoom-change': CustomEvent<DocumentZoomChangeEventDetail>;
  'document-download': CustomEvent<DocumentActionEventDetail>;
  'document-print': CustomEvent<DocumentActionEventDetail>;
  'document-destroyed': CustomEvent<DocumentDestroyedEventDetail>;
}

declare global {
  interface HTMLElementEventMap {
    'document-loading': CustomEvent<DocumentLoadingEventDetail>;
    'document-loaded': CustomEvent<DocumentLoadedEventDetail>;
    'document-error': CustomEvent<DocumentErrorEventDetail>;
    'document-page-change': CustomEvent<DocumentPageChangeEventDetail>;
    'document-zoom-change': CustomEvent<DocumentZoomChangeEventDetail>;
    'document-download': CustomEvent<DocumentActionEventDetail>;
    'document-print': CustomEvent<DocumentActionEventDetail>;
    'document-destroyed': CustomEvent<DocumentDestroyedEventDetail>;
  }
}
