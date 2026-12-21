import { RendererRegistry } from './registry.js';

/**
 * Creates the default registry using exclusively dynamic `import()` factories
 * so zero renderer engines are loaded into the initial bundle.
 */
export function createDefaultRegistry(): RendererRegistry {
  const registry = new RendererRegistry();

  registry.register({
    id: 'pdf',
    formats: ['pdf'],
    priority: 100,
    factory: async () => {
      const { PdfRenderer } = await import('../renderers/pdf/index.js');
      return new PdfRenderer();
    },
  });

  registry.register({
    id: 'word',
    formats: ['docx'],
    priority: 100,
    factory: async () => {
      const { WordRenderer } = await import('../renderers/word/index.js');
      return new WordRenderer();
    },
  });

  registry.register({
    id: 'spreadsheet',
    formats: ['xlsx', 'xls', 'csv'],
    priority: 100,
    factory: async () => {
      const { SpreadsheetRenderer } = await import('../renderers/spreadsheet/index.js');
      return new SpreadsheetRenderer();
    },
  });

  registry.register({
    id: 'image',
    formats: ['png', 'jpeg', 'webp', 'gif', 'bmp', 'svg'],
    priority: 100,
    factory: async () => {
      const { ImageRenderer } = await import('../renderers/image/index.js');
      return new ImageRenderer();
    },
  });

  registry.register({
    id: 'text',
    formats: ['txt', 'json', 'xml', 'log', 'markdown'],
    priority: 90,
    factory: async () => {
      const { TextRenderer } = await import('../renderers/text/index.js');
      return new TextRenderer();
    },
  });

  registry.register({
    id: 'pptx',
    formats: ['pptx'],
    priority: 100,
    factory: async () => {
      const { PptxRenderer } = await import('../renderers/pptx/index.js');
      return new PptxRenderer();
    },
  });

  registry.register({
    id: 'media',
    formats: ['mp4', 'webm', 'mp3', 'wav'],
    priority: 100,
    factory: async () => {
      const { MediaRenderer } = await import('../renderers/media/index.js');
      return new MediaRenderer();
    },
  });

  return registry;
}

export const defaultRendererRegistry = createDefaultRegistry();
