# Framework Integration Guide

`<document-viewer>` is a standard autonomous Custom Element. It requires no framework-specific runtime adapter.

## Vanilla HTML / JavaScript

```html
<script type="module" src="./udv/index.js"></script>
<document-viewer
  src="/documents/procedure.docx"
  filename="procedure.docx"
  toolbar
  readonly
  theme="auto"
  style="width: 100%; height: 600px;"
></document-viewer>
```

## TypeScript

```typescript
import 'universal-document-viewer';
import type { DocumentViewerElement } from 'universal-document-viewer';

const viewer = document.querySelector('document-viewer') as DocumentViewerElement;
await viewer.load(file);
```

## React & Next.js (Client Components)

- In Next.js App Router, add `'use client'` and import `universal-document-viewer` inside a `useEffect` (to prevent SSR execution of `customElements.define`).
- Attach listeners for `document-loaded`, `document-error`, etc. via a `ref` in React 18 (React 19 supports Custom Element events directly).
- See [examples/react/DocumentViewerDemo.tsx](../examples/react/DocumentViewerDemo.tsx).

## Vue & Nuxt

- Configure `isCustomElement: (tag) => tag === 'document-viewer'` in Vite / Nuxt compiler options.
- In Nuxt, wrap `<document-viewer>` in `<ClientOnly>` or load inside `onMounted`.
- See [examples/vue/DocumentViewerDemo.vue](../examples/vue/DocumentViewerDemo.vue).

## Angular

- Add `CUSTOM_ELEMENTS_SCHEMA` to the standalone component (or module).
- Access imperative methods (`load`, `goToPage`, `setZoom`, `rotate`) via `@ViewChild`.
- See [examples/angular/document-viewer-demo.component.ts](../examples/angular/document-viewer-demo.component.ts).

## Svelte / SvelteKit

- Import `universal-document-viewer` inside `onMount` in SvelteKit to avoid SSR warnings.
- Listen to events using `on:document-loaded={handler}` (Svelte 4) or `ondocument-loaded={handler}` (Svelte 5).

## Astro

- Import the package inside a client `<script>` tag; Astro leaves `<document-viewer>` untouched in static HTML and upgrades it on the client.

## Lit

- Import `universal-document-viewer` once and render `<document-viewer .src=${this.src} .requestConfig=${this.config}></document-viewer>` directly inside Lit templates.

## ASP.NET Core / Blazor / MudBlazor

- See [docs/dotnet-blazor-guide.md](dotnet-blazor-guide.md).
