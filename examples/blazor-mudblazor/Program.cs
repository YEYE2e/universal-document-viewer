using MudBlazor.Services;
using UniversalDocumentViewer.MudDemo.Components;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddRazorComponents()
    .AddInteractiveServerComponents();

builder.Services.AddMudServices();

var app = builder.Build();

if (!app.Environment.IsDevelopment())
{
    app.UseExceptionHandler("/Error", createScopeForErrors: true);
}

app.UseAntiforgery();

// Example authenticated/protected document endpoint (no tokens stored in HTML attributes)
app.MapGet("/api/protected-doc", (IWebHostEnvironment env) =>
{
    var samplePath = Path.Combine(env.WebRootPath, "samples", "sample.pdf");
    if (!File.Exists(samplePath))
    {
        return Results.NotFound(new { error = "Sample PDF not generated yet." });
    }
    var bytes = File.ReadAllBytes(samplePath);
    return Results.File(bytes, "application/pdf", "protected-sample.pdf");
});

app.MapStaticAssets();
app.MapRazorComponents<App>()
    .AddInteractiveServerRenderMode();

app.Run();
