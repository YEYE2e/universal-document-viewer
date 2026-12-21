# ADR-008: Word Layout and Image Reconciliation

- **Status**: Accepted
- **Date**: 2026-12-21

## Context

Manual testing and source inspection of `docx-preview@0.4.1` revealed the exact root causes of displaced and clipped Word images:

1. In `docx-preview.mjs`, `renderDrawing()` unconditionally sets `result.style.display = "inline-block"` and `result.style.position = "relative"`, overwriting `display: block` and `position` values computed by `parseDrawingWrapper()`.
2. `parseDrawingWrapper()` only checks `wrapTopAndBottom` and `wrapNone`; it ignores `wrapSquare`, `wrapTight`, `wrapThrough`, `distL`/`distR`/`distT`/`distB`, and discards `behindDoc`.
3. `posX.relative` and `posY.relative` (`page`, `margin`, `paragraph`, `line`) are parsed into local variables and never applied to CSS positioning.
4. `renderImage()` uses `clip-path: rect(...)`, which behaves inconsistently across browsers and zoom scales.
5. Our `v0.1.x` CSS had two contributing bugs: `section.udv-docx { max-width: 100%; }` shrunk paper widths on narrow containers (shifting absolute coordinates), and `table td/th { padding: 4px 8px; }` distorted tables containing images.

## Decision

Keep `docx-preview@0.4.1` as the base parser (still lighter and higher fidelity than `mammoth`, which discards layout/positioning), and add a dedicated **OOXML Layout Reconciliation pass** (`src/renderers/word/ooxml-layout-fix.ts`) that:

- Extracts exact `<w:drawing>` descriptors (anchor vs inline, `behindDoc`, `cx`/`cy`, `positionH`/`positionV` with `relativeFrom`/`align`/`posOffset`, wrap types, `dist*`, `srcRect`, `rot`, `flipH`/`flipV`) and section `pgSz`/`pgMar` from `word/document.xml`, `header*.xml`, and `footer*.xml`.
- Preserves exact OOXML paper dimensions (`max-width: none`) and removes global table cell padding overrides.
- Reconciles each rendered drawing container with proper `float`/`dist*` (for `wrapSquare`/`wrapTight`/`wrapThrough`), centered block (for `wrapTopAndBottom`), or `position: absolute` relative to `section` or `<p>` (for `wrapNone`, honoring `behindDoc` z-index and `relativeFrom="margin"` offsets).
- Replaces `clip-path: rect(...)` with a cross-browser `overflow: hidden` crop box.
- Switches zoom to a layout-sizer + `transform: scale()` pattern with a `ResizeObserver` so `fit-mode` never clips page edges or breaks inside `MudDialog`/`MudTabs`.

## Consequences

- Substantially improved image alignment, text wrapping, cropping, rotation, and paper proportions across Chromium, Firefox, and WebKit.
- Remaining Word limitations (complex floating multi-column wraps, tight polygonal wrap paths, SmartArt, WordArt, embedded fonts not present locally) are documented honestly; Gotenberg remains available as an optional conversion fallback.
