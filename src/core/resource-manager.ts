import type { DocumentRenderer } from '../types/index.js';

/**
 * Tracks all mutable browser resources owned by a single `<document-viewer>` instance
 * and guarantees deterministic release on reload, disconnect, or destroy.
 */
export class ResourceManager {
  private readonly objectUrls = new Set<string>();
  private readonly abortControllers = new Set<AbortController>();
  private readonly cleanups = new Set<() => void>();
  private activeRenderer: DocumentRenderer | null = null;

  createAbortController(): AbortController {
    const controller = new AbortController();
    this.abortControllers.add(controller);
    return controller;
  }

  releaseAbortController(controller: AbortController): void {
    this.abortControllers.delete(controller);
  }

  createObjectUrl(blob: Blob): string {
    const url = URL.createObjectURL(blob);
    this.objectUrls.add(url);
    return url;
  }

  registerObjectUrl(url: string): string {
    this.objectUrls.add(url);
    return url;
  }

  revokeObjectUrl(url: string): void {
    if (this.objectUrls.delete(url)) {
      URL.revokeObjectURL(url);
    }
  }

  addCleanup(cleanup: () => void): void {
    this.cleanups.add(cleanup);
  }

  setRenderer(renderer: DocumentRenderer | null): void {
    this.activeRenderer = renderer;
  }

  getRenderer(): DocumentRenderer | null {
    return this.activeRenderer;
  }

  async abortAndDestroyRenderer(): Promise<void> {
    for (const controller of this.abortControllers) {
      controller.abort();
    }
    this.abortControllers.clear();

    const renderer = this.activeRenderer;
    this.activeRenderer = null;
    if (renderer) {
      try {
        renderer.cancel?.();
        await renderer.destroy();
      } catch (err) {
        console.warn('[document-viewer] Error while destroying renderer:', err);
      }
    }

    for (const url of this.objectUrls) {
      URL.revokeObjectURL(url);
    }
    this.objectUrls.clear();
  }

  async disposeAll(): Promise<void> {
    await this.abortAndDestroyRenderer();
    for (const cleanup of this.cleanups) {
      try {
        cleanup();
      } catch (err) {
        console.warn('[document-viewer] Cleanup error:', err);
      }
    }
    this.cleanups.clear();
  }
}
