import { isSafeLinkUrl, isSafeMediaUrl } from './url-validator.js';

export interface SafeHtmlOptions {
  elements?: readonly string[];
  attributes?: readonly string[];
}

const DEFAULT_SAFE_HTML_ELEMENTS = [
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'br',
  'hr',
  'blockquote',
  'pre',
  'code',
  'ul',
  'ol',
  'li',
  'dl',
  'dt',
  'dd',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'strong',
  'b',
  'em',
  'i',
  'del',
  's',
  'u',
  'small',
  'sub',
  'sup',
  'a',
  'img',
  'span',
  'div',
] as const;

const DEFAULT_SAFE_HTML_ATTRIBUTES = [
  'href',
  'title',
  'alt',
  'src',
  'class',
  'colspan',
  'rowspan',
  'align',
] as const;

interface SanitizerLike {
  setHTML?: (html: string, options?: { sanitizer?: { elements: string[]; attributes: string[] } }) => void;
}

import type DOMPurifyDefault from 'dompurify';

type DOMPurifyInstance = typeof DOMPurifyDefault;
let domPurifyPromise: Promise<DOMPurifyInstance> | null = null;

async function loadDOMPurify(): Promise<DOMPurifyInstance> {
  if (!domPurifyPromise) {
    domPurifyPromise = import('dompurify').then((mod) => mod.default ?? (mod as unknown as DOMPurifyInstance));
  }
  return domPurifyPromise;
}

/**
 * Safely renders untrusted HTML into an element.
 * Prefers the native Sanitizer API (`Element.prototype.setHTML`) when available,
 * and falls back to lazy-loaded DOMPurify matching strict allowlist semantics.
 */
export async function safeSetHTML(
  element: Element,
  html: string,
  options?: SafeHtmlOptions & { allowExternalResources?: boolean },
): Promise<void> {
  const elements = [...(options?.elements ?? DEFAULT_SAFE_HTML_ELEMENTS)];
  const attributes = [...(options?.attributes ?? DEFAULT_SAFE_HTML_ATTRIBUTES)];
  const allowExternal = options?.allowExternalResources ?? false;

  const target = element as Element & SanitizerLike;
  if (typeof target.setHTML === 'function') {
    target.setHTML(html, { sanitizer: { elements, attributes } });
  } else {
    const DOMPurify = await loadDOMPurify();
    const clean = DOMPurify.sanitize(html, {
      ALLOWED_TAGS: [...elements, '#text'],
      ALLOWED_ATTR: attributes,
      ALLOW_ARIA_ATTR: false,
      ALLOW_DATA_ATTR: false,
      KEEP_CONTENT: false,
    });
    element.innerHTML = clean;
  }

  // Defense-in-depth: remove any active element that a partial/polyfilled setHTML might leave behind
  for (const dangerous of Array.from(
    element.querySelectorAll('script, iframe, object, embed, form, style'),
  )) {
    dangerous.remove();
  }
  for (const node of Array.from(element.querySelectorAll('*'))) {
    for (const attr of Array.from(node.attributes)) {
      if (attr.name.toLowerCase().startsWith('on')) {
        node.removeAttribute(attr.name);
      }
    }
  }

  // Enforce URL allowlists on anchors and images after insertion
  sanitizeLinksAndMedia(element, allowExternal);
}

/**
 * Sanitizes an SVG string using DOMPurify (strict SVG profile) and returns clean SVG markup.
 */
export async function sanitizeSvg(svgText: string): Promise<string> {
  const DOMPurify = await loadDOMPurify();

  const onAfterAttr = (node: Element): void => {
    if (node.tagName && node.tagName.toLowerCase() === 'svg') {
      node.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    }
    for (const attr of Array.from(node.attributes)) {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim().toLowerCase();
      if (name.startsWith('on')) {
        node.removeAttribute(attr.name);
      } else if (
        (name === 'href' || name === 'xlink:href' || name === 'src') &&
        !val.startsWith('#')
      ) {
        node.removeAttribute(attr.name);
      } else if (val.includes('url(') && !/url\(#[^)]+\)/i.test(val)) {
        node.removeAttribute(attr.name);
      }
    }
  };

  DOMPurify.addHook('afterSanitizeAttributes', onAfterAttr);
  let clean: string;
  try {
    clean = DOMPurify.sanitize(svgText, {
      USE_PROFILES: { svg: true, svgFilters: true },
      FORBID_TAGS: [
        'script',
        'foreignObject',
        'iframe',
        'object',
        'embed',
        'a',
        'animate',
        'animateTransform',
        'set',
        'style',
      ],
      FORBID_ATTR: ['onload', 'onerror', 'onclick', 'onmouseover', 'onfocus', 'formaction'],
      ALLOW_DATA_ATTR: false,
      ALLOW_ARIA_ATTR: false,
    });
  } finally {
    DOMPurify.removeHook('afterSanitizeAttributes', onAfterAttr);
  }

  // Wrap in a valid SVG root if DOMPurify stripped everything (malicious payload)
  return clean.trim().includes('<svg')
    ? clean
    : '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"></svg>';
}

/**
 * Sanitizes an SVG string using DOMPurify (strict SVG profile) and returns a Blob URL
 * suitable for rendering exclusively inside an `<img>` element (double isolation).
 */
export async function sanitizeSvgToBlobUrl(svgText: string): Promise<string> {
  const payload = await sanitizeSvg(svgText);
  const blob = new Blob([payload], { type: 'image/svg+xml;charset=utf-8' });
  return URL.createObjectURL(blob);
}

const FORBIDDEN_DOM_TAGS = [
  'script',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'applet',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'meta',
  'link',
  'base',
];

/**
 * Post-sanitizes DOM generated by trusted-but-complex parsers like `docx-preview`.
 * Preserves document formatting while removing active content, event handlers, and unsafe URLs.
 */
export function sanitizeRenderedDom(root: Element, allowExternalResources: boolean): void {
  const selector = FORBIDDEN_DOM_TAGS.join(',');
  for (const el of Array.from(root.querySelectorAll(selector))) {
    el.remove();
  }

  for (const el of Array.from(root.querySelectorAll('*'))) {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on') || name === 'srcdoc' || name === 'formaction') {
        el.removeAttribute(attr.name);
      }
    }
  }

  // Remove external @import / url(http...) rules from embedded <style> blocks
  if (!allowExternalResources) {
    for (const styleEl of Array.from(root.querySelectorAll('style'))) {
      const css = styleEl.textContent ?? '';
      const cleaned = css
        .replace(/@import\s+[^;]+;/gi, '')
        .replace(/url\(\s*(['"]?)https?:\/\/[^)]+\1\s*\)/gi, 'none');
      if (cleaned !== css) {
        styleEl.textContent = cleaned;
      }
    }
  }

  sanitizeLinksAndMedia(root, allowExternalResources);
}

function sanitizeLinksAndMedia(root: Element, allowExternalResources: boolean): void {
  for (const anchor of Array.from(root.querySelectorAll('a'))) {
    const href = anchor.getAttribute('href');
    if (href && !isSafeLinkUrl(href)) {
      anchor.removeAttribute('href');
    } else if (href) {
      anchor.setAttribute('rel', 'noopener noreferrer');
      anchor.setAttribute('target', '_blank');
    }
  }

  for (const img of Array.from(root.querySelectorAll('img'))) {
    const src = img.getAttribute('src');
    if (src && !isSafeMediaUrl(src, allowExternalResources)) {
      img.removeAttribute('src');
      img.setAttribute('data-udv-blocked-src', 'true');
    }
    img.setAttribute('loading', 'lazy');
    img.setAttribute('decoding', 'async');
  }
}
