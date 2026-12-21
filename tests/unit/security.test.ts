import { describe, expect, it } from 'vitest';
import { assertFileSizeAllowed } from '../../src/security/size-guard.js';
import { isSafeLinkUrl, isSafeMediaUrl, validateDocumentUrl } from '../../src/security/url-validator.js';
import { inspectZipArchive } from '../../src/security/zip-guard.js';
import { safeSetHTML, sanitizeRenderedDom, sanitizeSvg } from '../../src/security/sanitizer.js';
import { DEFAULT_SECURITY_POLICY } from '../../src/types/index.js';
import { DocumentViewerError } from '../../src/core/errors.js';
import JSZip from 'jszip';

describe('url-validator', () => {
  it('allows http, https, blob, and relative paths', () => {
    expect(validateDocumentUrl('https://example.com/doc.pdf').href).toBe('https://example.com/doc.pdf');
    expect(validateDocumentUrl('http://localhost:8080/a.pdf').isSameOrigin).toBe(false);
    expect(validateDocumentUrl('/documents/a.pdf').href).toContain('/documents/a.pdf');
    expect(validateDocumentUrl('blob:https://example.com/123').isBlob).toBe(true);
  });

  it('blocks javascript:, vbscript:, data:, and control chars', () => {
    expect(() => validateDocumentUrl('javascript:alert(1)')).toThrow(DocumentViewerError);
    expect(() => validateDocumentUrl('vbscript:msgbox(1)')).toThrow(DocumentViewerError);
    expect(() => validateDocumentUrl('data:text/html,<script>alert(1)</script>')).toThrow(DocumentViewerError);
    expect(() => validateDocumentUrl('https://example.com/a\n.pdf')).toThrow(DocumentViewerError);
  });

  it('filters unsafe links and external media URLs', () => {
    expect(isSafeLinkUrl('https://example.com')).toBe(true);
    expect(isSafeLinkUrl('mailto:test@example.com')).toBe(true);
    expect(isSafeLinkUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeMediaUrl('https://evil.example/pixel.png', false)).toBe(false);
    expect(isSafeMediaUrl('https://cdn.example/img.png', true)).toBe(true);
    expect(isSafeMediaUrl('data:image/svg+xml;base64,PHN2Zz4=', true)).toBe(false);
    expect(isSafeMediaUrl('data:image/png;base64,AAAA', false)).toBe(true);
  });
});

describe('size-guard', () => {
  it('rejects empty files and oversized files', () => {
    expect(() => assertFileSizeAllowed(0, DEFAULT_SECURITY_POLICY, 'empty.pdf')).toThrow(/empty/i);
    expect(() =>
      assertFileSizeAllowed(60 * 1024 * 1024, DEFAULT_SECURITY_POLICY, 'huge.pdf'),
    ).toThrow(/exceeds/i);
    expect(() => assertFileSizeAllowed(1024, DEFAULT_SECURITY_POLICY, 'ok.pdf')).not.toThrow();
  });
});

describe('zip-guard', () => {
  it('accepts normal ZIP archives', async () => {
    const zip = new JSZip();
    zip.file('word/document.xml', '<doc>Hello</doc>');
    const buf = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
    const entries = inspectZipArchive(buf, DEFAULT_SECURITY_POLICY);
    expect(entries).toContain('word/document.xml');
  });

  it('rejects path traversal entries in ZIP archives', async () => {
    const zip = new JSZip();
    zip.file('../evil.txt', 'boom');
    const buf = await zip.generateAsync({ type: 'uint8array' });
    expect(() => inspectZipArchive(buf, DEFAULT_SECURITY_POLICY)).toThrow(DocumentViewerError);
  });

  it('rejects high compression ratio zip bombs', async () => {
    const zip = new JSZip();
    zip.file('bomb.txt', 'A'.repeat(200_000));
    const buf = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
    expect(() =>
      inspectZipArchive(buf, {
        maxZipEntries: 100,
        maxZipUncompressedBytes: 10_000_000,
        maxZipCompressionRatio: 10,
      }),
    ).toThrow(/ratio|bomb/i);
  });
});

describe('sanitizer', () => {
  it('strips script tags, event handlers, and javascript URLs via safeSetHTML', async () => {
    const div = document.createElement('div');
    await safeSetHTML(
      div,
      '<p>Safe</p><script>window.__xss=1</script><img src="x" onerror="window.__xss=2"><a href="javascript:alert(1)">Link</a>',
    );
    expect(div.querySelector('script')).toBeNull();
    expect(div.querySelector('img')?.getAttribute('onerror')).toBeNull();
    expect(div.querySelector('a')?.getAttribute('href')).toBeNull();
    expect(div.textContent).toContain('Safe');
  });

  it('strips active content from rendered DOCX DOM', () => {
    const container = document.createElement('div');
    container.innerHTML =
      '<style>@import url("https://evil.test/x.css"); p { color: red; }</style><p onclick="bad()">Text</p><iframe src="https://evil.test"></iframe><a href="javascript:bad()">x</a>';
    sanitizeRenderedDom(container, false);
    expect(container.querySelector('iframe')).toBeNull();
    expect(container.querySelector('p')?.getAttribute('onclick')).toBeNull();
    expect(container.querySelector('a')?.getAttribute('href')).toBeNull();
    expect(container.querySelector('style')?.textContent).not.toContain('@import');
  });

  it('sanitizes malicious SVG markup strictly', async () => {
    const clean = await sanitizeSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script><foreignObject><p>x</p></foreignObject><rect width="10" height="10"/></svg>',
    );
    expect(clean).toContain('<svg');
    expect(clean).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(clean).toContain('<rect');
    expect(clean.toLowerCase()).not.toContain('<script');
    expect(clean.toLowerCase()).not.toContain('onload=');
    expect(clean.toLowerCase()).not.toContain('<foreignobject');
  });
});
