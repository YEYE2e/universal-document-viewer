import type { ViewerLanguage } from '../types/index.js';

export interface ViewerTranslations {
  viewerLabel: string;
  toolbarLabel: string;
  loading: string;
  emptyState: string;
  previousPage: string;
  nextPage: string;
  pageInput: string;
  ofPages: string;
  zoomOut: string;
  zoomIn: string;
  zoomReset: string;
  fitWidth: string;
  fitPage: string;
  rotateLeft: string;
  rotateRight: string;
  thumbnails: string;
  fullscreen: string;
  exitFullscreen: string;
  download: string;
  print: string;
  rawToggle: string;
  renderedToggle: string;
  retry: string;
  errorTitle: string;
  conversionRequiredTitle: string;
  conversionRequiredHint: string;
  unsupportedTitle: string;
  passwordTitle: string;
  passwordDescription: string;
  passwordPlaceholder: string;
  passwordSubmit: string;
  passwordIncorrect: string;
  mediaUnsupported: string;
  sheetTabsLabel: string;
  readonlyBadge: string;
  formatMismatch: string;
  truncatedPreview: string;
  rowsCount: string;
  fidelityNoteWord: string;
  fidelityNotePptx: string;
}

const EN: ViewerTranslations = {
  viewerLabel: 'Document viewer',
  toolbarLabel: 'Document toolbar',
  loading: 'Loading document…',
  emptyState: 'Select or provide a document to preview.',
  previousPage: 'Previous page',
  nextPage: 'Next page',
  pageInput: 'Current page',
  ofPages: 'of',
  zoomOut: 'Zoom out',
  zoomIn: 'Zoom in',
  zoomReset: 'Reset zoom (100%)',
  fitWidth: 'Fit to width',
  fitPage: 'Fit to page',
  rotateLeft: 'Rotate counter-clockwise',
  rotateRight: 'Rotate clockwise',
  thumbnails: 'Toggle thumbnails',
  fullscreen: 'Enter fullscreen',
  exitFullscreen: 'Exit fullscreen',
  download: 'Download document',
  print: 'Print document',
  rawToggle: 'View raw source',
  renderedToggle: 'View rendered',
  retry: 'Retry',
  errorTitle: 'Unable to display document',
  conversionRequiredTitle: 'Conversion required',
  conversionRequiredHint:
    'This format requires a configured conversion provider (for example, Gotenberg behind an authenticated backend) to convert it to PDF for preview.',
  unsupportedTitle: 'Unsupported format',
  passwordTitle: 'Password-protected PDF',
  passwordDescription: 'Enter the password to unlock and view this document.',
  passwordPlaceholder: 'Document password',
  passwordSubmit: 'Unlock',
  passwordIncorrect: 'Incorrect password. Please try again.',
  mediaUnsupported: 'This browser cannot play this media format or codec.',
  sheetTabsLabel: 'Spreadsheet sheets',
  readonlyBadge: 'Read-only',
  formatMismatch: 'Content type differs from file extension.',
  truncatedPreview: 'Preview truncated for performance. Download to inspect the full file.',
  rowsCount: 'rows',
  fidelityNoteWord: 'DOCX rendered in browser; complex Word layouts may differ slightly.',
  fidelityNotePptx: 'PPTX rendered in browser; animations and SmartArt are not supported.',
};

const ES: ViewerTranslations = {
  viewerLabel: 'Visor de documentos',
  toolbarLabel: 'Barra de herramientas del documento',
  loading: 'Cargando documento…',
  emptyState: 'Seleccione o proporcione un documento para previsualizar.',
  previousPage: 'Página anterior',
  nextPage: 'Página siguiente',
  pageInput: 'Página actual',
  ofPages: 'de',
  zoomOut: 'Reducir zoom',
  zoomIn: 'Ampliar zoom',
  zoomReset: 'Restablecer zoom (100%)',
  fitWidth: 'Ajustar al ancho',
  fitPage: 'Ajustar a la página',
  rotateLeft: 'Rotar a la izquierda',
  rotateRight: 'Rotar a la derecha',
  thumbnails: 'Mostrar u ocultar miniaturas',
  fullscreen: 'Pantalla completa',
  exitFullscreen: 'Salir de pantalla completa',
  download: 'Descargar documento',
  print: 'Imprimir documento',
  rawToggle: 'Ver código fuente',
  renderedToggle: 'Ver vista renderizada',
  retry: 'Reintentar',
  errorTitle: 'No se pudo mostrar el documento',
  conversionRequiredTitle: 'Conversión requerida',
  conversionRequiredHint:
    'Este formato requiere un proveedor de conversión configurado (por ejemplo, Gotenberg detrás de un backend autenticado) para convertirlo a PDF antes de visualizarlo.',
  unsupportedTitle: 'Formato no compatible',
  passwordTitle: 'PDF protegido con contraseña',
  passwordDescription: 'Ingrese la contraseña para desbloquear y visualizar este documento.',
  passwordPlaceholder: 'Contraseña del documento',
  passwordSubmit: 'Desbloquear',
  passwordIncorrect: 'Contraseña incorrecta. Inténtelo de nuevo.',
  mediaUnsupported: 'Este navegador no puede reproducir este formato o códec multimedia.',
  sheetTabsLabel: 'Hojas de cálculo',
  readonlyBadge: 'Solo lectura',
  formatMismatch: 'El contenido real difiere de la extensión del archivo.',
  truncatedPreview:
    'Vista previa recortada por rendimiento. Descargue el archivo para verlo completo.',
  rowsCount: 'filas',
  fidelityNoteWord:
    'DOCX renderizado en navegador; diseños complejos de Word pueden variar ligeramente.',
  fidelityNotePptx:
    'PPTX renderizado en navegador; las animaciones y SmartArt no están soportados.',
};

const DICTIONARIES: Record<ViewerLanguage, ViewerTranslations> = { en: EN, es: ES };

export function getTranslations(language: ViewerLanguage): ViewerTranslations {
  return DICTIONARIES[language] ?? EN;
}

export function normalizeLanguage(value: string | null | undefined): ViewerLanguage {
  if (!value) return 'en';
  return value.toLowerCase().startsWith('es') ? 'es' : 'en';
}
