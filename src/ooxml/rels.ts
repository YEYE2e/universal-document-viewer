import { attr, children, parseXml } from './xml-parser.js';

export interface OoxmlRelationship {
  id: string;
  type: string;
  target: string;
  targetMode?: string;
}

export function parseRelationships(xml: string | null | undefined): Map<string, OoxmlRelationship> {
  const map = new Map<string, OoxmlRelationship>();
  if (!xml) return map;
  const doc = parseXml(xml);
  for (const rel of children(doc, 'Relationship')) {
    const id = attr(rel, 'Id');
    const type = attr(rel, 'Type') ?? '';
    const target = attr(rel, 'Target') ?? '';
    const targetMode = attr(rel, 'TargetMode');
    if (id) {
      map.set(id, {
        id,
        type,
        target,
        ...(targetMode ? { targetMode } : {}),
      });
    }
  }
  return map;
}

/**
 * Resolves an OOXML relationship target relative to the owning part path.
 * E.g. resolveOoxmlPath('xl/worksheets/sheet1.xml', '../drawings/drawing1.xml') -> 'xl/drawings/drawing1.xml'.
 */
export function resolveOoxmlPath(basePartPath: string, target: string): string {
  if (target.startsWith('/')) {
    return target.slice(1);
  }
  const baseParts = basePartPath.split('/');
  baseParts.pop(); // remove filename
  for (const seg of target.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      baseParts.pop();
    } else {
      baseParts.push(seg);
    }
  }
  return baseParts.join('/');
}

export function getRelsPathForPart(partPath: string): string {
  const slashIdx = partPath.lastIndexOf('/');
  if (slashIdx === -1) return `_rels/${partPath}.rels`;
  const dir = partPath.slice(0, slashIdx);
  const file = partPath.slice(slashIdx + 1);
  return `${dir}/_rels/${file}.rels`;
}

export function inferMediaMimeType(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.emf')) return 'image/emf';
  if (lower.endsWith('.wmf')) return 'image/wmf';
  return 'application/octet-stream';
}
