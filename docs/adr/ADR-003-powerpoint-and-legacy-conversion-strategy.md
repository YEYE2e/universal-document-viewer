# ADR-003: PowerPoint and Legacy Format Conversion Strategy

- **Status**: Accepted
- **Date**: 2026-12-21

## Context

The project must address PPTX, PPT, DOC, ODT, ODS, and ODP without inflating the bundle, compromising visual fidelity, or falsely claiming native support. We evaluated available browser-side PPTX libraries:

- `pptxtojson@3.0.3` (MIT, ~6.89 MB unpacked): parser only—does not provide a layout/rendering engine; would require implementing slide rendering, Master/Theme inheritance, fonts, charts, and shapes from scratch.
- `pptx-preview@1.0.7` (ISC, ~1.75 MB unpacked): limited maintenance cadence (last modified Oct 2025), incomplete SmartArt/chart/animation/complex layout fidelity, and substantial added dependency weight.

## Decision

1. Do **not** bundle a direct PPTX renderer in V0.1.
2. Define a generic, backend-agnostic `ConversionProvider` interface that converts unsupported/legacy formats (`pptx`, `ppt`, `doc`, `odt`, `ods`, `odp`) into PDF bytes.
3. Provide an opt-in reference implementation: `GotenbergConversionProvider` (exported via `universal-document-viewer/providers/gotenberg`), configured explicitly by the host application.
4. Provide a local Docker Compose example (`docker/gotenberg/docker-compose.yml`) and recommend routing through an authenticated backend proxy so keys/credentials never reach the browser.
5. When a convertible document is opened without a configured provider, display a clear localized explanation and offer a download fallback when `allow-download` is enabled.

## Consequences

- Zero dead weight in the V0.1 bundle for formats requiring LibreOffice-grade fidelity.
- Honest capability reporting: legacy/presentation formats are explicitly labeled as conversion-assisted rather than natively rendered.
- Architecture remains open for a future optional `@udv/renderer-pptx` package in V0.2+ without modifying the core.
