# ADR-005: Dual Distribution and Subpath-Safe Asset Resolution

- **Status**: Accepted
- **Date**: 2026-12-21

## Context

The library serves two distinct consumer profiles:

1. **Bundled JS/TS apps** (Vite, Webpack, Next.js, Angular, Vue, Svelte): prefer externalized npm dependencies so the host bundler deduplicates shared packages (`dompurify`, `pdfjs-dist`, etc.).
2. **No-bundler / ASP.NET Core / Blazor / CDN-free static hosts**: need self-contained ESM files with lazy renderer chunks and local Web Workers that work cleanly under arbitrary subpaths (e.g., `/app/`, `/_content/UniversalDocumentViewer.Blazor/udv/`).

## Decision

Produce two ESM build targets from the same source tree:

- `dist/` (npm library mode, `vite.config.ts`): externalizes renderer dependencies; exposes `.`, `./core`, `./providers/gotenberg`, and `./workers/pdf.worker.min.mjs`.
- `dist/standalone/` (`vite.standalone.config.ts`, `base: './'`): keeps `index.js` pure core (< 30 KB gzip) and bundles each renderer's dependencies strictly inside its own lazy chunk (`dist/standalone/chunks/*.js`).
- TypeScript declarations generated via `tsc -p tsconfig.build.json` into `dist/types/`.
- Resolve Web Worker URLs using `new URL('../workers/...', import.meta.url).href` (with explicit `workerBaseUrl` override for custom deployments), avoiding hardcoded root paths like `/pdf.worker.min.mjs`.

## Consequences

- Zero external CDN requests in both modes.
- Reliable deployment under nested subpaths and Blazor Razor Class Library `_content/` paths.
- Clean separation between npm package consumers and static asset consumers.
