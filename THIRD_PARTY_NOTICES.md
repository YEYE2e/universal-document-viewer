# Third-Party Notices

`universal-document-viewer` itself is licensed under the [MIT License](LICENSE).
The following open-source libraries are used as lazy-loaded rendering dependencies:

| Package | Version Range | License | Usage |
| --- | --- | --- | --- |
| `pdfjs-dist` | `^6.5.438` | Apache-2.0 | PDF rendering, text layer, thumbnails, and Web Worker parser |
| `docx-preview` | `^0.4.1` | Apache-2.0 | Browser DOCX-to-DOM rendering |
| `jszip` | `^3.10.2` | MIT OR GPL-3.0-or-later (used under MIT) | ZIP archive handling (transitive dependency of `docx-preview`) |
| `@e965/xlsx` | `^0.20.3` | Apache-2.0 | SheetJS Community Edition parser for XLSX, XLS, and CSV |
| `marked` | `^18.4.2` | MIT | Markdown-to-HTML parser (output is always sanitized) |
| `dompurify` | `^3.5.2` | MPL-2.0 OR Apache-2.0 (used under Apache-2.0) | SVG sanitization and HTML sanitizer fallback |

## Optional / Example Integrations

| Package | License | Usage |
| --- | --- | --- |
| `MudBlazor` | MIT | Used only in `examples/blazor-mudblazor` (not a dependency of the core or RCL) |
| `Microsoft.AspNetCore.Components.Web` | MIT | Used only in `integrations/blazor/UniversalDocumentViewer.Blazor` |
| `Gotenberg` (external Docker service) | MIT | Optional self-hosted conversion backend (`docker/gotenberg/docker-compose.yml`) |
