using Microsoft.AspNetCore.Components;
using Microsoft.JSInterop;
using UniversalDocumentViewer.Blazor.Models;

namespace UniversalDocumentViewer.Blazor.Components;

public partial class DocumentViewer : ComponentBase, IAsyncDisposable
{
    private const string InteropModulePath =
        "./_content/UniversalDocumentViewer.Blazor/js/documentViewerInterop.js";

    [Inject]
    private IJSRuntime JS { get; set; } = default!;

    [Parameter] public string? Id { get; set; }
    [Parameter] public string? Src { get; set; }
    [Parameter] public byte[]? Data { get; set; }
    [Parameter] public string? FileName { get; set; }
    [Parameter] public string? MimeType { get; set; }
    [Parameter] public string Theme { get; set; } = "auto";
    [Parameter] public string Language { get; set; } = "en";
    [Parameter] public string FitMode { get; set; } = "auto";
    [Parameter] public bool Toolbar { get; set; } = true;
    [Parameter] public bool ReadOnly { get; set; }
    [Parameter] public bool AllowDownload { get; set; } = true;
    [Parameter] public bool AllowPrint { get; set; } = true;
    [Parameter] public int InitialPage { get; set; } = 1;
    [Parameter] public double InitialZoom { get; set; } = 1.0;
    [Parameter] public string Width { get; set; } = "100%";
    [Parameter] public string Height { get; set; } = "600px";
    [Parameter] public string? Class { get; set; }
    [Parameter] public string? Style { get; set; }
    [Parameter] public string? ConversionEndpoint { get; set; }
    [Parameter] public string? ConversionCredentials { get; set; }

    [Parameter] public EventCallback<DocumentLoadingEventArgs> OnLoading { get; set; }
    [Parameter] public EventCallback<DocumentLoadedEventArgs> OnLoad { get; set; }
    [Parameter] public EventCallback<DocumentErrorEventArgs> OnError { get; set; }
    [Parameter] public EventCallback<DocumentPageChangeEventArgs> OnPageChange { get; set; }
    [Parameter] public EventCallback<DocumentZoomChangeEventArgs> OnZoomChange { get; set; }
    [Parameter] public EventCallback<DocumentActionEventArgs> OnDownload { get; set; }
    [Parameter] public EventCallback<DocumentActionEventArgs> OnPrint { get; set; }
    [Parameter] public EventCallback<DocumentDestroyedEventArgs> OnDestroyed { get; set; }

    [Parameter(CaptureUnmatchedValues = true)]
    public Dictionary<string, object>? AdditionalAttributes { get; set; }

    private ElementReference _elementRef;
    private IJSObjectReference? _module;
    private DotNetObjectReference<DocumentViewer>? _dotNetRef;
    private bool _initialized;
    private bool _disposed;
    private string? _loadedSrc;
    private byte[]? _loadedData;
    private string? _loadedFileName;

    private string CombinedStyle =>
        string.IsNullOrWhiteSpace(Style)
            ? $"width: {Width}; height: {Height};"
            : $"width: {Width}; height: {Height}; {Style}";

    protected override async Task OnAfterRenderAsync(bool firstRender)
    {
        if (_disposed) return;

        // Guard all JS interop inside OnAfterRenderAsync so SSR prerendering never throws.
        if (firstRender)
        {
            try
            {
                _module = await JS.InvokeAsync<IJSObjectReference>("import", InteropModulePath);
                _dotNetRef = DotNetObjectReference.Create(this);

                await _module.InvokeVoidAsync("initialize", _elementRef, _dotNetRef, new
                {
                    src = Data is null ? Src : null,
                    filename = FileName,
                    mimeType = MimeType,
                    conversionEndpoint = ConversionEndpoint,
                    conversionCredentials = ConversionCredentials,
                });

                _initialized = true;
                _loadedSrc = Data is null ? Src : null;
                _loadedFileName = FileName;

                if (Data is { Length: > 0 })
                {
                    _loadedData = Data;
                    await _module.InvokeVoidAsync("loadBytes", _elementRef, Data, FileName, MimeType);
                }
            }
            catch (JSDisconnectedException)
            {
                // Circuit closed before initialization completed
            }
            catch (ObjectDisposedException)
            {
            }
            return;
        }

        if (!_initialized || _module is null) return;

        try
        {
            if (Data is not null && !ReferenceEquals(Data, _loadedData))
            {
                _loadedData = Data;
                _loadedSrc = null;
                _loadedFileName = FileName;
                await _module.InvokeVoidAsync("loadBytes", _elementRef, Data, FileName, MimeType);
            }
            else if (Data is null && (Src != _loadedSrc || (Src is not null && FileName != _loadedFileName)))
            {
                _loadedData = null;
                _loadedSrc = Src;
                _loadedFileName = FileName;
                if (!string.IsNullOrWhiteSpace(Src))
                {
                    await _module.InvokeVoidAsync("loadUrl", _elementRef, Src, FileName, MimeType);
                }
            }
        }
        catch (JSDisconnectedException)
        {
        }
        catch (ObjectDisposedException)
        {
        }
    }

    public async Task LoadBytesAsync(byte[] bytes, string? fileName = null, string? mimeType = null)
    {
        if (!_initialized || _module is null || _disposed) return;
        _loadedData = bytes;
        _loadedSrc = null;
        _loadedFileName = fileName ?? FileName;
        await _module.InvokeVoidAsync("loadBytes", _elementRef, bytes, _loadedFileName, mimeType ?? MimeType);
    }

    public async Task GoToPageAsync(int page)
    {
        if (!_initialized || _module is null || _disposed) return;
        await _module.InvokeVoidAsync("goToPage", _elementRef, page);
    }

    public async Task SetZoomAsync(double zoom)
    {
        if (!_initialized || _module is null || _disposed) return;
        await _module.InvokeVoidAsync("setZoom", _elementRef, zoom);
    }

    public async Task RotateAsync(int degrees)
    {
        if (!_initialized || _module is null || _disposed) return;
        await _module.InvokeVoidAsync("rotate", _elementRef, degrees);
    }

    public async Task PrintAsync()
    {
        if (!_initialized || _module is null || _disposed) return;
        await _module.InvokeVoidAsync("printDocument", _elementRef);
    }

    public async Task DownloadAsync()
    {
        if (!_initialized || _module is null || _disposed) return;
        await _module.InvokeVoidAsync("downloadDocument", _elementRef);
    }

    [JSInvokable]
    public Task NotifyLoading(DocumentLoadingEventArgs args) => OnLoading.InvokeAsync(args);

    [JSInvokable]
    public Task NotifyLoaded(DocumentLoadedEventArgs args) => OnLoad.InvokeAsync(args);

    [JSInvokable]
    public Task NotifyError(DocumentErrorEventArgs args) => OnError.InvokeAsync(args);

    [JSInvokable]
    public Task NotifyPageChange(DocumentPageChangeEventArgs args) => OnPageChange.InvokeAsync(args);

    [JSInvokable]
    public Task NotifyZoomChange(DocumentZoomChangeEventArgs args) => OnZoomChange.InvokeAsync(args);

    [JSInvokable]
    public Task NotifyDownload(DocumentActionEventArgs args) => OnDownload.InvokeAsync(args);

    [JSInvokable]
    public Task NotifyPrint(DocumentActionEventArgs args) => OnPrint.InvokeAsync(args);

    [JSInvokable]
    public Task NotifyDestroyed(DocumentDestroyedEventArgs args) => OnDestroyed.InvokeAsync(args);

    public async ValueTask DisposeAsync()
    {
        if (_disposed) return;
        _disposed = true;

        if (_module is not null)
        {
            try
            {
                await _module.InvokeVoidAsync("dispose", _elementRef);
            }
            catch (JSDisconnectedException) { }
            catch (ObjectDisposedException) { }
            catch (InvalidOperationException) { }

            try
            {
                await _module.DisposeAsync();
            }
            catch (JSDisconnectedException) { }
            catch (ObjectDisposedException) { }
        }

        _dotNetRef?.Dispose();
        GC.SuppressFinalize(this);
    }
}
