# ADR-009: Direct Browser PowerPoint (PPTX) Renderer

- **Status**: Accepted
- **Date**: 2026-12-21

## Context

In `v0.1.x`, PPTX required an optional `ConversionProvider` (Gotenberg). For `v0.2.0`, users need direct client-side PPTX viewing without requiring Docker, LibreOffice, or external servers. We evaluated existing npm packages:

| Package | License | Unpacked Size | Dependencies | Tradeoffs |
| --- | --- | --- | --- | --- |
| `pptx-preview@1.0.7` | ISC | ~1.76 MB | `echarts`, `lodash`, `jszip`, `uuid`, `tslib` | Pulls heavy `echarts` + `lodash`, stale (Oct 2025), weak Shadow DOM encapsulation. |
| `pptxtojson@3.0.3` | MIT | ~6.89 MB | `txml`, `jszip`, `tinycolor2` | Parser only (no slide renderer). |
| `pptxviewjs@1.2.0` | MIT | ~4.78 MB | None declared | Canvas-only rendering (no selectable text layer, large single bundle). |
| **Native OOXML renderer (`src/renderers/pptx/`)** | MIT | **~15–20 KB gzip lazy chunk** | Reuses `jszip` + `src/ooxml/` | Selectable text, crisp SVG shapes, exact slide aspect ratios, lazy slide mounting, thumbnails, zero external deps, full security control. |

## Decision

Implement a lazy-loaded native PresentationML/DrawingML renderer under `src/renderers/pptx/` supporting slides, slide masters/layouts, theme colors & fonts, solid/gradient/image backgrounds, preset geometric shapes (SVG), connectors with arrowheads, rich text & bullets, tables with `gridSpan`/`rowSpan`, images with `srcRect` cropping/rotation/flip/masking, grouped shapes (`<p:grpSp>`), thumbnails, zoom, fit modes, fullscreen, and lazy `IntersectionObserver` mounting.

Update `FORMAT_CATEGORIES.pptx` from `'convertible'` to `'presentation'` while keeping legacy `.ppt`, `.doc`, `.odt`, `.ods`, and `.odp` on `ConversionProvider`. Add an optional `preferConversionFormats` property on `<document-viewer>` so consumers with complex animated/SmartArt decks can still route `.pptx` through Gotenberg explicitly.

## Consequences

- PPTX works out-of-the-box offline with zero external services and zero new dependencies.
- Animations, transitions, complex 3D/combo charts, SmartArt, and embedded audio/video inside slides remain documented V0.2 limitations.
