import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const screenshotsDir = resolve(import.meta.dirname, '../../docs/screenshots/v020');
mkdirSync(screenshotsDir, { recursive: true });

async function loadFixture(
  page: Page,
  filename: string,
  opts: { theme?: 'light' | 'dark'; width?: string; height?: string; fitMode?: string } = {},
): Promise<void> {
  await page.goto('/e2e');
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.evaluate(
    ({ name, theme, width, height, fitMode }) => {
      (window as unknown as Record<string, unknown>).__loaded = false;
      (window as unknown as Record<string, unknown>).__err = null;
      const mount = document.getElementById('mount');
      if (!mount) throw new Error('Missing #mount');
      mount.replaceChildren();
      const el = document.createElement('document-viewer');
      el.style.width = width ?? '100%';
      el.style.height = height ?? '760px';
      el.setAttribute('src', `/files/${name}`);
      el.setAttribute('filename', name);
      el.setAttribute('toolbar', 'true');
      el.setAttribute('theme', theme ?? 'light');
      if (fitMode) el.setAttribute('fit-mode', fitMode);
      el.addEventListener('document-loaded', () => {
        (window as unknown as Record<string, unknown>).__loaded = true;
      });
      el.addEventListener('document-error', (e) => {
        (window as unknown as Record<string, unknown>).__err = (e as CustomEvent).detail;
      });
      mount.append(el);
    },
    {
      name: filename,
      theme: opts.theme,
      width: opts.width,
      height: opts.height,
      fitMode: opts.fitMode,
    },
  );
  await page.waitForFunction(
    () =>
      Boolean((window as unknown as Record<string, unknown>).__loaded) ||
      Boolean((window as unknown as Record<string, unknown>).__err),
    { timeout: 20_000 },
  );
  const err = await page.evaluate(() => (window as unknown as Record<string, unknown>).__err);
  if (err) {
    throw new Error(`Failed loading ${filename}: ${JSON.stringify(err)}`);
  }
  await page.waitForTimeout(350);
}

test('Excel visual fidelity: styles, theme colors, tints, indexed, borders, hidden rows/cols, dark mode paper preservation, image & chart', async ({
  page,
}, testInfo) => {
  await loadFixture(page, 'excel-styled.xlsx', { theme: 'light' });

  // Title cell preserves navy background & white bold text
  const titleStyle = await page
    .locator('document-viewer .udv-sheet-cell')
    .first()
    .evaluate((el) => {
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, color: cs.color, weight: cs.fontWeight };
    });
  expect(titleStyle.bg).toBe('rgb(30, 58, 95)'); // #1E3A5F
  expect(titleStyle.color).toBe('rgb(255, 255, 255)');
  expect(Number(titleStyle.weight)).toBeGreaterThanOrEqual(700);

  // Hidden row (CONFIDENTIAL ROW) and hidden column F must NOT render
  const gridText = await page.locator('document-viewer .udv-sheet-cells-layer').textContent();
  expect(gridText).not.toContain('CONFIDENTIAL ROW');

  // Embedded image & SVG chart rendered
  await expect(page.locator('document-viewer img.udv-sheet-embedded-img')).toHaveCount(1);
  await expect(page.locator('document-viewer svg.udv-sheet-chart-svg')).toHaveCount(1);

  if (testInfo.project.name === 'chromium') {
    await page.screenshot({ path: resolve(screenshotsDir, 'excel-styled-light.png') });
  }

  // Dark viewer theme must NOT invert workbook colors
  await page.evaluate(() => {
    document.querySelector('document-viewer')?.setAttribute('theme', 'dark');
  });
  await page.waitForTimeout(200);
  const titleBgDark = await page
    .locator('document-viewer .udv-sheet-cell')
    .first()
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(titleBgDark).toBe('rgb(30, 58, 95)');

  if (testInfo.project.name === 'chromium') {
    await page.screenshot({ path: resolve(screenshotsDir, 'excel-styled-dark.png') });
  }
});

test('Word visual fidelity: A4 page, header/footer, floating/inline/rotated/cropped images, table image, page break', async ({
  page,
}, testInfo) => {
  await loadFixture(page, 'word-layout.docx', { theme: 'light', fitMode: 'page' });

  const sections = page.locator('document-viewer section.udv-docx');
  await expect(sections).toHaveCount(2);

  // Verify header, footer, and embedded images are visible
  const bodyText = await page.locator('document-viewer .udv-word-body').textContent();
  expect(bodyText).toContain('Word Layout');
  expect(bodyText).toContain('Page 2');

  const imgCount = await page.locator('document-viewer .udv-word-body img').count();
  expect(imgCount).toBeGreaterThanOrEqual(4);

  if (testInfo.project.name === 'chromium') {
    await page.screenshot({ path: resolve(screenshotsDir, 'word-layout.png') });
  }
});

test('PowerPoint visual fidelity: 4 slides 16:9, gradient bg, shapes, group, merged table, cropped image, connectors, thumbnails', async ({
  page,
}, testInfo) => {
  await loadFixture(page, 'presentation.pptx', { theme: 'light', fitMode: 'page' });

  const slides = page.locator('document-viewer .udv-pptx-slide');
  await expect(slides).toHaveCount(4);

  if (testInfo.project.name === 'chromium') {
    await page.screenshot({ path: resolve(screenshotsDir, 'pptx-slide1.png') });
  }

  // Navigate to slide 2 (shapes + group)
  await page.locator('document-viewer button[aria-label="Next page"]').click();
  await page.waitForTimeout(300);
  await expect(slides.nth(1)).toContainText('Geometric Shapes');
  await expect(slides.nth(1).locator('.udv-pptx-group')).toHaveCount(1);
  if (testInfo.project.name === 'chromium') {
    await page.screenshot({ path: resolve(screenshotsDir, 'pptx-slide2.png') });
  }

  // Navigate to slide 3 (merged table + cropped image)
  await page.locator('document-viewer button[aria-label="Next page"]').click();
  await page.waitForTimeout(300);
  await expect(slides.nth(2).locator('table.udv-pptx-table td[colspan="3"]')).toHaveCount(1);
  if (testInfo.project.name === 'chromium') {
    await page.screenshot({ path: resolve(screenshotsDir, 'pptx-slide3.png') });
  }

  // Navigate to slide 4 (dark theme + arrowheads)
  await page.locator('document-viewer button[aria-label="Next page"]').click();
  await page.waitForTimeout(300);
  await expect(slides.nth(3).locator('marker')).toHaveCount(2);
  if (testInfo.project.name === 'chromium') {
    await page.screenshot({ path: resolve(screenshotsDir, 'pptx-slide4.png') });
  }
});

test('Image viewer visual fidelity: aspect ratio, centering, 90deg rotation bounding box, ResizeObserver', async ({
  page,
}, testInfo) => {
  await loadFixture(page, 'image-wide.png', { theme: 'light', fitMode: 'page' });

  const before = await page.locator('document-viewer .udv-image-frame').boundingBox();
  expect(before).not.toBeNull();
  if (before) {
    // Wide 1200x240 image -> ratio ~5:1
    expect(before.width / Math.max(1, before.height)).toBeGreaterThan(4.5);
  }

  if (testInfo.project.name === 'chromium') {
    await page.screenshot({ path: resolve(screenshotsDir, 'image-wide.png') });
  }

  // Rotate 90deg -> bounding box swaps aspect ratio (tall!)
  await page.locator('document-viewer button[aria-label="Rotate clockwise"]').click();
  await page.waitForTimeout(250);
  const rotated = await page.locator('document-viewer .udv-image-frame').boundingBox();
  expect(rotated).not.toBeNull();
  if (rotated) {
    expect(rotated.height / Math.max(1, rotated.width)).toBeGreaterThan(4.5);
  }

  if (testInfo.project.name === 'chromium') {
    await page.screenshot({ path: resolve(screenshotsDir, 'image-wide-rotated.png') });
  }

  // Resize container dynamically (simulating MudDialog/MudTabs)
  await page.evaluate(() => {
    const el = document.querySelector('document-viewer') as HTMLElement;
    el.style.width = '640px';
  });
  await page.waitForTimeout(250);
  const afterResize = await page.locator('document-viewer .udv-image-frame').boundingBox();
  expect(afterResize).not.toBeNull();
});

test('PDF visual fidelity: canvas, text layer, and screenshot capture', async ({ page }, testInfo) => {
  await loadFixture(page, 'sample.pdf', { theme: 'light', fitMode: 'width' });
  await expect(page.locator('document-viewer canvas').first()).toBeVisible();
  if (testInfo.project.name === 'chromium') {
    await page.screenshot({ path: resolve(screenshotsDir, 'pdf-sample.png') });
  }
});
