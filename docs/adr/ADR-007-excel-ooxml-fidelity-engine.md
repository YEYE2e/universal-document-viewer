# ADR-007: Excel OOXML Visual Fidelity Engine

- **Status**: Accepted
- **Date**: 2026-12-21

## Context

In `v0.1.x`, `@e965/xlsx` (SheetJS Community Edition) parsed sheet values, formatted strings, and merged ranges, but SheetJS CE does **not** expose cell colors, fonts, borders, alignments, row heights, column widths, hidden rows/columns, conditional formatting, embedded images, or charts.

We evaluated three alternatives:

| Option | License | Unpacked Size | Maintenance | Key Tradeoffs |
| --- | --- | --- | --- | --- |
| `exceljs@4.4.0` | MIT | ~21.8 MB (9 deps incl. `archiver`, `tmp`, `unzipper`, `readable-stream`) | Last published Dec 2024 | Heavy Node-oriented transitive graph, slower browser worker load, still lacks chart rendering & complete theme tint resolution. |
| `xlsx-js-style@1.2.0` | Apache-2.0 | ~2.75 MB | Abandoned (May 2022) | Fork of legacy vulnerable `xlsx` with write-focused styles only; no conditional formatting, drawings, or charts. |
| **SheetJS CE + custom OOXML styles/drawings reader (`src/renderers/spreadsheet/ooxml-xlsx.ts`)** | Apache-2.0 / MIT | **0 new dependencies** (reuses `jszip` + `src/ooxml/`) | Active (maintained in-repo) | Full control over theme colors, tints, indexed colors, borders, alignments, conditional formatting (`cellIs`, `dataBar`, `colorScale`, `top10`, `aboveAverage`), anchored images, lightweight SVG charts, and **2D row+column virtualization** inside the Web Worker. |

## Decision

Keep `@e965/xlsx` inside `spreadsheet.worker.ts` for `.xls`, `.csv`, formatted number/date/currency display strings (`w`), and `!merges` (with `cellFormula: false, bookVBA: false, cellHTML: false`), and add a complementary pure-OOXML visual reader (`src/renderers/spreadsheet/ooxml-xlsx.ts`) for `.xlsx`.

The spreadsheet canvas always renders using Excel's paper-white cell palette regardless of the viewer's dark mode so workbook colors are never inverted. Both rows and columns are virtualized using cumulative pixel offsets derived from real column widths and row heights (hidden rows/columns collapse to `0px`).

## Consequences

- **Positive**: Zero new third-party dependencies, 0 vulnerabilities, dramatic fidelity upgrade, fast Web Worker parsing, and smooth 2D virtualization for 25,000-row workbooks.
- **Negative**: Complex Excel charts (3D, combo axes, trendlines), pivot tables, sparklines, and legacy binary `.xls` embedded styles remain documented limitations; Gotenberg conversion remains available for archival pixel-exact rendering.
