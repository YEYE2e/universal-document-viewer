# Universal Document Viewer (`v0.2.0`)

[Español](README.es.md) · [Security Policy](SECURITY.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md)

A **zero-dependency core** native Web Component (`<document-viewer>`) that renders PDF, Word (DOCX), spreadsheets (XLSX, XLS, CSV), PowerPoint (PPTX), images/SVG, text/code/Markdown, and native media with **dynamic lazy loading**, **Office OOXML visual fidelity**, **defense-in-depth security**, **no external CDNs**, and **first-class Blazor & MudBlazor compatibility**.

## Screenshots

| Excel Styled (Dark Chrome, Light Paper) | Word Layout & Floating Images | PowerPoint PPTX (Direct Browser) |
| --- | --- | --- |
| ![Excel Styled Dark](docs/screenshots/v020/excel-styled-dark.png) | ![Word Layout](docs/screenshots/v020/word-layout.png) | ![PowerPoint Slide 1](docs/screenshots/v020/pptx-slide1.png) |

See full before/after comparisons against LibreOffice `26.8.2.2` in [docs/v0.2.0-visual-comparison.md](docs/v0.2.0-visual-comparison.md).

## Key Features

- **Native Web Component**: Autonomous Custom Element with open Shadow DOM, `ElementInternals` accessibility semantics/states, `@layer`, and `@container` responsive queries.
- **Zero-dependency core**: `19.00 KB` gzip (`dist/standalone/index.js`, well below the `30 KB` budget). Format engines load exclusively via dynamic `import()` when needed.
- **Zero external CDNs or telemetry**: All chunks and Web Workers (`pdf.worker.min.mjs`, `spreadsheet.worker`) resolve locally relative to `import.meta.url` — safe for nested subpath deployments and air-gapped networks.
- **Defense-in-depth security**: Magic-byte detection, ZIP bomb guard, URL validation, strict SVG/Markdown/DOCX sanitization, macros/formulas disabled, and zero auth tokens in HTML attributes.
- **Theming & i18n**: Light, dark, and automatic (`color-scheme`, `light-dark()`, `prefers-color-scheme` fallback — no `:host-context()`), customizable via `--udv-*` CSS custom properties and `::part()` hooks. English (`en`) and Spanish (`es`).
- **Extensible**: Add new formats via `RendererRegistry` without modifying core code, and plug in optional server-side conversion via `ConversionProvider` (includes `GotenbergConversionProvider`).

## Installation

### Via npm

```bash
npm install universal-document-viewer
```

### Standalone / No-Bundler / Blazor

Use the self-contained ESM build in `dist/standalone/` (attached to GitHub Release `v0.2.0`) or reference the optional `UniversalDocumentViewer.Blazor` Razor Class Library.

## Local Interactive Demo (Drag & Drop)

Try all supported formats, drop local files, toggle themes/languages, and inspect live events:

```bash
npm run demo
# Open http://127.0.0.1:4180
```

Blazor & MudBlazor showcase:

```bash
npm run build
npm run fixtures:generate
npm run sync:blazor
dotnet run --project examples/blazor-mudblazor/UniversalDocumentViewer.MudDemo.csproj
# Open http://127.0.0.1:5189
```

## Quick Start

```html
<script type="module" src="./udv/index.js"></script>

<document-viewer
  src="/documents/procedure.docx"
  filename="procedure.docx"
  toolbar
  readonly
  theme="auto"
  style="width: 100%; height: 600px;"
></document-viewer>
```

### Imperative API (File / Blob / ArrayBuffer / ContentProvider)

```typescript
import 'universal-document-viewer';
import type { DocumentViewerElement } from 'universal-document-viewer';

const viewer = document.querySelector('document-viewer') as DocumentViewerElement;
await viewer.load(file);
```

## Supported Formats & Honest Limitations

| Format | Mode | Engine | Notes / Limitations |
| --- | --- | --- | --- |
| **PDF** | Direct | `pdfjs-dist` v6 | Web Worker, lazy page rendering (`IntersectionObserver`), selectable text layer, zoom, fit-width/fit-page, rotation, lazy thumbnails, password prompt, HTTP Range support, print. |
| **DOCX** | Direct | `docx-preview` + OOXML layout pass | Renders text, tables, images (inline, floating `wrapSquare`, `behindDoc` watermarks, rotated/cropped `srcRect`), headers, footers, footnotes, and page breaks with exact paper geometry. Complex SmartArt/tracked changes may differ slightly from Microsoft Word. |
| **XLSX, XLS, CSV** | Direct | `@e965/xlsx` + OOXML style/drawing engine | 2D CSS Grid virtualization (tested up to 25,000 rows), theme/indexed/tinted colors, fonts, borders, alignment, wraps, hidden rows/cols, conditional formatting (`cellIs`, `dataBar`, `colorScale`), embedded images, and lightweight SVG charts. Always preserves light-paper workbook colors in dark mode. Macros and formulas are never executed. |
| **PPTX** | Direct | Native OOXML PPTX renderer (lazy `12.29 KB` gzip) | Slides, themes/masters/layouts, solid/gradient/image backgrounds, 19+ preset shapes, rotation/alpha, `<p:grpSp>` groups, merged tables, connectors/arrowheads, cropped images, lazy mounting, and SVG thumbnails. Animations, transitions, and SmartArt are not supported. |
| **PNG, JPG/JPEG, WebP, GIF, BMP** | Direct | Native `<img>` | Exact rotated bounding frame, `image-orientation: from-image`, `ResizeObserver`, zoom, fit modes, rotation, print. |
| **SVG** | Direct (sanitized) | DOMPurify + `<img>` Blob URL | Double-isolated: active tags/attributes/external refs stripped, rendered strictly inside `<img>` (never inline DOM). |
| **TXT, JSON, XML, LOG** | Direct | Native `textContent` | Safe plain rendering; JSON/XML formatting with raw toggle; line-numbered log view (capped at 5,000 lines / 500 KB preview). |
| **Markdown** | Direct (sanitized) | `marked` + Sanitizer API / DOMPurify | Uses native `Element.prototype.setHTML` when available, strict DOMPurify fallback otherwise; raw toggle. |
| **MP4, WebM, MP3, WAV** | Direct | Native `<video>` / `<audio>` | Subject to browser codec support; shows fallback notice with download option if unsupported. |
| **PPT, DOC, ODT, ODS, ODP** | Conversion-assisted | Optional `ConversionProvider` | Requires explicit provider (e.g. Gotenberg) or shows clear fallback + download option. PPTX can also opt into conversion via `viewer.preferConversionFormats = ['pptx']`. |

## Compatibility Matrix

| Target | Status | Details |
| --- | --- | --- |
| **Chromium 161** | **Verified (E2E)** | 10/10 Playwright E2E tests passed |
| **Firefox 162** | **Verified (E2E)** | 10/10 Playwright E2E tests passed |
| **WebKit 27.2** | **Verified (E2E)** | 10/10 Playwright E2E tests passed |
| **.NET 10 Blazor + MudBlazor 9.16.0** | **Verified (Build + E2E)** | `MudPaper`, `MudDialog`, `MudTabs`, `MudDrawer`, `MudCard`, dark mode sync, `byte[]` loading |
| Edge (Chromium), Safari desktop/iOS, Chrome/Firefox Android | Expected compatible | Uses Baseline web APIs with fallbacks (no `:host-context()`) |
| React / Next.js, Vue / Nuxt, Angular, Svelte / SvelteKit, Astro, Lit | Expected compatible | See [docs/framework-integrations.md](docs/framework-integrations.md) & `examples/` |

## Public API

### Observed Attributes

| Attribute | Type | Default | Semantics |
| --- | --- | --- | --- |
| `src` | `string` | `null` | Document URL (`http:`, `https:`, `blob:`, or relative). |
| `filename` | `string` | `null` | Display name & format hint (verified against magic bytes). |
| `mime-type` | `string` | `null` | Optional MIME hint (verified against magic bytes). |
| `theme` | `'light' \| 'dark' \| 'auto'` | `'auto'` | Overrides automatic color scheme detection. |
| `toolbar` | boolean | `true` | Presence / `"true"` shows toolbar; `"false"` hides it. |
| `readonly` | boolean | `false` | Shows read-only badge (UX indicator, not DRM). |
| `allow-download` | boolean | `true` | Shows/enables download button (`"false"` hides it). |
| `allow-print` | boolean | `true` | Shows/enables print button (`"false"` hides it). |
| `initial-page` | `number` | `1` | Starting page for paginated documents. |
| `initial-zoom` | `number` | `1` | Initial zoom multiplier. |
| `language` | `'en' \| 'es'` | `'en'` | UI and ARIA localization. |
| `fit-mode` | `'auto' \| 'width' \| 'page' \| 'actual'` | `'auto'` | Initial fit mode. |
| `worker-base-url` | `string` | auto (`./workers/`) | Custom base URL for Web Workers if relocated. |

### Methods & JS Properties

- **Methods**: `load(source, options?)`, `reload()`, `clear()`, `destroy()`, `goToPage(page)`, `setZoom(zoom)`, `rotate(degrees)`, `print()`, `download()`, `getActiveRenderer()`.
- **JS Properties**: `requestConfig`, `conversionProvider`, `securityPolicy`, `rendererRegistry`, `workerBaseUrl`.

### Custom Events (all `{ bubbles: true, composed: true }`)

| Event | Cancelable | Detail Payload |
| --- | --- | --- |
| `document-loading` | No | `{ sourceType, filename, format? }` |
| `document-loaded` | No | `{ filename, format, category, mimeType, byteLength, pageCount, rendererId, capabilities, convertedFrom?, durationMs }` |
| `document-error` | No | `{ code, message, filename?, format?, statusCode?, recoverable }` |
| `document-page-change` | No | `{ page, totalPages }` |
| `document-zoom-change` | No | `{ zoom, fitMode }` |
| `document-download` | **Yes** | `{ filename, format }` |
| `document-print` | **Yes** | `{ filename, format }` |
| `document-destroyed` | No | `{ filename?, reason }` |

## Styling & Customization

Override inheritable `--udv-*` CSS custom properties on any ancestor or host element:

```css
document-viewer {
  --udv-bg: #f8fafc;
  --udv-surface: #ffffff;
  --udv-toolbar-bg: #ffffff;
  --udv-border: #e2e8f0;
  --udv-text: #0f172a;
  --udv-text-muted: #475569;
  --udv-accent: #2563eb;
  --udv-radius: 8px;
  --udv-font-family: system-ui, sans-serif;
  --udv-font-mono: ui-monospace, monospace;
}
```

Exposed CSS Parts: `container`, `toolbar`, `toolbar-group`, `button`, `title`, `badge`, `viewport`, `sidebar`, `sheet-tabs`, `status`, `error`.

## Authentication (No Tokens in HTML)

Never pass bearer tokens in `src` or HTML attributes. Use `requestConfig` or a custom `ContentProvider`:

```typescript
viewer.requestConfig = {
  credentials: 'include',
  headers: async () => ({ Authorization: `Bearer ${await getSessionToken()}` }),
};
await viewer.load('/api/documents/42');
```

## Blazor & MudBlazor Integration

Both direct `<document-viewer>` usage and the optional prerender-safe `<DocumentViewer>` Razor wrapper (`integrations/blazor/UniversalDocumentViewer.Blazor`) are supported without coupling the JS core to .NET.

```razor
<DocumentViewer
    Src="@DocumentUrl"
    FileName="@DocumentName"
    Theme="@(IsDarkMode ? "dark" : "light")"
    ReadOnly="true"
    Height="650px"
    OnLoad="@HandleLoad"
    OnError="@HandleError" />
```

See [docs/dotnet-blazor-guide.md](docs/dotnet-blazor-guide.md) and the full showcase in [examples/blazor-mudblazor/](examples/blazor-mudblazor/).

## Optional Conversion (Gotenberg)

```typescript
import { GotenbergConversionProvider } from 'universal-document-viewer/providers/gotenberg';

viewer.conversionProvider = new GotenbergConversionProvider({
  endpointUrl: '/api/documents/convert', // Your authenticated backend proxy
  credentials: 'include',
});
```

See [docs/deployment-and-conversion.md](docs/deployment-and-conversion.md) and [docker/gotenberg/docker-compose.yml](docker/gotenberg/docker-compose.yml).

## Performance (Measured)

Measured with `npm run bench:bundle` and `npm run bench:runtime` (Chromium 161, 2026-12-21):

### Bundle Sizes (`dist/standalone/`)

| Chunk | Raw | Gzip | Brotli |
| --- | --- | --- | --- |
| **`index.js` (initial core)** | **73.96 KB** | **17.58 KB** (budget `< 30 KB`) | **15.21 KB** |
| `chunks/image-*.js` | 4.93 KB | 1.85 KB | 1.57 KB |
| `chunks/text-*.js` | 5.28 KB | 2.00 KB | 1.70 KB |
| `chunks/word-*.js` | 5.80 KB | 2.20 KB | 1.86 KB |
| `chunks/spreadsheet-*.js` | 10.29 KB | 3.50 KB | 3.04 KB |
| `chunks/pdf-*.js` | 14.63 KB | 4.48 KB | 3.87 KB |
| `chunks/media-*.js` | 2.29 KB | 1.01 KB | 0.87 KB |
| `providers/gotenberg.js` | 3.11 KB | 1.34 KB | 1.14 KB |
| Lazy 3rd-party: `purify.es-*.js` (SVG / fallback) | 39.31 KB | 13.57 KB | 12.05 KB |
| Lazy 3rd-party: `marked.esm-*.js` (Markdown) | 73.29 KB | 19.49 KB | 17.46 KB |
| Lazy 3rd-party: `docx-preview-*.js` (DOCX) | 221.80 KB | 53.54 KB | 45.98 KB |
| Lazy 3rd-party: `workers/spreadsheet.worker-*.js` (XLSX/XLS/CSV) | 348.53 KB | 117.37 KB | 97.45 KB |
| Lazy 3rd-party: `chunks/pdf-*.js` (`pdfjs-dist`) | 545.88 KB | 143.44 KB | 116.02 KB |
| Lazy 3rd-party: `workers/pdf.worker.min.mjs` | 1242.10 KB | 371.18 KB | 303.60 KB |

### Runtime Timings & Memory Cycles

| Fixture | Size | Load + Render |
| --- | --- | --- |
| PNG (`sample.png`) | 351 B | **23.1 ms** |
| Markdown (`sample.md`) | 294 B | **39.3 ms** |
| DOCX (`sample.docx`) | 2.8 KB | **100.8 ms** |
| XLSX 5,000 rows (`large.xlsx`, virtualized) | 1.18 MB | **201.5 ms** |
| PDF 3 pages (`sample.pdf`, worker cold start) | 1.7 KB | **289.9 ms** |

Memory over 15 open/close cycles (PDF, PNG, Markdown): `10.01 MB → 12.09 MB` (`+2.09 MB` delta including cached dynamic chunks).

## Architecture & Documentation

- [ADR-001: Native Web Components Architecture](docs/adr/ADR-001-native-web-components-architecture.md)
- [ADR-002: Renderer Engine Selection](docs/adr/ADR-002-renderer-engine-selection.md)
- [ADR-003: PowerPoint & Legacy Conversion Strategy](docs/adr/ADR-003-powerpoint-and-legacy-conversion-strategy.md)
- [ADR-004: Security Model & Sanitization](docs/adr/ADR-004-security-model-and-sanitization.md)
- [ADR-005: Dual Distribution & Subpath Assets](docs/adr/ADR-005-dual-distribution-and-subpath-assets.md)
- [ADR-006: Blazor & MudBlazor Interop Design](docs/adr/ADR-006-blazor-mudblazor-interop-design.md)
- [Custom Renderers Guide](docs/custom-renderers.md) · [Framework Integrations](docs/framework-integrations.md) · [.NET & Blazor Guide](docs/dotnet-blazor-guide.md) · [Deployment & Conversion](docs/deployment-and-conversion.md)

## Security

See [SECURITY.md](SECURITY.md) for the full threat model, mitigations, residual risks, and dependency audit (`npm audit`: **0 vulnerabilities**; NuGet `NU1903` resolved by pinning `Microsoft.AspNetCore.Components.Web` `10.0.16`). Note that hiding download/print buttons is a UX convenience, **not DRM**, and Shadow DOM is **not a security boundary**.

## Roadmap (V0.2+)

- Optional direct PPTX renderer package (`@udv/renderer-pptx`)
- ZIP archive browser, TIFF, EML/MSG, and EPUB renderers
- In-document search, annotations, watermarks, OCR, and document comparison
- Digital signature inspection, advanced caching, streaming, and DMS SDK helpers

## License

[MIT](LICENSE) — see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for lazy renderer dependency licenses.
