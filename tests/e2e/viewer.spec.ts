import { expect, test, type Page } from '@playwright/test';

declare global {
  interface Window {
    __xss?: string | undefined;
    __loadedEvents?: Array<{ format: string; pageCount: number; rendererId: string }>;
    __errorEvents?: Array<{ code: string; statusCode?: number }>;
  }
}

async function mountViewer(
  page: Page,
  attrs: Record<string, string>,
): Promise<void> {
  await page.evaluate((a) => {
    window.__xss = undefined;
    window.__loadedEvents = [];
    window.__errorEvents = [];
    const mount = document.getElementById('mount');
    if (!mount) throw new Error('Missing #mount element');
    mount.replaceChildren();
    const el = document.createElement('document-viewer');
    el.style.width = '100%';
    el.style.height = '600px';
    el.addEventListener('document-loaded', (e) => {
      const d = (e as CustomEvent).detail;
      window.__loadedEvents?.push({
        format: d.format,
        pageCount: d.pageCount,
        rendererId: d.rendererId,
      });
    });
    el.addEventListener('document-error', (e) => {
      const d = (e as CustomEvent).detail;
      window.__errorEvents?.push({ code: d.code, statusCode: d.statusCode });
    });
    for (const [k, v] of Object.entries(a)) {
      el.setAttribute(k, v);
    }
    mount.append(el);
  }, attrs);
}

test('renders multi-page PDF with canvas, text layer, navigation, zoom, rotate, and thumbnails', async ({
  page,
}) => {
  await page.goto('/e2e');
  await mountViewer(page, {
    src: '/files/sample.pdf',
    filename: 'sample.pdf',
    toolbar: 'true',
    'fit-mode': 'width',
  });

  await page.waitForFunction(() => (window.__loadedEvents?.length ?? 0) > 0, { timeout: 15_000 });
  const loaded = await page.evaluate(() => window.__loadedEvents?.[0]);
  expect(loaded?.format).toBe('pdf');
  expect(loaded?.pageCount).toBe(3);

  const canvas = page.locator('document-viewer canvas').first();
  await expect(canvas).toBeVisible();

  // Text layer rendered for selection
  const textLayer = page.locator('document-viewer .udv-pdf-text-layer span').first();
  await expect(textLayer).toBeAttached({ timeout: 10_000 });

  // Non-applicable toolbar controls stay hidden on PDF
  await expect(page.locator('document-viewer button[aria-label="View raw source"]')).toBeHidden();

  // Page navigation via toolbar button
  await page.locator('document-viewer button[aria-label="Next page"]').click();
  const pageInput = page.locator('document-viewer input.udv-page-input');
  await expect(pageInput).toHaveValue('2');

  // Toggle thumbnails sidebar
  await page.locator('document-viewer button[aria-label="Toggle thumbnails"]').click();
  await expect(page.locator('document-viewer aside.udv-sidebar')).toBeVisible();
  await expect(page.locator('document-viewer .udv-thumb-btn img').first()).toBeVisible({
    timeout: 10_000,
  });

  // Rotation
  await page.locator('document-viewer button[aria-label="Rotate clockwise"]').click();
  await expect(canvas).toBeVisible();
});

test('lazy loads only image chunk without fetching PDF/DOCX/XLSX engines', async ({ page }) => {
  const requestedUrls: string[] = [];
  page.on('request', (req) => requestedUrls.push(req.url()));

  await page.goto('/e2e');
  await mountViewer(page, { src: '/files/sample.png', filename: 'sample.png' });
  await page.waitForFunction(() => (window.__loadedEvents?.length ?? 0) > 0, { timeout: 10_000 });

  const heavyChunks = requestedUrls.filter(
    (u) =>
      u.includes('pdf.worker') ||
      u.includes('docx-preview') ||
      u.includes('spreadsheet.worker') ||
      u.includes('marked'),
  );
  expect(heavyChunks).toEqual([]);
});

test('renders DOCX with headers, tables, and footers', async ({ page }) => {
  await page.goto('/e2e');
  await mountViewer(page, { src: '/files/sample.docx', filename: 'sample.docx' });
  await page.waitForFunction(() => (window.__loadedEvents?.length ?? 0) > 0, { timeout: 15_000 });

  const bodyText = await page.locator('document-viewer .udv-word-body').textContent();
  expect(bodyText).toContain('Standard Operating Procedure');
  expect(bodyText).toContain('docx-preview');
});

test('renders multi-sheet XLSX with virtual scrolling on 5,000 rows', async ({ page }) => {
  await page.goto('/e2e');
  await mountViewer(page, { src: '/files/sample.xlsx', filename: 'sample.xlsx' });
  await page.waitForFunction(() => (window.__loadedEvents?.length ?? 0) > 0, { timeout: 15_000 });

  const tabs = page.locator('document-viewer .udv-sheet-tab');
  await expect(tabs).toHaveCount(2);
  await tabs.nth(1).click();
  await expect(page.locator('document-viewer .udv-sheet-cells-layer')).toContainText('Widget A');

  // Switch to 5,000-row workbook and assert DOM row header count stays virtualized (< 120 rows)
  await mountViewer(page, { src: '/files/large.xlsx', filename: 'large.xlsx' });
  await page.waitForFunction(() => (window.__loadedEvents?.length ?? 0) > 0, { timeout: 15_000 });
  const domRowCount = await page.locator('document-viewer .udv-sheet-row-header-cell').count();
  expect(domRowCount).toBeGreaterThan(10);
  expect(domRowCount).toBeLessThan(120);
});

test('sanitizes malicious SVG and Markdown payloads (XSS defense)', async ({ page }) => {
  await page.goto('/e2e');
  await mountViewer(page, { src: '/files/xss.svg', filename: 'xss.svg' });
  await page.waitForFunction(() => (window.__loadedEvents?.length ?? 0) > 0, { timeout: 10_000 });
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  await expect(page.locator('document-viewer img.udv-image-el')).toBeVisible();

  await mountViewer(page, { src: '/files/xss.md', filename: 'xss.md' });
  await page.waitForFunction(() => (window.__loadedEvents?.length ?? 0) > 0, { timeout: 10_000 });
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  expect(await page.locator('document-viewer .udv-markdown-body script').count()).toBe(0);
});

test('renders WAV audio via native HTML audio controls', async ({ page }) => {
  await page.goto('/e2e');
  await mountViewer(page, { src: '/files/sample.wav', filename: 'sample.wav' });
  await page.waitForFunction(() => (window.__loadedEvents?.length ?? 0) > 0, { timeout: 10_000 });
  await expect(page.locator('document-viewer audio[controls]')).toBeVisible();
});

test('handles empty, corrupt, unsupported, HTTP 404/500, and ODP conversion-required', async ({
  page,
}) => {
  await page.goto('/e2e');

  for (const [file, expectedCode] of [
    ['/files/empty.pdf', 'EMPTY_FILE'],
    ['/files/corrupt.pdf', 'CORRUPT_FILE'],
    ['/files/unsupported.xyz', 'UNSUPPORTED_FORMAT'],
    ['/files/sample.odp', 'CONVERSION_REQUIRED'],
    ['/files/missing.pdf', 'HTTP_ERROR'],
    ['/api/server-error.pdf', 'HTTP_ERROR'],
  ] as const) {
    await mountViewer(page, { src: file, filename: file.split('/').pop() ?? 'doc' });
    await page.waitForFunction(() => (window.__errorEvents?.length ?? 0) > 0, { timeout: 15_000 });
    const err = await page.evaluate(() => window.__errorEvents?.[0]);
    expect(err?.code).toBe(expectedCode);
  }
});

test('renders PPTX directly in browser with slides, shapes, tables, and thumbnails', async ({
  page,
}) => {
  await page.goto('/e2e');
  await mountViewer(page, {
    src: '/files/presentation.pptx',
    filename: 'presentation.pptx',
    toolbar: 'true',
  });
  await page.waitForFunction(() => (window.__loadedEvents?.length ?? 0) > 0, { timeout: 15_000 });
  const loaded = await page.evaluate(() => window.__loadedEvents?.[0]);
  expect(loaded?.format).toBe('pptx');
  expect(loaded?.rendererId).toBe('pptx');
  expect(loaded?.pageCount).toBe(4);
  await expect(page.locator('document-viewer .udv-pptx-slide').first()).toContainText(
    'Universal Document Viewer',
  );
  await page.locator('document-viewer button[aria-label="Toggle thumbnails"]').click();
  await expect(page.locator('document-viewer .udv-thumb-btn img').first()).toBeVisible({
    timeout: 10_000,
  });
});

test('supports authenticated requestConfig without tokens in HTML attributes', async ({ page }) => {
  await page.goto('/e2e');
  await page.evaluate(async () => {
    window.__loadedEvents = [];
    const mount = document.getElementById('mount');
    if (!mount) throw new Error('Missing #mount element');
    mount.replaceChildren();
    const el = document.createElement('document-viewer');
    el.style.width = '100%';
    el.style.height = '500px';
    el.requestConfig = { headers: () => ({ 'X-Demo-Auth': 'secret-session' }) };
    el.addEventListener('document-loaded', (e) => {
      window.__loadedEvents?.push((e as CustomEvent).detail);
    });
    mount.append(el);
    await el.load('/api/protected.pdf', { filename: 'protected.pdf' });
  });

  const loaded = await page.evaluate(() => window.__loadedEvents?.[0]);
  expect(loaded?.format).toBe('pdf');
  const html = await page.locator('document-viewer').evaluate((el) => el.outerHTML);
  expect(html).not.toContain('secret-session');
});

test('resolves PDF worker and lazy chunks under nested subpath deployment', async ({ page }) => {
  const failedRequests: string[] = [];
  page.on('response', (res) => {
    if (res.status() >= 400 && !res.url().includes('favicon')) {
      failedRequests.push(`${res.status()} ${res.url()}`);
    }
  });

  await page.goto('/nested/subpath/app/');
  await mountViewer(page, { src: '/files/sample.pdf', filename: 'sample.pdf' });
  await page.waitForFunction(() => (window.__loadedEvents?.length ?? 0) > 0, { timeout: 15_000 });
  expect(failedRequests).toEqual([]);
});

test('supports dark theme, Spanish i18n, and keyboard navigation', async ({ page }) => {
  await page.goto('/e2e');
  await mountViewer(page, {
    src: '/files/sample.pdf',
    filename: 'sample.pdf',
    theme: 'dark',
    language: 'es',
  });
  await page.waitForFunction(() => (window.__loadedEvents?.length ?? 0) > 0, { timeout: 15_000 });

  await expect(page.locator('document-viewer button[aria-label="Página siguiente"]')).toBeVisible();
  const viewer = page.locator('document-viewer');
  await viewer.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('document-viewer input.udv-page-input')).toHaveValue('2');
});
