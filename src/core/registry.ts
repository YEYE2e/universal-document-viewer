import type { DocumentFormat, DocumentRenderer, RendererFactory } from '../types/index.js';

export interface RendererRegistration {
  id: string;
  formats: readonly DocumentFormat[];
  factory: RendererFactory;
  priority?: number;
}

interface InternalEntry {
  id: string;
  formats: Set<DocumentFormat>;
  factory: RendererFactory;
  priority: number;
}

/**
 * Dynamic renderer registry supporting lazy factories and priority ordering.
 * Allows registering new document formats without modifying core viewer code.
 */
export class RendererRegistry {
  private readonly entries: InternalEntry[] = [];

  register(registration: RendererRegistration): void {
    const existingIdx = this.entries.findIndex((e) => e.id === registration.id);
    if (existingIdx !== -1) {
      this.entries.splice(existingIdx, 1);
    }

    this.entries.push({
      id: registration.id,
      formats: new Set(registration.formats),
      factory: registration.factory,
      priority: registration.priority ?? 0,
    });

    this.entries.sort((a, b) => b.priority - a.priority);
  }

  unregister(id: string): boolean {
    const idx = this.entries.findIndex((e) => e.id === id);
    if (idx === -1) return false;
    this.entries.splice(idx, 1);
    return true;
  }

  has(format: DocumentFormat): boolean {
    return this.entries.some((e) => e.formats.has(format));
  }

  getRegistration(format: DocumentFormat): RendererRegistration | undefined {
    const match = this.entries.find((e) => e.formats.has(format));
    if (!match) return undefined;
    return {
      id: match.id,
      formats: Array.from(match.formats),
      factory: match.factory,
      priority: match.priority,
    };
  }

  async resolve(format: DocumentFormat): Promise<DocumentRenderer | null> {
    const entry = this.entries.find((e) => e.formats.has(format));
    if (!entry) return null;
    return await entry.factory();
  }

  listSupportedFormats(): DocumentFormat[] {
    const set = new Set<DocumentFormat>();
    for (const entry of this.entries) {
      for (const fmt of entry.formats) {
        set.add(fmt);
      }
    }
    return Array.from(set);
  }

  clone(): RendererRegistry {
    const copy = new RendererRegistry();
    for (const entry of this.entries) {
      copy.register({
        id: entry.id,
        formats: Array.from(entry.formats),
        factory: entry.factory,
        priority: entry.priority,
      });
    }
    return copy;
  }
}
