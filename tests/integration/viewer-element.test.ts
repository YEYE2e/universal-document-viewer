import { describe, expect, it } from 'vitest';
import '../../src/index.js';
import type {
  DocumentErrorEventDetail,
  DocumentLoadedEventDetail,
  DocumentViewerElement,
} from '../../src/index.js';

function createViewer(): DocumentViewerElement {
  const el = document.createElement('document-viewer') as DocumentViewerElement;
  document.body.append(el);
  return el;
}

describe('document-viewer integration', () => {
  it('registers the custom element and opens a shadow root', () => {
    expect(customElements.get('document-viewer')).toBeDefined();
    const el = createViewer();
    expect(el.shadowRoot).not.toBeNull();
    expect(el.shadowRoot?.mode).toBe('open');
    el.remove();
  });

  it('loads plain text via Blob and emits bubbling composed document-loaded event', async () => {
    const el = createViewer();
    let received: DocumentLoadedEventDetail | undefined;
    document.addEventListener(
      'document-loaded',
      (e) => {
        received = (e as CustomEvent<DocumentLoadedEventDetail>).detail;
      },
      { once: true },
    );

    const blob = new Blob(['Hello from integration test\n<script>alert(1)</script>'], {
      type: 'text/plain',
    });
    await el.load(blob, { filename: 'note.txt' });

    const loaded = received as DocumentLoadedEventDetail | undefined;
    expect(loaded).toBeDefined();
    expect(loaded?.format).toBe('txt');
    expect(loaded?.rendererId).toBe('text');
    expect(el.shadowRoot?.querySelector('script')).toBeNull();
    expect(el.shadowRoot?.querySelector('pre')?.textContent).toContain('<script>alert(1)</script>');
    el.remove();
  });

  it('emits CONVERSION_REQUIRED for ODP when no conversion provider is configured', async () => {
    const el = createViewer();
    let err: DocumentErrorEventDetail | undefined;
    el.addEventListener(
      'document-error',
      (e) => {
        err = (e as CustomEvent<DocumentErrorEventDetail>).detail;
      },
      { once: true },
    );

    const JSZip = (await import('jszip')).default;
    const zip = new JSZip();
    zip.file('mimetype', 'application/vnd.oasis.opendocument.presentation', { compression: 'STORE' });
    zip.file('content.xml', '<office:document-content/>');
    const bytes = await zip.generateAsync({ type: 'uint8array' });

    await el.load(bytes, { filename: 'slides.odp' });
    expect((err as DocumentErrorEventDetail | undefined)?.code).toBe('CONVERSION_REQUIRED');
    el.remove();
  });

  it('routes PPTX through conversionProvider when preferConversionFormats includes pptx', async () => {
    const el = createViewer();
    let convertedCalled = false;
    el.preferConversionFormats = ['pptx'];
    el.conversionProvider = {
      name: 'mock',
      supportedFormats: ['pptx'],
      convert: async () => {
        convertedCalled = true;
        throw new Error('Mock conversion invoked');
      },
    };
    const JSZip = (await import('jszip')).default;
    const zip = new JSZip();
    zip.file('ppt/presentation.xml', '<p/>');
    const bytes = await zip.generateAsync({ type: 'uint8array' });

    await el.load(bytes, { filename: 'deck.pptx' });
    expect(convertedCalled).toBe(true);
    el.remove();
  });

  it('emits EMPTY_FILE for 0-byte document', async () => {
    const el = createViewer();
    let err: DocumentErrorEventDetail | undefined;
    el.addEventListener('document-error', (e) => {
      err = (e as CustomEvent<DocumentErrorEventDetail>).detail;
    });

    await el.load(new Uint8Array(0), { filename: 'empty.pdf' });
    expect((err as DocumentErrorEventDetail | undefined)?.code).toBe('EMPTY_FILE');
    el.remove();
  });

  it('supports multiple independent instances simultaneously', async () => {
    const a = createViewer();
    const b = createViewer();
    a.language = 'en';
    b.language = 'es';
    a.theme = 'light';
    b.theme = 'dark';

    await Promise.all([
      a.load(new TextEncoder().encode('Alpha'), { filename: 'alpha.txt' }),
      b.load(new TextEncoder().encode('Beta'), { filename: 'beta.txt' }),
    ]);

    expect(a.shadowRoot?.textContent).toContain('Alpha');
    expect(b.shadowRoot?.textContent).toContain('Beta');
    expect(a.language).toBe('en');
    expect(b.language).toBe('es');
    a.remove();
    b.remove();
  });

  it('prefers File.name over a stale filename attribute when loading a local file', async () => {
    const el = createViewer();
    el.setAttribute('filename', 'old-report.pdf');
    let loadedName = '';
    el.addEventListener('document-loaded', (e) => {
      loadedName = (e as CustomEvent<DocumentLoadedEventDetail>).detail.filename;
    });

    const file = new File(['dropped text payload'], 'dropped-note.txt', { type: 'text/plain' });
    await el.load(file);

    expect(loadedName).toBe('dropped-note.txt');
    el.remove();
  });

  it('handles disconnect and reconnect cleanly without listener errors', async () => {
    const el = createViewer();
    await el.load(new TextEncoder().encode('First'), { filename: 'first.txt' });
    el.remove();
    document.body.append(el);
    await el.load(new TextEncoder().encode('Second'), { filename: 'second.txt' });
    expect(el.shadowRoot?.querySelector('pre')?.textContent).toContain('Second');
    el.remove();
  });
});
