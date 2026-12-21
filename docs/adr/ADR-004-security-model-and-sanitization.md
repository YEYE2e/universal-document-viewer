# ADR-004: Security Model and Content Sanitization

- **Status**: Accepted
- **Date**: 2026-12-21

## Context

Every document loaded by `<document-viewer>` is untrusted input capable of carrying XSS payloads, malicious SVGs, embedded scripts, zip bombs, oversized files, spoofed extensions, unsafe URLs, or macros.

## Decision

Apply defense in depth across all layers:

1. **Magic-byte detection**: Never trust file extensions or HTTP `Content-Type` alone. Inspect binary signatures, ZIP internal structure (OOXML vs ODF vs generic ZIP), and OLE2 headers.
2. **URL validation**: Allow only `http:`, `https:`, `blob:`, and safe relative URLs. Block `javascript:`, `vbscript:`, unsafe `data:`, and control characters.
3. **Resource guards**: Configurable file-size limit (default 50 MB) and ZIP bomb guard (max entries, max uncompressed size, max compression ratio) before passing OOXML files to `docx-preview` or SheetJS.
4. **Sanitization**:
   - Markdown HTML output goes through native `Element.prototype.setHTML` when available, falling back to `dompurify` with strict allowlists and `ALLOW_ARIA_ATTR: false`, `ALLOW_DATA_ATTR: false`, `KEEP_CONTENT: false`.
   - SVG files are sanitized via `dompurify` (SVG profile, stripping `<script>`, `<foreignObject>`, event handlers, and external references), restored with required `xmlns`, and rendered exclusively inside an `<img>` via Blob URL (preventing inline DOM script execution).
   - `docx-preview` output DOM is post-sanitized to strip active tags, `on*` handlers, unsafe href/src schemes, and optionally external `http(s):` resource loads.
   - Plain text, JSON, XML, CSV raw, and LOG are rendered solely via `textContent`.
5. **Active content disabled**: PDF.js runs with `isEvalSupported: false`; SheetJS parses with `cellFormula: false` and `bookVBA: false`.
6. **Auth hygiene**: No credentials or bearer tokens in HTML attributes. Authentication uses JS `requestConfig` (headers callback, `credentials`, custom `fetch`) or `ContentProvider`.
7. **Honest DRM disclaimer**: Hiding download/print toolbar buttons is strictly a UX control, never DRM or a substitute for server-side authorization.

## Consequences

- Strong baseline resistance against document-borne XSS, DoS, and spoofing without blocking legitimate viewing.
- Residual risks (e.g., browser codec vulnerabilities, external font/image tracking when enabled) are documented explicitly in `SECURITY.md`.
