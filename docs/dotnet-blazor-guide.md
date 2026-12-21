# .NET, Blazor, and MudBlazor Integration Guide

The core `universal-document-viewer` library has **zero .NET dependencies**. For ASP.NET Core and Blazor applications, an optional Razor Class Library (`UniversalDocumentViewer.Blazor`) packages the standalone ESM assets and provides a prerender-safe `<DocumentViewer>` Razor component.

## Option A: Direct Custom Element Usage

1. Copy `dist/standalone/` into `wwwroot/udv/` (or reference the `UniversalDocumentViewer.Blazor` RCL).
2. Add the module script in `App.razor` or `_Host.cshtml`:

```html
<script type="module" src="_content/UniversalDocumentViewer.Blazor/udv/index.js"></script>
```

3. Use `<document-viewer>` directly inside any Razor page or MudBlazor container:

```razor
<MudPaper Class="pa-2">
    <document-viewer
        src="@DocumentUrl"
        filename="@DocumentName"
        theme="auto"
        toolbar
        readonly
        style="width: 100%; height: 650px;">
    </document-viewer>
</MudPaper>
```

## Option B: Optional `<DocumentViewer>` Razor Wrapper

```razor
<DocumentViewer
    Src="@DocumentUrl"
    FileName="@DocumentName"
    Theme="@(IsDarkMode ? "dark" : "light")"
    Language="en"
    ReadOnly="true"
    Height="650px"
    FitMode="width"
    OnLoad="HandleLoad"
    OnError="HandleError"
    OnPageChange="HandlePageChange" />
```

### Lifecycle & Prerender Safety

- All `IJSRuntime` calls run inside `OnAfterRenderAsync(firstRender)` — never during SSR prerendering.
- `documentViewerInterop.js` resolves `../udv/index.js` and `../udv/workers/` via `import.meta.url`, so apps hosted under virtual directories or subpaths work automatically.
- Disposal (`IAsyncDisposable`) detaches listeners, disposes `DotNetObjectReference`, and handles `JSDisconnectedException` / `ObjectDisposedException` cleanly for Blazor Server circuits.

### Protected Documents (No Tokens in HTML)

Do **not** pass bearer tokens in `src` query strings or HTML attributes. Fetch authorized bytes server-side or via an authenticated service and pass `Data`:

```csharp
var bytes = await DocumentService.GetAuthorizedBytesAsync(docId, ct);
```

```razor
<DocumentViewer Data="@bytes" FileName="contract.pdf" ReadOnly="true" />
```

### MudBlazor Compatibility

Tested containers in `examples/blazor-mudblazor`:

- `MudPaper` (both `<document-viewer>` directly and `<DocumentViewer>` wrapper)
- `MudDialog` (opened via `IDialogService.ShowAsync<DocumentPreviewDialog>()`)
- `MudTabs` (multi-format preview tabs)
- `MudDrawer` (collapsible temporary preview drawer)
- `MudCard` (compact container adapting via CSS container queries)

Light/dark synchronization works via the `Theme` parameter (`"light"` / `"dark"` / `"auto"`) and `--udv-*` CSS custom properties — no coupling to MudBlazor internal classes.

## Running the Showcase

```bash
npm run build
npm run fixtures:generate
npm run sync:blazor
dotnet run --project examples/blazor-mudblazor/UniversalDocumentViewer.MudDemo.csproj
```
