# ADR-002: Renderer Engine Selection

- **Status**: Accepted
- **Date**: 2026-12-21

## Context

Each document format requires a high-quality, maintained, browser-compatible rendering engine with a permissive license compatible with MIT distribution and no external CDN/cloud dependencies.

## Decision

| Category | Engine | License | Justification |
| --- | --- | --- | --- |
| PDF | `pdfjs-dist` (^6.5.438) | Apache-2.0 | Industry-standard Mozilla renderer; supports Web Worker parsing, HTTP Range requests, text selection, encryption/password prompts, and canvas rendering. |
| DOCX | `docx-preview` (^0.4.1) + `jszip` (^3.10.2) | Apache-2.0 / MIT | Pure browser DOCX-to-DOM rendering supporting tables, headers, footers, footnotes, images, and page breaks without LibreOffice. |
| XLSX / XLS / CSV | `@e965/xlsx` (^0.20.3) | Apache-2.0 | Maintained SheetJS Community Edition 0.20.3 package with zero transitive dependencies (avoids known CVEs present in legacy `xlsx@0.18.5`). Macros/formulas are never executed. Rendered through our custom virtualized grid in a Web Worker. |
| Markdown | `marked` (^18.4.2) | MIT | Lightweight, actively maintained Markdown parser; output is always passed through the Sanitizer API or DOMPurify. |
| HTML / SVG Sanitization | Native `Element.prototype.setHTML` + `dompurify` (^3.5.2) fallback | MPL-2.0 OR Apache-2.0 | Uses the native Sanitizer API where available; lazy-loads DOMPurify as fallback and for SVG sanitization rendered inside `<img>`. |
| Raster Images, Text, Media | Native browser primitives | N/A | Zero extra bundle weight (`<img>`, `textContent`, `<video>`, `<audio>`). |

## Consequences

- Every third-party engine is loaded exclusively via dynamic `import()` when a document of that format is requested.
- Initial core load stays free of PDF.js, docx-preview, SheetJS, marked, and DOMPurify.
- Compatible with MIT distribution of the library core (all third-party notices documented in `THIRD_PARTY_NOTICES.md`).
