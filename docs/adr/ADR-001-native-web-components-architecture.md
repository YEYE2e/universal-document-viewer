# ADR-001: Native Web Components Architecture

- **Status**: Accepted
- **Date**: 2026-12-21

## Context

`universal-document-viewer` must embed cleanly into any web application—vanilla HTML/JS, React, Next.js, Vue, Nuxt, Angular, Svelte, SvelteKit, Astro, Lit, ASP.NET Core, Blazor WebAssembly, Blazor Server, Blazor Web App, and MudBlazor—without forcing framework-specific adapters or runtime dependencies.

## Decision

Implement `<document-viewer>` as an autonomous Custom Element extending `HTMLElement`, using:

- Open Shadow DOM (`attachShadow({ mode: 'open' })`) for style encapsulation, DOM isolation, and testability/accessibility auditing.
- Native HTML templates, semantic elements (`<button>`, `<nav>`, `<input>`), and `ElementInternals` (with attribute fallback for older runtimes).
- CSS Custom Properties (`--udv-*`) read into private `--_udv-*` aliases on `:host` (without seeding public variables on `:host` so inheritance works from ancestors).
- CSS `::part()` hooks, `@layer` cascade layers, and `@container` queries for responsive toolbars inside constrained containers such as `MudDrawer` and `MudCard`.
- `color-scheme` and `light-dark()` with `@media (prefers-color-scheme: dark)` fallbacks. We explicitly avoid `:host-context()` because Firefox and Safari do not implement it.
- CustomEvents configured with `{ bubbles: true, composed: true }` so host frameworks always receive events outside the Shadow DOM.
- Zero runtime dependencies in the core element.

## Consequences

- **Positive**: True framework independence, tiny core bundle (< 30 KB gzip target), predictable styling across host CSS frameworks (Tailwind, Bootstrap, MudBlazor, Material), and native lifecycle management.
- **Negative**: Consumers using older React (< 19) may need refs for complex JS properties or event listeners; SSR frameworks must guard Custom Element registration until client execution.
- **Note**: Shadow DOM is used strictly for style and layout encapsulation, never as a security boundary against XSS.
