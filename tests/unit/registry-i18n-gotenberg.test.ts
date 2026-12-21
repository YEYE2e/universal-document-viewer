import { describe, expect, it, vi } from 'vitest';
import { RendererRegistry } from '../../src/core/registry.js';
import { getTranslations, normalizeLanguage } from '../../src/core/i18n.js';
import { GotenbergConversionProvider } from '../../src/providers/gotenberg.js';
import { DocumentViewerError } from '../../src/core/errors.js';
import type { DocumentRenderer } from '../../src/types/index.js';

function createMockRenderer(id: string, formats: readonly ['txt']): DocumentRenderer {
  return {
    id,
    supportedFormats: formats,
    getCapabilities: () => ({
      pagination: false,
      zoom: false,
      rotation: false,
      fitModes: [],
      print: false,
      download: true,
      thumbnails: false,
      sheets: false,
      textSelection: true,
      rawToggle: false,
      mediaControls: false,
    }),
    load: async () => ({ pageCount: 1, zoom: 1, rotation: 0 }),
    render: async () => undefined,
    destroy: async () => undefined,
  };
}

describe('RendererRegistry', () => {
  it('supports priority override and dynamic custom renderer registration', async () => {
    const registry = new RendererRegistry();
    registry.register({
      id: 'default-txt',
      formats: ['txt'],
      priority: 10,
      factory: () => createMockRenderer('default-txt', ['txt']),
    });
    registry.register({
      id: 'custom-txt',
      formats: ['txt'],
      priority: 50,
      factory: () => createMockRenderer('custom-txt', ['txt']),
    });

    const resolved = await registry.resolve('txt');
    expect(resolved?.id).toBe('custom-txt');
    expect(registry.unregister('custom-txt')).toBe(true);
    expect((await registry.resolve('txt'))?.id).toBe('default-txt');
  });
});

describe('i18n', () => {
  it('normalizes language tags and returns English and Spanish dictionaries', () => {
    expect(normalizeLanguage('es-CO')).toBe('es');
    expect(normalizeLanguage('en-US')).toBe('en');
    expect(normalizeLanguage(null)).toBe('en');
    expect(getTranslations('es').viewerLabel).toBe('Visor de documentos');
    expect(getTranslations('en').viewerLabel).toBe('Document viewer');
  });
});

describe('GotenbergConversionProvider', () => {
  it('converts PPTX bytes to PDF via configured endpoint', async () => {
    const fakePdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(fakePdf, { status: 200, headers: { 'Content-Type': 'application/pdf' } }),
    );

    const provider = new GotenbergConversionProvider({
      endpointUrl: 'https://converter.internal.test/api/convert',
      fetch: mockFetch,
      headers: async () => ({ 'X-CSRF-Token': 'abc' }),
    });

    const res = await provider.convert(
      {
        bytes: new Uint8Array([1, 2, 3, 4]),
        filename: 'deck.pptx',
        mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        format: 'pptx',
      },
      new AbortController().signal,
    );

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(res.filename).toBe('deck.pdf');
    expect(res.mimeType).toBe('application/pdf');
    expect(res.bytes.byteLength).toBe(5);
  });

  it('rejects unsupported formats, HTTP errors, and oversized inputs', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(new Response('fail', { status: 502 }));
    const provider = new GotenbergConversionProvider({
      endpointUrl: 'https://converter.internal.test/api/convert',
      fetch: mockFetch,
      maxFileSizeBytes: 10,
    });

    await expect(
      provider.convert(
        { bytes: new Uint8Array([1]), filename: 'a.pdf', mimeType: 'application/pdf', format: 'pdf' },
        new AbortController().signal,
      ),
    ).rejects.toBeInstanceOf(DocumentViewerError);

    await expect(
      provider.convert(
        {
          bytes: new Uint8Array(20),
          filename: 'big.pptx',
          mimeType: 'application/octet-stream',
          format: 'pptx',
        },
        new AbortController().signal,
      ),
    ).rejects.toThrow(/limit/i);

    await expect(
      provider.convert(
        {
          bytes: new Uint8Array([1, 2]),
          filename: 'a.pptx',
          mimeType: 'application/octet-stream',
          format: 'pptx',
        },
        new AbortController().signal,
      ),
    ).rejects.toThrow(/502/);
  });
});
