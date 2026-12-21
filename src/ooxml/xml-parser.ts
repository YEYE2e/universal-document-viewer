export interface XmlNode {
  tag: string;
  localName: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

export function decodeXmlEntities(input: string): string {
  if (!input.includes('&')) return input;
  return input.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (full, entity: string) => {
    if (entity.startsWith('#x')) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : full;
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : full;
    }
    return NAMED_ENTITIES[entity] ?? full;
  });
}

function getLocalName(tag: string): string {
  const idx = tag.indexOf(':');
  return idx === -1 ? tag : tag.slice(idx + 1);
}

function parseAttributes(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  let i = 0;
  const len = raw.length;

  while (i < len) {
    while (i < len && /\s/.test(raw.charAt(i))) i++;
    if (i >= len) break;

    const nameStart = i;
    while (i < len && !/[\s=/>]/.test(raw.charAt(i))) i++;
    const name = raw.slice(nameStart, i);
    if (!name) {
      i++;
      continue;
    }

    while (i < len && /\s/.test(raw.charAt(i))) i++;
    if (raw.charAt(i) !== '=') {
      attrs[name] = '';
      continue;
    }
    i++; // skip '='
    while (i < len && /\s/.test(raw.charAt(i))) i++;

    const quote = raw.charAt(i);
    if (quote === '"' || quote === "'") {
      i++;
      const valStart = i;
      while (i < len && raw.charAt(i) !== quote) i++;
      attrs[name] = decodeXmlEntities(raw.slice(valStart, i));
      i++; // skip closing quote
    } else {
      const valStart = i;
      while (i < len && !/[\s>]/.test(raw.charAt(i))) i++;
      attrs[name] = decodeXmlEntities(raw.slice(valStart, i));
    }
  }

  return attrs;
}

/**
 * Lightweight, zero-dependency XML parser that runs identically in Web Workers,
 * browsers, and Node/jsdom (where DOMParser may not exist).
 */
export function parseXml(xml: string): XmlNode {
  const root: XmlNode = {
    tag: '#document',
    localName: '#document',
    attrs: {},
    children: [],
    text: '',
  };

  const stack: XmlNode[] = [root];
  const len = xml.length;
  let pos = 0;

  while (pos < len) {
    const lt = xml.indexOf('<', pos);
    if (lt === -1) {
      const tail = xml.slice(pos);
      if (tail) {
        const current = stack[stack.length - 1];
        if (current) current.text += decodeXmlEntities(tail);
      }
      break;
    }

    if (lt > pos) {
      const chunk = xml.slice(pos, lt);
      const current = stack[stack.length - 1];
      if (current) current.text += decodeXmlEntities(chunk);
    }

    // Comment <!-- ... -->
    if (xml.startsWith('<!--', lt)) {
      const end = xml.indexOf('-->', lt + 4);
      pos = end === -1 ? len : end + 3;
      continue;
    }

    // CDATA <![CDATA[ ... ]]>
    if (xml.startsWith('<![CDATA[', lt)) {
      const end = xml.indexOf(']]>', lt + 9);
      const content = end === -1 ? xml.slice(lt + 9) : xml.slice(lt + 9, end);
      const current = stack[stack.length - 1];
      if (current) current.text += content;
      pos = end === -1 ? len : end + 3;
      continue;
    }

    // Processing instruction <?...?> or DOCTYPE <!...>
    if (xml.startsWith('<?', lt)) {
      const end = xml.indexOf('?>', lt + 2);
      pos = end === -1 ? len : end + 2;
      continue;
    }
    if (xml.startsWith('<!', lt)) {
      const end = xml.indexOf('>', lt + 2);
      pos = end === -1 ? len : end + 1;
      continue;
    }

    // Find end of tag (respecting quoted attribute values containing '>')
    let gt = -1;
    let inQuote: string | null = null;
    for (let i = lt + 1; i < len; i++) {
      const ch = xml.charAt(i);
      if (inQuote) {
        if (ch === inQuote) inQuote = null;
      } else if (ch === '"' || ch === "'") {
        inQuote = ch;
      } else if (ch === '>') {
        gt = i;
        break;
      }
    }
    if (gt === -1) break;

    const rawTag = xml.slice(lt + 1, gt).trim();
    pos = gt + 1;
    if (!rawTag) continue;

    // Closing tag
    if (rawTag.startsWith('/')) {
      const closeName = getLocalName(rawTag.slice(1).trim());
      for (let i = stack.length - 1; i >= 1; i--) {
        if (stack[i]?.localName === closeName) {
          stack.length = i;
          break;
        }
      }
      continue;
    }

    const selfClosing = rawTag.endsWith('/');
    const inner = selfClosing ? rawTag.slice(0, -1).trim() : rawTag;
    const spaceIdx = inner.search(/[\s]/);
    const tag = spaceIdx === -1 ? inner : inner.slice(0, spaceIdx);
    const attrStr = spaceIdx === -1 ? '' : inner.slice(spaceIdx + 1);

    const node: XmlNode = {
      tag,
      localName: getLocalName(tag),
      attrs: attrStr ? parseAttributes(attrStr) : {},
      children: [],
      text: '',
    };

    const parent = stack[stack.length - 1];
    if (parent) parent.children.push(node);
    if (!selfClosing) {
      stack.push(node);
    }
  }

  return root.children[0] ?? root;
}

export function child(node: XmlNode | undefined, localName: string): XmlNode | undefined {
  if (!node) return undefined;
  return node.children.find((c) => c.localName === localName);
}

export function children(node: XmlNode | undefined, localName?: string): XmlNode[] {
  if (!node) return [];
  if (!localName) return node.children;
  return node.children.filter((c) => c.localName === localName);
}

export function descendants(node: XmlNode | undefined, localName: string): XmlNode[] {
  if (!node) return [];
  const out: XmlNode[] = [];
  const walk = (n: XmlNode): void => {
    for (const c of n.children) {
      if (c.localName === localName) out.push(c);
      walk(c);
    }
  };
  walk(node);
  return out;
}

export function attr(node: XmlNode | undefined, name: string): string | undefined {
  if (!node) return undefined;
  if (name in node.attrs) return node.attrs[name];
  const idx = name.indexOf(':');
  const wanted = idx === -1 ? name : name.slice(idx + 1);
  for (const [k, v] of Object.entries(node.attrs)) {
    if (getLocalName(k) === wanted) return v;
  }
  return undefined;
}

export function numAttr(node: XmlNode | undefined, name: string, fallback = 0): number {
  const v = attr(node, name);
  if (v === undefined || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function boolAttr(node: XmlNode | undefined, name: string, fallback = false): boolean {
  const v = attr(node, name);
  if (v === undefined) return fallback;
  return v === '1' || v === 'true' || v === 'on';
}

export function textOf(node: XmlNode | undefined): string {
  if (!node) return '';
  let out = node.text;
  for (const c of node.children) {
    out += textOf(c);
  }
  return out;
}
