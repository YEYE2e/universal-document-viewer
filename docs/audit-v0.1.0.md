# Independent Audit Report — `v0.1.0` & `v0.1.1` Fixes

- **Date**: 2026-12-21
- **Target audited**: Published GitHub Release `v0.1.0` (`universal-document-viewer-0.1.0.tgz` and `universal-document-viewer-standalone-v0.1.0.zip`), re-verified after fixes for `v0.1.1`.
- **Reproducible script**: `node scripts/audit-v010.mjs` (and `--post-fix`)
- **Raw JSON evidence**: [`benchmarks/audit-results-v010.json`](../benchmarks/audit-results-v010.json) and [`benchmarks/audit-results-v011.json`](../benchmarks/audit-results-v011.json)

## Summary

| Audit Area | `v0.1.0` | `v0.1.1` (post-fix) |
| --- | --- | --- |
| Release artifacts installable (`npm install` + `tsc --noEmit` on `.d.ts`) | **PASS** (`3,375,579 B` `.tgz`, `2,380,566 B` `.zip`) | **PASS** |
| Subpath deployment (`/portal/docs/v1/udv/`) | **PASS** (`0` HTTP 4xx/5xx) | **PASS** (`0` HTTP 4xx/5xx) |
| Lazy loading & code splitting (wire bytes per format) | **PASS** (zero cross-renderer loads) | **PASS** |
| Visual fidelity (PDF, DOCX, XLSX light & dark) | **Defect found** (DOCX gray wrapper, cramped table cells, 150% edge clip) | **FIXED & PASS** |
| Large documents (50p PDF, 25k-row XLSX, 2 MB log) | **Defect found** (`log_2mb` retained `23,933` nodes / `15` listeners immediately post-destroy) | **FIXED & PASS** (`18` nodes, `0` listeners, `1.22 MB` heap) |
| 100-cycle memory leak stress test | **PASS** (`+0.91 MB` delta, `0` listener delta) | **PASS** (`+0.92 MB` delta) |
| Authenticated & private documents (401, Bearer callback, Cookie, custom fetch, `ContentProvider`) | **PASS** (`0` token leaks) | **PASS** (`0` token leaks) |
| Malicious document security battery (SVG/MD XSS, DOCX `javascript:` link, ZIP traversal, zip bomb, spoofed PDF, `javascript:` URL, oversized cap) | **PASS** | **PASS** |
| `File.name` precedence over stale `filename` attribute | **FAIL** (`old-report.pdf` instead of `dropped-note.txt`) | **FIXED & PASS** (`dropped-note.txt`) |
| Reconnect listener duplication guard | **Hardened** | **FIXED** (`hostListenersBound`) |
| Blazor + MudBlazor (`MudTabs` × 6, `MudDialog` × 5, `MudDrawer`, `MudPaper`, `MudCard`) | **DX gap** (required manual `ASPNETCORE_ENVIRONMENT=Development`) | **FIXED & PASS** (`launchSettings.json` + `Error.razor`, `0` console errors) |

## Per-Format Lazy Loading Wire Bytes (`dist/standalone/`, `v0.1.0`)

| Format opened | Assets fetched | Total raw bytes | Heavy engines fetched |
| --- | --- | --- | --- |
| `sample.png` | `index.js` + core utils + `image-*.js` | `92,963 B` | None |
| `sample.txt` | `index.js` + core utils + `text-*.js` | `93,325 B` | None |
| `sample.wav` | `index.js` + core utils + `media-*.js` | `90,264 B` | None |
| `clean.svg` | `index.js` + core utils + `image-*.js` + `purify.es-*.js` | `133,220 B` | DOMPurify only |
| `sample.md` | `index.js` + core utils + `text-*.js` + `marked.esm-*.js` | `168,375 B` | Marked only |
| `sample.docx` | `index.js` + core utils + `word-*.js` + `docx-preview-*.js` | `320,982 B` | `docx-preview` only |
| `sample.xlsx` | `index.js` + core utils + `spreadsheet-*.js` + `workers/spreadsheet.worker-*.js` | `455,355 B` | SheetJS worker only |
| `sample.pdf` | `index.js` + core utils + `pdf-*.js` + `pdfjs-dist` chunk + `workers/pdf.worker.min.mjs` | `1,933,796 B` | PDF.js + worker only |

## Large Document Stress Metrics (`v0.1.1`)

| Document | Size | Load + Render | Active DOM / Heap | Post-Destroy DOM / Heap |
| --- | --- | --- | --- | --- |
| 50-page PDF | `96.9 KB` | `304.9 ms` | `329` nodes / `2.18 MB` | `18` nodes / `2.13 MB` (`0` listeners) |
| 25,000-row XLSX | `7.09 MB` | `798.0 ms` | **`49` table rows** / `850` nodes / `6.02 MB` | `18` nodes / `1.25 MB` (`0` listeners) |
| 2 MB LOG | `2.10 MB` | `101.1 ms` | `4,762` capped lines / `23,933` nodes / `1.44 MB` | `18` nodes / `1.22 MB` (`0` listeners) |

## 100-Cycle Memory Stability (`v0.1.1`)

Opening and destroying 100 consecutive documents across PDF, DOCX, XLSX, PNG, SVG, Markdown, and WAV:

| Cycle | Heap (post-GC) |
| --- | --- |
| 0 (warm baseline) | `3.80 MB` |
| 25 | `4.23 MB` |
| 50 | `4.47 MB` |
| 75 | `4.67 MB` |
| 100 | `4.72 MB` (**`+0.92 MB` delta**) |

## Visual Fidelity Evidence

- [`docs/screenshots/audit/audit-pdf.png`](screenshots/audit/audit-pdf.png)
- [`docs/screenshots/audit/audit-docx-light.png`](screenshots/audit/audit-docx-light.png) (fixed: clean backdrop, padded table cells, no horizontal clip)
- [`docs/screenshots/audit/audit-docx-dark.png`](screenshots/audit/audit-docx-dark.png) (fixed: no harsh gray wrapper in dark mode)
- [`docs/screenshots/audit/audit-xlsx-light.png`](screenshots/audit/audit-xlsx-light.png)
- [`docs/screenshots/audit/audit-xlsx-dark.png`](screenshots/audit/audit-xlsx-dark.png)
- [`docs/screenshots/demo-app.png`](screenshots/demo-app.png) (interactive drag-and-drop demo app)
