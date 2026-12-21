import { DocumentViewerError } from '../core/errors.js';

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

export interface ValidatedUrl {
  href: string;
  isBlob: boolean;
  isSameOrigin: boolean;
}

/**
 * Validates URLs allowed as document sources or embedded links.
 * Rejects javascript:, vbscript:, non-image data:, and control characters.
 */
export function validateDocumentUrl(rawUrl: string | URL): ValidatedUrl {
  const input = rawUrl instanceof URL ? rawUrl.href : rawUrl.trim();
  if (!input || hasControlChars(input)) {
    throw new DocumentViewerError('INVALID_URL', 'The document URL is empty or invalid.');
  }

  const base =
    typeof globalThis.location !== 'undefined' && globalThis.location.href
      ? globalThis.location.href
      : 'http://localhost/';

  let parsed: URL;
  try {
    parsed = new URL(input, base);
  } catch (cause) {
    throw new DocumentViewerError('INVALID_URL', `Malformed document URL: "${input}".`, {
      cause,
    });
  }

  const protocol = parsed.protocol.toLowerCase();
  if (protocol !== 'http:' && protocol !== 'https:' && protocol !== 'blob:') {
    throw new DocumentViewerError(
      'SECURITY_VIOLATION',
      `Blocked unsafe URL protocol "${protocol}". Only http:, https:, blob:, and relative paths are permitted.`,
    );
  }

  const isSameOrigin =
    protocol === 'blob:' ||
    (typeof globalThis.location !== 'undefined' && parsed.origin === globalThis.location.origin);

  return {
    href: parsed.href,
    isBlob: protocol === 'blob:',
    isSameOrigin,
  };
}

/**
 * Validates hyperlink URLs extracted from rendered documents (DOCX, Markdown).
 */
export function isSafeLinkUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || hasControlChars(trimmed)) {
    return false;
  }
  if (trimmed.startsWith('#') || trimmed.startsWith('/') || trimmed.startsWith('./') || trimmed.startsWith('../')) {
    return true;
  }
  try {
    const parsed = new URL(trimmed, 'http://localhost/');
    const proto = parsed.protocol.toLowerCase();
    return proto === 'http:' || proto === 'https:' || proto === 'mailto:' || proto === 'tel:';
  } catch {
    return false;
  }
}

/**
 * Checks whether an image/media source URL is safe to load under the current policy.
 */
export function isSafeMediaUrl(rawUrl: string, allowExternalResources: boolean): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || hasControlChars(trimmed)) {
    return false;
  }
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('data:image/') && !lower.startsWith('data:image/svg+xml')) {
    return true;
  }
  if (lower.startsWith('blob:')) {
    return true;
  }
  if (trimmed.startsWith('/') || trimmed.startsWith('./') || trimmed.startsWith('../')) {
    return true;
  }
  if (allowExternalResources) {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }
  return false;
}
