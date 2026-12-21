import { registerDocumentViewer } from './components/document-viewer.js';

export * from './core-entry.js';

// SSR-safe automatic registration when imported directly in browser environments
if (typeof window !== 'undefined' && typeof customElements !== 'undefined') {
  registerDocumentViewer('document-viewer');
}
