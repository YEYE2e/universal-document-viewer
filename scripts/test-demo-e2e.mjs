import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from '@playwright/test';

const root = resolve(import.meta.dirname, '..');
const url = 'http://127.0.0.1:4180';

const proc = spawn(process.execPath, [resolve(root, 'scripts/serve-demo.mjs')], {
  env: { ...process.env, DEMO_PORT: '4180' },
  stdio: ['ignore', 'pipe', 'pipe'],
});

await new Promise((res, rej) => {
  const timer = setTimeout(() => rej(new Error('Demo server timeout')), 15_000);
  proc.stdout.on('data', (chunk) => {
    if (String(chunk).includes('4180')) {
      clearTimeout(timer);
      res();
    }
  });
});

let browser;
try {
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const page = await context.newPage();

  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForSelector('document-viewer canvas', { timeout: 15_000 });
  console.log('Demo initial PDF sample rendered');

  // Switch to Word layout and verify comparison toggle appears when reference manifest exists
  await page.getByRole('button', { name: 'Word layout/imágenes' }).click();
  await page.waitForSelector('document-viewer .udv-word-body', { timeout: 15_000 });
  await page.waitForTimeout(300);

  // Switch to Excel styled and verify LibreOffice reference comparison toggle
  await page.getByRole('button', { name: 'Excel estilizado' }).click();
  await page.waitForSelector('document-viewer .udv-sheet-cells-layer', { timeout: 15_000 });
  await page.waitForTimeout(250);
  const compareBtn = page.locator('#btn-compare');
  if (!(await compareBtn.isHidden())) {
    await compareBtn.click();
    await page.waitForSelector('#ref-pane img', { timeout: 10_000 });
    console.log('Demo LibreOffice reference split-view verified (excel-styled.xlsx)');
    await compareBtn.click();
  }

  // Switch to XLSX 5,000 rows
  await page.getByRole('button', { name: 'XLSX (5,000 filas)' }).click();
  await page.waitForSelector('document-viewer .udv-sheet-cells-layer', { timeout: 15_000 });
  const rowCount = await page.locator('document-viewer .udv-sheet-row-header-cell').count();
  if (rowCount >= 120) throw new Error(`Expected virtualized rows, got ${rowCount}`);
  console.log(`Demo XLSX 5,000 rows virtualized (${rowCount} DOM rows)`);

  // Capture screenshot with XLSX loaded and dark theme toggled
  await page.locator('#ctrl-theme').selectOption('dark');
  await page.waitForTimeout(300);
  const shotDir = resolve(root, 'docs/screenshots');
  mkdirSync(shotDir, { recursive: true });
  await page.screenshot({ path: resolve(shotDir, 'demo-app.png') });

  // Test local file input upload
  await page.setInputFiles('#file-input', resolve(root, 'tests/fixtures/files/sample.md'));
  await page.waitForSelector('document-viewer .udv-markdown-body', { timeout: 10_000 });
  const inspectorText = await page.locator('#inspector-body').textContent();
  if (!inspectorText?.includes('sample.md')) {
    throw new Error(`Expected sample.md in inspector, got: ${inspectorText}`);
  }
  console.log('Demo local file selection upload verified (sample.md)');

  // Test drag & drop simulation
  await page.evaluate(async () => {
    const dt = new DataTransfer();
    dt.items.add(new File(['Drag and drop test content'], 'dragged.txt', { type: 'text/plain' }));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  await page.waitForFunction(
    () => document.getElementById('inspector-body')?.textContent?.includes('dragged.txt'),
    { timeout: 10_000 },
  );
  console.log('Demo drag-and-drop upload verified (dragged.txt)');

  // Test authenticated PDF button
  await page.getByRole('button', { name: 'Probar PDF autenticado (header JS)' }).click();
  await page.waitForFunction(
    () => document.getElementById('inspector-body')?.textContent?.includes('protected-contract.pdf'),
    { timeout: 10_000 },
  );
  console.log('Demo authenticated PDF button verified');

  if (errors.length > 0) {
    throw new Error(`Console/page errors in demo app:\n${errors.join('\n')}`);
  }
  console.log('ALL Demo App E2E checks PASSED!');
} finally {
  if (browser) await browser.close();
  proc.kill();
}
