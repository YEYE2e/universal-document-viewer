namespace UniversalDocumentViewer.Blazor.Models;

public sealed record DocumentCapabilities
{
    public bool Pagination { get; init; }
    public bool Zoom { get; init; }
    public bool Rotation { get; init; }
    public string[] FitModes { get; init; } = [];
    public bool Print { get; init; }
    public bool Download { get; init; }
    public bool Thumbnails { get; init; }
    public bool Sheets { get; init; }
    public bool TextSelection { get; init; }
    public bool RawToggle { get; init; }
    public bool MediaControls { get; init; }
}

public sealed record DocumentLoadingEventArgs
{
    public string SourceType { get; init; } = string.Empty;
    public string Filename { get; init; } = string.Empty;
    public string? Format { get; init; }
}

public sealed record DocumentLoadedEventArgs
{
    public string Filename { get; init; } = string.Empty;
    public string Format { get; init; } = string.Empty;
    public string Category { get; init; } = string.Empty;
    public string MimeType { get; init; } = string.Empty;
    public long ByteLength { get; init; }
    public int PageCount { get; init; }
    public string RendererId { get; init; } = string.Empty;
    public DocumentCapabilities Capabilities { get; init; } = new();
    public string? ConvertedFrom { get; init; }
    public double DurationMs { get; init; }
}

public sealed record DocumentErrorEventArgs
{
    public string Code { get; init; } = string.Empty;
    public string Message { get; init; } = string.Empty;
    public string? Filename { get; init; }
    public string? Format { get; init; }
    public int? StatusCode { get; init; }
    public bool Recoverable { get; init; }
}

public sealed record DocumentPageChangeEventArgs
{
    public int Page { get; init; }
    public int TotalPages { get; init; }
}

public sealed record DocumentZoomChangeEventArgs
{
    public double Zoom { get; init; }
    public string FitMode { get; init; } = "auto";
}

public sealed record DocumentActionEventArgs
{
    public string Filename { get; init; } = string.Empty;
    public string Format { get; init; } = string.Empty;
}

public sealed record DocumentDestroyedEventArgs
{
    public string? Filename { get; init; }
    public string Reason { get; init; } = string.Empty;
}
