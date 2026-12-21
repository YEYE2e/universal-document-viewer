# ADR-006: Blazor and MudBlazor Interop Design

- **Status**: Accepted
- **Date**: 2026-12-21

## Context

Blazor (WebAssembly, Server, and Blazor Web App) and MudBlazor are priority integration targets. The core Web Component must remain completely independent of .NET, while Blazor consumers should have both direct `<document-viewer>` usage and an ergonomic optional Razor wrapper `<DocumentViewer>`.

## Decision

Create a separate Razor Class Library (`integrations/blazor/UniversalDocumentViewer.Blazor`, targeting `net10.0`) containing:

- The standalone built assets under `wwwroot/udv/` (synced automatically from `dist/standalone/`).
- A lightweight ES module interop helper (`wwwroot/js/documentViewerInterop.js`) that imports `../udv/index.js` via `import.meta.url` so `_content/UniversalDocumentViewer.Blazor/udv/` resolves cleanly on any base path.
- `<DocumentViewer>` Razor component with:
  - Strict prerender safety: zero `IJSRuntime` calls in `OnInitialized` / `OnParametersSet`; all initialization occurs inside `OnAfterRenderAsync(firstRender)`.
  - Dynamic updates for `Src`, `FileName`, `MimeType`, `Theme`, `Language`, `ReadOnly`, `AllowDownload`, `AllowPrint`, `FitMode`, and `Data` (`byte[]`).
  - `EventCallback<T>` bindings for loading, loaded, error, page change, zoom change, download, and print events via a `DotNetObjectReference`.
  - Clean `IAsyncDisposable` disposal catching `JSDisconnectedException` and `ObjectDisposedException` (important for Blazor Server circuits).
  - Theme alignment with MudBlazor light/dark mode through `--udv-*` CSS custom properties and the `theme` attribute—without referencing MudBlazor internal CSS classes or making the RCL depend on MudBlazor.

## Consequences

- Works seamlessly inside `MudPaper`, `MudCard`, `MudTabs`, `MudDrawer`, and `MudDialog` (as well as plain Blazor apps without MudBlazor).
- Zero coupling between the TypeScript core and .NET.
- Ready for independent NuGet packaging in the future.
