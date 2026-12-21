# Contributing to Universal Document Viewer

Thank you for contributing to `universal-document-viewer`!

## Development Setup

Requirements:

- Node.js >= 20.19 (developed on Node 24)
- npm >= 10
- .NET 10 SDK (only required for the Blazor RCL and MudBlazor showcase)

```bash
npm ci
npm run fixtures:generate
npm run build
npm run sync:blazor
```

## Verification Commands

Before opening a pull request, ensure all checks pass:

```bash
npm run typecheck
npm run lint
npm run test:unit
npm run build
npm run verify:pack
npm run bench:bundle
npm run test:e2e
dotnet build examples/blazor-mudblazor/UniversalDocumentViewer.MudDemo.csproj
```

## Architectural Rules

1. **Zero dependencies in the core**: keep all format-specific engines behind dynamic `import()` factories in `src/renderers/<name>/`.
2. **Core bundle budget**: `dist/standalone/index.js` must remain under **30 KB gzip**.
3. **Security first**: treat every document as untrusted. Never use `innerHTML` with unvalidated document input, never execute macros or formulas, and never store auth tokens in HTML attributes.
4. **Framework independence**: do not introduce React, Vue, Angular, Svelte, or .NET dependencies into the core library.
5. **Cross-browser CSS**: never use `:host-context()` (unsupported in Firefox/Safari). Use inherited `--udv-*` CSS custom properties and `:host([theme="..."])`.
6. **Conventional Commits**: use prefixes like `feat:`, `fix:`, `docs:`, `test:`, `perf:`, `security:`, `chore:`, `ci:`.

## Adding a New Renderer

See [docs/custom-renderers.md](docs/custom-renderers.md) for the `DocumentRenderer` contract and registration guide.
