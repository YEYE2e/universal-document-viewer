import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from '@playwright/test';

const root = resolve(import.meta.dirname, '..');
const server = spawn(process.execPath, [resolve(root, 'scripts/serve-e2e.mjs')], {
  env: { ...process.env, E2E_PORT: '4179' },
  stdio: ['ignore', 'pipe', 'pipe'],
});

await new Promise((res, rej) => {
  const timer = setTimeout(() => rej(new Error('Server start timeout')), 10_000);
  server.stdout.on('data', (chunk) => {
    if (String(chunk).includes('4179')) {
      clearTimeout(timer);
      res();
    }
  });
});

let browser;
try {
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');

  const base = 'http://127.0.0.1:4179';
  const timings = {};

  async function measure(label, file) {
    await page.goto(`${base}/e2e`);
    const result = await page.evaluate(async (f) => {
      return await new Promise((resolveDone, rejectDone) => {
        const el = document.createElement('document-viewer');
        el.style.width = '100%';
        el.style.height = '720px';
        el.setAttribute('fit-mode', 'width');
        el.addEventListener('document-loaded', (e) => {
          resolveDone(e.detail);
        });
        el.addEventListener('document-error', (e) => {
          rejectDone(new Error(JSON.stringify(e.detail)));
        });
        document.getElementById('mount').replaceChildren(el);
        el.setAttribute('filename', f.split('/').pop());
        el.setAttribute('src', f);
      });
    }, file);
    timings[label] = {
      file,
      durationMs: result.durationMs,
      byteLength: result.byteLength,
      pageCount: result.pageCount,
    };
  }

  await measure('pdf', '/files/sample.pdf');
  await measure('docx', '/files/sample.docx');
  await measure('xlsx_5000_rows', '/files/large.xlsx');
  await measure('png', '/files/sample.png');
  await measure('markdown', '/files/sample.md');

  // Capture real screenshots for documentation
  const shotDir = resolve(root, 'docs/screenshots');
  mkdirSync(shotDir, { recursive: true });

  await page.goto(`${base}/e2e`);
  await page.evaluate(async () => {
    const el = document.createElement('document-viewer');
    el.style.width = '100%';
    el.style.height = '720px';
    el.setAttribute('theme', 'light');
    el.setAttribute('fit-mode', 'width');
    el.setAttribute('readonly', '');
    document.getElementById('mount').replaceChildren(el);
    await new Promise((r) => {
      el.addEventListener('document-loaded', r, { once: true });
      el.setAttribute('filename', 'sample.pdf');
      el.setAttribute('src', '/files/sample.pdf');
    });
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: resolve(shotDir, 'pdf-light.png') });

  await page.evaluate(async () => {
    const el = document.querySelector('document-viewer');
    el.setAttribute('theme', 'dark');
    await new Promise((r) => {
      el.addEventListener('document-loaded', r, { once: true });
      el.setAttribute('filename', 'sample.xlsx');
      el.setAttribute('src', '/files/sample.xlsx');
    });
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: resolve(shotDir, 'spreadsheet-dark.png') });

  // Memory stability: 15 open/close cycles
  await page.goto(`${base}/e2e`);
  const beforeMetrics = await cdp.send('Performance.getMetrics');
  const heapOf = (m) => m.metrics.find((x) => x.name === 'JSHeapUsedSize')?.value ?? 0;
  const heapBefore = heapOf(beforeMetrics);

  for (let i = 0; i < 15; i++) {
    await page.evaluate(async (idx) => {
      const mount = document.getElementById('mount');
      const el = document.createElement('document-viewer');
      el.style.width = '100%';
      el.style.height = '500px';
      mount.replaceChildren(el);
      const src = idx % 3 === 0 ? '/files/sample.pdf' : idx % 3 === 1 ? '/files/sample.png' : '/files/sample.md';
      await new Promise((r) => {
        el.addEventListener('document-loaded', r, { once: true });
        el.setAttribute('src', src);
      });
      await el.destroy();
      mount.replaceChildren();
    }, i);
  }
  await page.waitForTimeout(300);
  const afterMetrics = await cdp.send('Performance.getMetrics');
  const heapAfter = heapOf(afterMetrics);

  const report = {
    measuredAt: new Date().toISOString(),
    timings,
    memoryCycles: {
      cycles: 15,
      heapBeforeMb: Number((heapBefore / (1024 * 1024)).toFixed(2)),
      heapAfterMb: Number((heapAfter / (1024 * 1024)).toFixed(2)),
      deltaMb: Number(((heapAfter - heapBefore) / (1024 * 1024)).toFixed(2)),
    },
  };

  writeFileSync(resolve(root, 'benchmarks/runtime-results.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  if (browser) await browser.close();
  server.kill();
}
