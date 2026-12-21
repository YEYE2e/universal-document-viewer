# Custom Renderers Guide

`universal-document-viewer` uses a dynamic `RendererRegistry` so new document formats can be added or overridden without modifying the core element.

## Implementing `DocumentRenderer`

```typescript
import type {
  DocumentRenderer,
  LoadDocumentMetadata,
  RendererCapabilities,
  RendererContext,
} from 'universal-document-viewer';

export class CustomTiffRenderer implements DocumentRenderer {
  readonly id = 'custom-tiff';
  readonly supportedFormats = ['unknown'] as const;
  private container: HTMLElement | null = null;

  getCapabilities(): RendererCapabilities {
    return {
      pagination: true,
      zoom: true,
      rotation: true,
      fitModes: ['auto', 'width', 'page', 'actual'],
      print: true,
      download: true,
      thumbnails: false,
      sheets: false,
      textSelection: false,
      rawToggle: false,
      mediaControls: false,
    };
  }

  async load(context: RendererContext): Promise<LoadDocumentMetadata> {
    this.container = context.container;
    // Parse context.bytes respecting context.abortSignal
    return { pageCount: 1, zoom: 1, rotation: 0 };
  }

  async render(): Promise<void> {
    if (!this.container) return;
    // Render safely into this.container (never inject unsanitized HTML)
  }

  destroy(): void {
    this.container?.replaceChildren();
    this.container = null;
  }
}
```

## Registering Globally or Per Instance

Use a dynamic `import()` factory so your renderer stays code-split:

```typescript
import { defaultRendererRegistry } from 'universal-document-viewer';

defaultRendererRegistry.register({
  id: 'custom-markdown',
  formats: ['markdown'],
  priority: 200, // Overrides default (priority 90)
  factory: async () => {
    const { MyMarkdownRenderer } = await import('./my-markdown-renderer');
    return new MyMarkdownRenderer();
  },
});
```

For per-instance isolation:

```typescript
const viewer = document.querySelector('document-viewer');
const customRegistry = defaultRendererRegistry.clone();
customRegistry.register({ /* ... */ });
viewer.rendererRegistry = customRegistry;
```

## Checklist

- Respect `context.abortSignal` for cancellable work.
- Revoke any created `ObjectURL`s and terminate any `Worker`s inside `destroy()`.
- Sanitize all untrusted HTML/SVG before inserting into the DOM.
- Keep `getCapabilities()` accurate so the toolbar shows only supported controls.
