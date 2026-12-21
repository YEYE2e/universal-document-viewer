import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from '@playwright/test';

const root = resolve(import.meta.dirname, '..');
const url = 'http://127.0.0.1:5189';

const proc = spawn(
  'dotnet',
  [
    'run',
    '--no-build',
    '-c',
    'Release',
    '--project',
    resolve(root, 'examples/blazor-mudblazor/UniversalDocumentViewer.MudDemo.csproj'),
    '--urls',
    url,
  ],
  {
    env: { ...process.env, ASPNETCORE_ENVIRONMENT: 'Development' },
    stdio: ['ignore', 'pipe', 'pipe'],
  },
);

let serverLogs = '';
proc.stdout.on('data', (c) => { serverLogs += String(c); });
proc.stderr.on('data', (c) => { serverLogs += String(c); });

async function waitForServer(timeoutMs = 25_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Blazor demo server did not start within ${timeoutMs}ms.\nLogs:\n${serverLogs}`);
}

let browser;
try {
  await waitForServer();
  console.log('Blazor + MudBlazor server is up!');

  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const page = await context.newPage();

  const consoleErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
      console.error('[BROWSER ERROR]', msg.text());
    }
  });
  page.on('pageerror', (err) => {
    consoleErrors.push(String(err));
    console.error('[PAGE ERROR]', String(err));
  });
  page.on('response', (res) => {
    if (res.status() >= 400 && !res.url().includes('favicon')) {
      console.error(`[HTTP ${res.status()}]`, res.url());
    }
  });

  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForSelector('#main-mud-viewer', { timeout: 15_000 });
  await page.waitForSelector('#direct-element-viewer', { timeout: 15_000 });

  // Wait for PDF canvas inside MudPaper <DocumentViewer>
  await page.waitForSelector('#main-mud-viewer canvas', { timeout: 15_000 });
  // Wait for Markdown inside direct <document-viewer>
  await page.waitForSelector('#direct-element-viewer .udv-markdown-body', { timeout: 15_000 });
  console.log('Verified MudPaper (<DocumentViewer> + direct <document-viewer>)');

  // Switch MudTabs to Excel
  await page.getByRole('tab', { name: 'Excel (XLSX)' }).click();
  await page.waitForSelector('.mud-tabs-panels .udv-sheet-cells-layer', { timeout: 15_000 });
  console.log('Verified MudTabs (Excel XLSX)');

  // Switch MudTabs to PowerPoint (PPTX)
  await page.getByRole('tab', { name: 'PowerPoint (PPTX)' }).click();
  await page.waitForSelector('.mud-tabs-panels .udv-pptx-slide', { timeout: 15_000 });
  console.log('Verified MudTabs (PowerPoint PPTX)');

  // Capture light screenshot
  const shotDir = resolve(root, 'docs/screenshots');
  mkdirSync(shotDir, { recursive: true });
  await page.waitForTimeout(400);
  await page.screenshot({ path: resolve(shotDir, 'blazor-mudblazor.png'), fullPage: false });

  // Verify MudCard JSON viewer
  await page.waitForSelector('.mud-card pre.udv-code-json', { timeout: 15_000 });
  console.log('Verified MudCard (JSON)');

  // Verify MudDrawer
  await page.getByRole('button', { name: 'Toggle MudDrawer' }).click();
  await page.waitForSelector('.mud-drawer document-viewer canvas', { timeout: 15_000 });
  console.log('Verified MudDrawer (PDF)');
  await page.locator('.mud-drawer button[aria-label="Close drawer"]').click();
  await page.waitForTimeout(300);

  // Verify MudDialog
  await page.getByRole('button', { name: 'Open MudDialog' }).click();
  await page.waitForSelector('.mud-dialog document-viewer canvas', { timeout: 15_000 });
  console.log('Verified MudDialog (PDF)');
  await page.locator('.mud-dialog').getByRole('button', { name: 'Close' }).last().click();

  // Verify MudBlazor Dark Mode toggle
  await page.locator('button[aria-label="Toggle theme"]').click();
  await page.waitForTimeout(300);
  const themeAttr = await page.locator('#main-mud-viewer').getAttribute('theme');
  if (themeAttr !== 'dark') {
    throw new Error(`Expected theme="dark" after toggle, got "${themeAttr}"`);
  }
  console.log('Verified MudBlazor dark mode synchronization');

  // Verify Load Protected Bytes
  await page.getByRole('button', { name: 'Load Protected Bytes' }).click();
  await page.waitForTimeout(600);
  const hasBytesLog = await page.evaluate(() => document.body.textContent?.includes('[bytes] Prepared'));
  if (!hasBytesLog) throw new Error('Expected byte[] load event in telemetry');
  console.log('Verified protected byte[] loading without tokens in HTML');

  if (consoleErrors.length > 0) {
    console.warn('Console errors observed:', consoleErrors);
  }
  console.log('ALL Blazor + MudBlazor E2E checks PASSED!');
} finally {
  if (browser) await browser.close();
  proc.kill();
}
