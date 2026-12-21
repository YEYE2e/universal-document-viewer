# Universal Document Viewer (`v0.2.0`)

[English](README.md) · [Política de seguridad](SECURITY.md) · [Changelog](CHANGELOG.md) · [Contribuir](CONTRIBUTING.md)

Un Web Component nativo (`<document-viewer>`) con **núcleo sin dependencias** para visualizar PDF, Word (DOCX), hojas de cálculo (XLSX, XLS, CSV), PowerPoint (PPTX), imágenes/SVG, texto/código/Markdown y multimedia con **carga diferida dinámica**, **fidelidad visual OOXML para Office**, **seguridad por capas**, **sin CDNs externos** y **compatibilidad prioritaria con Blazor y MudBlazor**.

## Capturas Reales

| Excel Estilizado (Cromo Oscuro, Papel Claro) | Word Layout e Imágenes Flotantes | PowerPoint PPTX (Directo en Navegador) |
| --- | --- | --- |
| ![Excel Styled Dark](docs/screenshots/v020/excel-styled-dark.png) | ![Word Layout](docs/screenshots/v020/word-layout.png) | ![PowerPoint Slide 1](docs/screenshots/v020/pptx-slide1.png) |

Consulta las comparaciones completas antes/después frente a LibreOffice `26.8.2.2` en [docs/v0.2.0-visual-comparison.md](docs/v0.2.0-visual-comparison.md).

## Características Principales

- **Web Component nativo**: Custom Element autónomo con Shadow DOM abierto, `ElementInternals` para semántica/estados ARIA, `@layer` y consultas `@container`.
- **Núcleo ligero sin dependencias**: `19.00 KB` gzip (`dist/standalone/index.js`, muy por debajo del objetivo de `30 KB`). Cada motor se carga únicamente mediante `import()` dinámico cuando se necesita.
- **Sin CDNs ni telemetría**: Todos los chunks y Web Workers (`pdf.worker.min.mjs`, `spreadsheet.worker`) se resuelven de forma local relativa a `import.meta.url`, funcionando correctamente bajo subrutas.
- **Seguridad en profundidad**: Detección por magic bytes, protección contra zip bombs, validación de URLs, sanitización estricta de SVG/Markdown/DOCX, macros y fórmulas deshabilitadas y cero tokens en atributos HTML.
- **Temas e i18n**: Claro, oscuro y automático (`color-scheme`, `light-dark()`, fallback `prefers-color-scheme`, sin `:host-context()`), personalizable con variables CSS `--udv-*` y `::part()`. Español (`es`) e inglés (`en`).
- **Extensible**: `RendererRegistry` permite registrar nuevos formatos sin tocar el núcleo, y `ConversionProvider` habilita conversión opcional en servidor (incluye `GotenbergConversionProvider`).

## Instalación

### Vía npm

```bash
npm install universal-document-viewer
```

### Standalone / Sin bundler / Blazor

Utiliza el build ESM autocontenido en `dist/standalone/` (adjunto en la GitHub Release `v0.2.0`) o referencia la librería Razor opcional `UniversalDocumentViewer.Blazor`.

## Demo Local Interactiva (Drag & Drop)

Prueba todos los formatos soportados, arrastra archivos locales, cambia tema/idioma e inspecciona eventos en vivo:

```bash
npm run demo
# Abrir http://127.0.0.1:4180
```

Demo Blazor y MudBlazor:

```bash
npm run build
npm run fixtures:generate
npm run sync:blazor
dotnet run --project examples/blazor-mudblazor/UniversalDocumentViewer.MudDemo.csproj
# Abrir http://127.0.0.1:5189
```

## Inicio Rápido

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

### API Imperativa (`File`, `Blob`, `ArrayBuffer`, `ContentProvider`)

```typescript
import 'universal-document-viewer';
import type { DocumentViewerElement } from 'universal-document-viewer';

const viewer = document.querySelector('document-viewer') as DocumentViewerElement;
await viewer.load(file);
```

## Formatos Compatibles y Limitaciones Reales

| Formato | Modo | Motor | Notas / Limitaciones |
| --- | --- | --- | --- |
| **PDF** | Directo | `pdfjs-dist` v6 | Web Worker, render bajo demanda (`IntersectionObserver`), capa de texto seleccionable, zoom, ajuste ancho/página, rotación, miniaturas diferidas, contraseña, HTTP Range, impresión. |
| **DOCX** | Directo | `docx-preview` + reconciliación OOXML | Renderiza texto, tablas, imágenes (inline, flotantes `wrapSquare`, marcas de agua `behindDoc`, rotación/recorte `srcRect`), encabezados, pies de página, notas y saltos de página con tamaño de papel exacto. SmartArt/control de cambios complejos pueden variar ligeramente respecto a Word. |
| **XLSX, XLS, CSV** | Directo | `@e965/xlsx` + motor de estilos/dibujo OOXML | Virtualización 2D con CSS Grid (probada con 25.000 filas), colores de tema/indexados/tints, fuentes, bordes, alineación, ajuste de texto, filas/columnas ocultas, formato condicional (`cellIs`, `dataBar`, `colorScale`), imágenes incrustadas y gráficos SVG ligeros. Mantiene papel claro en modo oscuro. No ejecuta macros ni fórmulas. |
| **PPTX** | Directo | Renderizador OOXML PPTX nativo (lazy `12.29 KB` gzip) | Diapositivas, temas/masters/layouts, fondos sólidos/degradados/imagen, 19+ formas SVG, rotación/alfa, grupos `<p:grpSp>`, tablas combinadas, conectores con flechas, imágenes recortadas, carga diferida y miniaturas SVG. Animaciones, transiciones y SmartArt no están soportados. |
| **PNG, JPG/JPEG, WebP, GIF, BMP** | Directo | `<img>` nativo | Marco rotado exacto, `image-orientation: from-image`, `ResizeObserver`, zoom, modos de ajuste, rotación e impresión. |
| **SVG** | Directo (sanitizado) | DOMPurify + Blob URL en `<img>` | Doble aislamiento: elimina etiquetas/eventos/URLs externas y se muestra exclusivamente dentro de `<img>`. |
| **TXT, JSON, XML, LOG** | Directo | `textContent` nativo | Render seguro; formateo JSON/XML con vista cruda; vista de logs numerada (límite de vista previa 5.000 líneas / 500 KB). |
| **Markdown** | Directo (sanitizado) | `marked` + Sanitizer API / DOMPurify | Usa `Element.prototype.setHTML` cuando está disponible o DOMPurify estricto como fallback; alternancia fuente/render. |
| **MP4, WebM, MP3, WAV** | Directo | `<video>` / `<audio>` nativos | Depende de los códecs del navegador; muestra aviso de respaldo y descarga si no es reproducible. |
| **PPT, DOC, ODT, ODS, ODP** | Mediante conversión | `ConversionProvider` opcional | Requiere proveedor configurado (ej. Gotenberg) o muestra aviso claro con descarga opcional. PPTX también puede enviarse a conversión con `viewer.preferConversionFormats = ['pptx']`. |

## Matriz de Compatibilidad

| Entorno | Estado | Detalle |
| --- | --- | --- |
| **Chromium 161** | **Verificado (E2E)** | 10/10 pruebas Playwright aprobadas |
| **Firefox 162** | **Verificado (E2E)** | 10/10 pruebas Playwright aprobadas |
| **WebKit 27.2** | **Verificado (E2E)** | 10/10 pruebas Playwright aprobadas |
| **.NET 10 Blazor + MudBlazor 9.16.0** | **Verificado (Build + E2E)** | `MudPaper`, `MudDialog`, `MudTabs`, `MudDrawer`, `MudCard`, tema oscuro sincronizado y carga por `byte[]` |
| Edge (Chromium), Safari escritorio/iOS, Chrome/Firefox Android | Compatibilidad esperada | Basado en APIs Baseline con fallbacks (sin `:host-context()`) |
| React / Next.js, Vue / Nuxt, Angular, Svelte / SvelteKit, Astro, Lit | Compatibilidad esperada | Ver [docs/framework-integrations.md](docs/framework-integrations.md) y `examples/` |

## API Pública

Atributos observados: `src`, `filename`, `mime-type`, `theme` (`light` \| `dark` \| `auto`), `toolbar` (`true`/`false`), `readonly`, `allow-download` (`true`/`false`), `allow-print` (`true`/`false`), `initial-page`, `initial-zoom`, `language` (`en` \| `es`), `fit-mode` (`auto` \| `width` \| `page` \| `actual`), `worker-base-url`.

Métodos: `load(source, options?)`, `reload()`, `clear()`, `destroy()`, `goToPage(page)`, `setZoom(zoom)`, `rotate(degrees)`, `print()`, `download()`, `getActiveRenderer()`.

Propiedades JS: `requestConfig`, `conversionProvider`, `securityPolicy`, `rendererRegistry`, `workerBaseUrl`.

Eventos personalizados (`bubbles: true, composed: true`): `document-loading`, `document-loaded`, `document-error`, `document-page-change`, `document-zoom-change`, `document-download` (cancelable), `document-print` (cancelable), `document-destroyed`.

## Personalización

Expone variables CSS heredables `--udv-*` (`--udv-bg`, `--udv-surface`, `--udv-toolbar-bg`, `--udv-border`, `--udv-text`, `--udv-text-muted`, `--udv-accent`, `--udv-radius`, `--udv-font-family`, `--udv-font-mono`, etc.) y CSS Parts: `container`, `toolbar`, `toolbar-group`, `button`, `title`, `badge`, `viewport`, `sidebar`, `sheet-tabs`, `status`, `error`.

## Autenticación

No almacenes tokens en atributos HTML. Utiliza `requestConfig` (callback `headers`, `credentials`, `fetch` personalizado) o `ContentProvider`. En Blazor, obtén los bytes autorizados en el servidor y pásalos mediante `Data="@bytes"`.

## Integración con Blazor y MudBlazor

Compatible tanto con la etiqueta nativa `<document-viewer>` como con el wrapper Razor opcional y seguro frente a prerenderizado `<DocumentViewer>` en `integrations/blazor/UniversalDocumentViewer.Blazor`.

```razor
<DocumentViewer
    Src="@DocumentUrl"
    FileName="@DocumentName"
    Theme="@(IsDarkMode ? "dark" : "light")"
    Language="es"
    ReadOnly="true"
    Height="650px"
    OnLoad="@HandleLoad"
    OnError="@HandleError" />
```

Consulta la guía completa en [docs/dotnet-blazor-guide.md](docs/dotnet-blazor-guide.md).

## Conversión Opcional (Gotenberg)

Consulta [docs/deployment-and-conversion.md](docs/deployment-and-conversion.md) y [docker/gotenberg/docker-compose.yml](docker/gotenberg/docker-compose.yml). La conversión es siempre explícita y se recomienda ejecutarla detrás de un backend autenticado.

## Rendimiento Medido

Medido con `npm run bench:bundle` y `npm run bench:runtime` (Chromium 161, 2026-12-21):

- **Núcleo inicial (`dist/standalone/index.js`)**: **73.96 KB raw / 17.58 KB gzip / 15.21 KB brotli** (objetivo `< 30 KB` gzip).
- Chunks lazy propios: `pdf` (`4.48 KB` gzip), `spreadsheet` (`3.50 KB` gzip), `word` (`2.20 KB` gzip), `text` (`2.00 KB` gzip), `image` (`1.85 KB` gzip), `media` (`1.01 KB` gzip), `gotenberg` (`1.34 KB` gzip).
- Tiempos de carga + render: PNG `23.1 ms`, Markdown `39.3 ms`, DOCX `100.8 ms`, XLSX 5.000 filas (`1.18 MB`, virtualizado) `201.5 ms`, PDF 3 páginas `289.9 ms`.
- Memoria tras 15 ciclos abrir/cerrar: `10.01 MB → 12.09 MB` (`+2.09 MB`).

## Seguridad

Ver [SECURITY.md](SECURITY.md). `npm audit`: **0 vulnerabilidades**. En .NET se actualizó `Microsoft.AspNetCore.Components.Web` a `10.0.16` para corregir `NU1903` (`GHSA-rqwp-67g9-2w53`). **Aviso**: ocultar botones de impresión o descarga no constituye DRM y Shadow DOM no es una frontera de seguridad.

## Roadmap V0.2+

- Paquete opcional para renderizado PPTX directo.
- Navegador de archivos ZIP, TIFF, EML/MSG y EPUB.
- Búsqueda avanzada, anotaciones, marcas de agua, OCR y comparación de documentos.
- Visualización de firmas digitales, caché avanzada, streaming y SDK para sistemas DMS.

## Licencia

[MIT](LICENSE) — avisos de dependencias en [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
