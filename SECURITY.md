# Security Policy

## Threat Model

`universal-document-viewer` treats **every document**—whether loaded from a URL, `File`, `Blob`, `ArrayBuffer`, or `ContentProvider`—as untrusted input.

Trust boundaries:

1. **Document bytes & metadata** (filename, MIME type, binary payload, ZIP entries).
2. **External URLs** (document source URLs, hyperlinks, embedded images/CSS).
3. **Optional conversion service** (Gotenberg or custom backend proxy).
4. **Host application authentication** (cookies, sessions, authorization headers).

## Mitigations Implemented (v0.1 – v0.2.0)

| Threat | Mitigation |
| --- | --- |
| Extension / MIME spoofing | Magic-byte, ZIP structure (OOXML/ODF), OLE2 header, and text-heuristic detection (`src/core/magic-bytes.ts`). Detected content overrides misleading declarations and shows a notice. |
| XSS via Markdown / HTML | `marked` output is rendered via `safeSetHTML()`, preferring native `Element.prototype.setHTML` (Sanitizer API) with strict allowlist DOMPurify fallback (`ALLOW_ARIA_ATTR: false`, `ALLOW_DATA_ATTR: false`, `KEEP_CONTENT: false`) plus post-insert active-tag/handler stripping. |
| XSS via SVG | Sanitized with DOMPurify SVG profile (forbidding `<script>`, `<foreignObject>`, `<iframe>`, `<a>`, `<animate*>`, `<style>`, event handlers, and external URLs), restored with `xmlns`, and rendered exclusively inside `<img>` via Blob URL (double isolation). Applies to standalone SVGs and embedded SVGs inside XLSX and PPTX. |
| Active content in DOCX | `docx-preview` output DOM is post-sanitized by `sanitizeRenderedDom()` removing `<script>`, `<iframe>`, `<object>`, `<embed>`, `<form>`, `on*` handlers, unsafe URL schemes, and external `http(s):` CSS `@import`/`url()` by default. |
| Active content in PPTX | Custom zero-dependency OOXML XML parser (`src/ooxml/xml-parser.ts`) never executes scripts, macros, or `eval()`. All slide text renders exclusively via `textContent`. External image/media relationships (`TargetMode="External"`) are strictly ignored. |
| Macros & formula execution | SheetJS (`@e965/xlsx`) parses with `cellFormula: false`, `bookVBA: false`, `cellHTML: false`. Our complementary OOXML style/image/chart extractor never executes macros or recalculates formulas. |
| PDF active script evaluation | `pdfjs-dist` v6 runs inside a Web Worker; note `isEvalSupported` was removed in PDF.js v6. |
| Plain text injection | TXT, JSON, XML, CSV raw, and LOG are rendered exclusively via `textContent`. |
| Unsafe URLs | `validateDocumentUrl()` allows only `http:`, `https:`, `blob:`, and relative paths, blocking `javascript:`, `vbscript:`, unsafe `data:`, and control characters. |
| Zip bombs & path traversal | Pure-TS central directory inspector (`src/security/zip-guard.ts`) validates entry count (default 2,000), total uncompressed bytes (default 100 MB), compression ratio (default 100:1), and rejects `..` or absolute paths before OOXML parsing. |
| DoS / oversized files | Configurable `maxFileSizeBytes` (default 50 MB) enforced for URL, streamed, Blob, File, ArrayBuffer, and ContentProvider loads. |
| Unauthorized external requests | `allowExternalResources` defaults to `false`; external `http(s):` images/CSS embedded in DOCX or Markdown are blocked. Zero telemetry and zero CDN requests during runtime. |
| Credential leakage | No tokens or API keys are accepted or stored in HTML attributes. Authentication uses JS `requestConfig` (`headers` callback, `credentials`, custom `fetch`) or `ContentProvider`. |

## Important Disclaimer: Shadow DOM & DRM

- **Shadow DOM is NOT a security boundary.** It provides style and DOM encapsulation only. XSS defense relies on sanitization, strict `textContent`, and `<img>` Blob URL isolation.
- **Hiding download/print buttons is NOT DRM.** `allow-download="false"`, `allow-print="false"`, and `readonly` are UX controls only. Access control, authorization, and watermarking must be enforced on your backend.

## Dependency Audit Results

- **npm (`npm audit`)**: `found 0 vulnerabilities` (verified 2026-12-21 against lockfile).
  - Replaced legacy npm `xlsx@0.18.5` with maintained `@e965/xlsx@0.20.3` (SheetJS CE, 0 transitive deps).
- **NuGet (`.NET 10`)**: bumped `Microsoft.AspNetCore.Components.Web` from `10.0.0` to `10.0.16` to resolve `NU1903` (`GHSA-rqwp-67g9-2w53` in `Microsoft.Extensions.Validation 10.0.0`). Zero warnings with `TreatWarningsAsErrors=true`.

## Residual Risks & Limitations

- Browser native media decoders (`<video>`, `<audio>`) and image decoders run inside browser engine sandboxes; keep browsers patched.
- Complex PDF/DOCX files with deeply nested structures may still consume significant browser memory before `cleanup()`/`destroy()` runs.
- Converting legacy/presentation formats through Gotenberg processes files on your server; always isolate Gotenberg behind an authenticated proxy, restrict network egress, enforce timeouts/limits, and keep Gotenberg updated.
- Enabling `allowExternalResources: true` allows tracking pixels and external fetches from documents.

## Reporting a Vulnerability

Please report security issues privately via GitHub Security Advisories or by contacting the repository maintainers rather than opening a public issue.
