# Changelog

All notable changes to `universal-document-viewer` will be documented in this file.
This project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html) and [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.2.0] - 2026-12-21

### Added

- **Direct browser PowerPoint (`.pptx`) renderer** (`src/renderers/pptx/`) with zero new runtime dependencies: 16:9/custom slide dimensions, themes, slide masters/layouts, placeholders, solid/gradient/image backgrounds, 19+ SVG preset geometries + custom paths, rotation/flip/alpha transparency, `<p:grpSp>` grouped transforms, tables with `gridSpan`/`rowSpan`, connectors with arrowheads and dashed strokes, cropped/rounded images, lazy slide mounting via `IntersectionObserver`, SVG thumbnails, zoom, fit modes, and fullscreen.
- **Shared zero-dependency OOXML foundation** (`src/ooxml/`): pure-TS XML parser (Web Worker and Node safe), ECMA-376 unit conversions, theme/indexed/tint color resolver, and relationship path resolver.
- **Excel OOXML visual fidelity engine** (`src/renderers/spreadsheet/ooxml-xlsx.ts` & `charts.ts`): background fills, font families/sizes/colors, bold/italic/underline/strike, borders/styles, horizontal & vertical alignment (`justifyContent`), `wrapText`, indent, merged cells, custom column widths/row heights, hidden rows/columns, currency/date/percent formats, Excel theme colors + HSL tints + indexed palette `0..65`, conditional formatting (`cellIs`, `containsText`, `aboveAverage`, `top10`, `colorScale`, `dataBar` smooth gradients), embedded anchored PNG/SVG images, and lightweight native SVG charts (`bar`, `column`, `line`, `pie`, `area`) with rounded Y-axis ticks.
- **Word OOXML layout reconciliation** (`src/renderers/word/ooxml-layout-fix.ts`): fixes `docx-preview` floating image bugs (`wrapSquare`/`wrapTight`/`wrapThrough`/`wrapTopAndBottom`/`wrapNone`), `behindDoc` z-index stacking, paragraph-anchored vertical origin, cross-browser `overflow: hidden` `srcRect` crops, rotated inline axis-aligned bounding-box margins, exact paper dimensions, and unclipped sizer+scale zoom.
- **Optional `preferConversionFormats` property** on `<document-viewer>` so hosts can opt in to routing PPTX/DOCX through `ConversionProvider` (e.g., Gotenberg) for ultra-complex files without losing direct browser viewing.
- **Authentic LibreOffice `26.8.2.2` reference generator** (`scripts/generate-office-references.mjs`), rich synthetic fixtures (`excel-styled.xlsx`, `word-layout.docx`, `presentation.pptx`, `image-wide.png`, `image-tall.png`, `sample.odp`), visual regression E2E suite (`tests/e2e/visual-fidelity.spec.ts`), and side-by-side LibreOffice comparison toggle in the interactive demo (`npm run demo`).
- **ADRs**: [ADR-007](docs/adr/ADR-007-excel-ooxml-fidelity-engine.md), [ADR-008](docs/adr/ADR-008-word-layout-and-image-reconciliation.md), and [ADR-009](docs/adr/ADR-009-direct-pptx-browser-renderer.md).
- **Visual comparison report**: [docs/v0.2.0-visual-comparison.md](docs/v0.2.0-visual-comparison.md).

### Changed

- Upgraded Spreadsheet renderer from HTML `<table>` to true 2D CSS Grid virtualization (sticky pinned row/col headers, binary-search cumulative offsets) keeping workbook colors on a faithful light-paper palette even when viewer dark mode is active (unused viewport gutter blends with dark chrome).
- Upgraded `ImageRenderer` with exact rotated bounding frame (`.udv-image-frame`), safe `margin: auto` centering, `image-orientation: from-image`, `img.decode()` for EXIF, and `ResizeObserver` for `MudDialog`/`MudTabs` dynamic resizing.
- Changed `FORMAT_CATEGORIES.pptx` from `'convertible'` to `'presentation'`; legacy `.ppt`, `.doc`, `.odt`, `.ods`, and `.odp` remain on `ConversionProvider`.
- Updated Blazor & MudBlazor showcase (`Home.razor`) with a `PowerPoint (PPTX)` tab and rich `word-layout.docx` / `excel-styled.xlsx` fixtures.

## [0.1.1] - 2026-12-21

### Fixed

- **File/ContentProvider filename precedence**: `load(file)` now prefers `options?.filename`, `File.name`, or `ContentProvider.filename` over a stale `filename` HTML attribute.
- **DOCX visual fidelity (light & dark themes)**: overrode `docx-preview`'s injected gray wrapper background to blend with `--udv-bg`, added breathable table cell padding fallback, and clamped `fit-mode="width"` zoom to avoid horizontal clipping.
- **Explicit resource teardown**: zeroed PDF canvas backing buffers (`width = 0; height = 0`) and cleared `activeBytes`, `lastSource`, viewport, sidebar, and sheet tabs synchronously on `disconnect` / `destroy`.
- **Reconnect listener guard**: prevented duplicate `keydown` / `fullscreenchange` listeners when `<document-viewer>` is moved and reconnected in the DOM.
- **Blazor demo DX**: added `Properties/launchSettings.json` (`ASPNETCORE_ENVIRONMENT=Development`) and `Components/Pages/Error.razor` so `dotnet run` works out-of-the-box.

### Added

- Interactive local drag-and-drop demo app (`npm run demo`) under `examples/demo/` covering file selection, drag & drop, all 22 format & security sample buttons, live configuration controls, Document Inspector, Events Console, and authenticated PDF loading.
- Independent audit script (`scripts/audit-v010.mjs`) and report (`docs/audit-v0.1.0.md`) verifying release artifacts, subpath loading, lazy-loading wire bytes, large documents (50-page PDF, 25k-row XLSX, 2 MB log), 100-cycle memory stability, auth flows, malicious documents, and Blazor/MudBlazor stress checks.

## [0.1.0] - 2026-12-21

### Added

- Native autonomous Web Component `<document-viewer>` with zero runtime dependencies in the core, open Shadow DOM, `ElementInternals` accessibility semantics/states, CSS custom properties (`--udv-*`), `::part()` hooks, `@layer`, and `@container` responsive queries.
- Light, dark, and automatic theming (`color-scheme`, `light-dark()`, `prefers-color-scheme` fallback; no `:host-context()`).
- Internationalization in English (`en`) and Spanish (`es`).
- Magic-byte and archive-structure format detection resisting spoofed extensions and MIME types.
- Dynamic `RendererRegistry` with lazy `import()` factories and code-splitting per renderer:
  - **PDF** (`pdfjs-dist` v6): Web Worker parsing, on-demand `IntersectionObserver` rendering, selectable `TextLayer`, zoom, fit-width/fit-page, rotation, lazy thumbnails, password prompt, HTTP Range support, print.
  - **Word DOCX** (`docx-preview` + `jszip`): headers, footers, footnotes, tables, images, page breaks, ZIP bomb guard, and DOM post-sanitization.
  - **Spreadsheets XLSX / XLS / CSV** (`@e965/xlsx` in Web Worker): virtualized scrolling grid, sticky row/column headers, sheet tabs, merged cells, CSV raw/grid toggle, macros and formulas disabled.
  - **Images** (PNG, JPEG, WebP, GIF, BMP, SVG): native raster rendering, DOMPurify-sanitized SVG rendered exclusively inside `<img>` via Blob URL, zoom, fit modes, rotation.
  - **Text & Code** (TXT, JSON, XML, LOG, Markdown): safe `textContent` rendering, JSON/XML formatting with raw toggle, line-numbered log view, and sanitized Markdown via `marked` + native Sanitizer API / DOMPurify fallback.
  - **Media** (MP4, WebM, MP3, WAV): native `<video>` / `<audio>` elements with codec fallback notice.
- Optional `ConversionProvider` contract and `GotenbergConversionProvider` reference implementation for `pptx`, `ppt`, `doc`, `odt`, `ods`, and `odp`, plus local `docker/gotenberg/docker-compose.yml`.
- Security guards: URL scheme validator, configurable file size limit, pure-TS ZIP central directory inspector (entry count, uncompressed size, compression ratio, path traversal), sanitization for HTML/SVG/DOCX, and auth without HTML attribute tokens.
- Dual ESM builds (`dist/` for npm bundlers, `dist/standalone/` for no-bundler/Blazor hosts) with subpath-safe asset/worker resolution and TypeScript declarations.
- Optional .NET 10 Razor Class Library (`UniversalDocumentViewer.Blazor`) and interactive Blazor Web App + MudBlazor 9.16.0 showcase (`MudPaper`, `MudDialog`, `MudTabs`, `MudDrawer`, `MudCard`, dark mode sync, protected `byte[]` loading).
- Framework integration examples for Vanilla JS, React, Vue, Angular, and Blazor/MudBlazor.
- Unit, integration, cross-browser Playwright E2E tests (Chromium, Firefox, WebKit), package tarball verification, reproducible bundle & runtime benchmarks, and GitHub Actions CI.
- English and Spanish READMEs, ADRs (`docs/adr/`), custom renderer guide, .NET/Blazor guide, deployment/conversion guide, `SECURITY.md`, `CONTRIBUTING.md`, and `THIRD_PARTY_NOTICES.md`.
