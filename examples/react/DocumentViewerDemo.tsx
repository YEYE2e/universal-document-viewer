import React, { useEffect, useRef, useState } from 'react';
import 'universal-document-viewer';
import type {
  DocumentErrorEventDetail,
  DocumentLoadedEventDetail,
  DocumentViewerElement,
} from 'universal-document-viewer';

declare global {
  namespace JSX {
    interface IntrinsicElements {
      'document-viewer': React.DetailedHTMLProps<
        React.HTMLAttributes<DocumentViewerElement> & {
          src?: string;
          filename?: string;
          theme?: 'light' | 'dark' | 'auto';
          language?: 'en' | 'es';
          toolbar?: boolean | string;
          readonly?: boolean;
          'fit-mode'?: 'auto' | 'width' | 'page' | 'actual';
          'allow-download'?: boolean | string;
          'allow-print'?: boolean | string;
        },
        DocumentViewerElement
      >;
    }
  }
}

export function DocumentViewerDemo(): React.JSX.Element {
  const viewerRef = useRef<DocumentViewerElement | null>(null);
  const [status, setStatus] = useState('Idle');
  const [theme, setTheme] = useState<'light' | 'dark' | 'auto'>('auto');

  useEffect(() => {
    const el = viewerRef.current;
    if (!el) return;

    const onLoaded = (e: CustomEvent<DocumentLoadedEventDetail>) => {
      setStatus(`Loaded ${e.detail.filename} (${e.detail.pageCount} page(s))`);
    };
    const onError = (e: CustomEvent<DocumentErrorEventDetail>) => {
      setStatus(`Error [${e.detail.code}]: ${e.detail.message}`);
    };

    el.addEventListener('document-loaded', onLoaded);
    el.addEventListener('document-error', onError);
    return () => {
      el.removeEventListener('document-loaded', onLoaded);
      el.removeEventListener('document-error', onError);
    };
  }, []);

  return (
    <section>
      <div style={{ display: 'flex', gap: 12, marginBottom: 12, alignItems: 'center' }}>
        <button type="button" onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}>
          Toggle Theme ({theme})
        </button>
        <input
          type="file"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void viewerRef.current?.load(file);
          }}
        />
        <span>{status}</span>
      </div>

      <document-viewer
        ref={viewerRef}
        src="/documents/sample.pdf"
        filename="sample.pdf"
        theme={theme}
        toolbar="true"
        readonly
        fit-mode="width"
        style={{ width: '100%', height: '620px' }}
      />
    </section>
  );
}
