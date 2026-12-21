# Deployment and Optional Conversion Guide

## Zero-CDN Asset Resolution

Both `dist/` (npm library mode) and `dist/standalone/` (browser/Blazor ESM mode) keep all renderer chunks and Web Workers local:

- `workers/pdf.worker.min.mjs` (PDF.js worker)
- `workers/spreadsheet.worker-*.js` (SheetJS worker)
- `chunks/*.js` (lazy-loaded renderers)

Worker paths are resolved relative to the entry module via `import.meta.url`. If your host moves workers to a separate static path, set `worker-base-url` (or `viewer.workerBaseUrl`):

```html
<document-viewer
  src="/docs/report.pdf"
  worker-base-url="/assets/udv/workers/"
></document-viewer>
```

## Content Security Policy (CSP) Recommendations

```http
Content-Security-Policy:
  default-src 'self';
  script-src 'self';
  worker-src 'self' blob:;
  img-src 'self' blob: data:;
  media-src 'self' blob:;
  style-src 'self' 'unsafe-inline';
  connect-src 'self';
```

Notes:

- `blob:` is required for sanitized SVG images, raster/media Object URLs, and downloaded blobs.
- `style-src 'unsafe-inline'` is used by `docx-preview` to inject document styles scoped inside the viewer container.
- External `http(s):` resources referenced inside documents are blocked by default (`allowExternalResources: false`).

## Optional Document Conversion (Gotenberg)

Formats requiring LibreOffice-grade conversion (`pptx`, `ppt`, `doc`, `odt`, `ods`, `odp`) are **not** converted automatically. Configure an explicit `ConversionProvider` pointing to **your own authenticated backend proxy**:

```typescript
import 'universal-document-viewer';
import { GotenbergConversionProvider } from 'universal-document-viewer/providers/gotenberg';

const viewer = document.querySelector('document-viewer');
viewer.conversionProvider = new GotenbergConversionProvider({
  endpointUrl: '/api/documents/convert', // Authenticated backend proxy
  credentials: 'include',
  timeoutMs: 45_000,
  maxFileSizeBytes: 25 * 1024 * 1024,
});
```

### Local Docker Compose Setup

```bash
docker compose -f docker/gotenberg/docker-compose.yml up -d
```

The compose file binds Gotenberg strictly to `127.0.0.1:3000`. Place an ASP.NET Core, Node.js, or reverse-proxy endpoint in front of it to:

1. Authenticate and authorize the caller.
2. Enforce file size and MIME/magic-byte allowlists.
3. Rate-limit conversion requests.
4. Forward the multipart upload to `http://127.0.0.1:3000/forms/libreoffice/convert`.
5. Return the resulting PDF with `X-Content-Type-Options: nosniff`.
