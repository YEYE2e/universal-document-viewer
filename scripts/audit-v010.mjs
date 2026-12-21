import { execSync, spawn } from 'node:child_process';
import {
  createReadStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, normalize, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import JSZip from 'jszip';
import * as XLSX from '@e965/xlsx';

const postFix = process.argv.includes('--post-fix');
const root = resolve(import.meta.dirname, '..');
const fixturesDir = resolve(root, 'tests/fixtures/files');
const shotDir = resolve(root, 'docs/screenshots/audit');
mkdirSync(shotDir, { recursive: true });

const workDir = mkdtempSync(resolve(tmpdir(), 'udv-audit-'));
const releaseDir = resolve(workDir, 'release');
const standaloneUnzip = resolve(workDir, 'standalone');
const npmConsumerDir = resolve(workDir, 'npm-consumer');
const largeDir = resolve(workDir, 'large-docs');
mkdirSync(releaseDir, { recursive: true });
mkdirSync(standaloneUnzip, { recursive: true });
mkdirSync(npmConsumerDir, { recursive: true });
mkdirSync(largeDir, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.xls': 'application/vnd.ms-excel',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.csv': 'text/csv; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.log': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.wav': 'audio/wav',
};

function makeLargePdf(pages) {
  const objs = [];
  const push = (body) => {
    objs.push(body);
    return objs.length;
  };
  const catalog = push('');
  const pagesNode = push('');
  const font = push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const kids = [];
  for (let i = 1; i <= pages; i++) {
    const lines = [
      'BT',
      '/F1 18 Tf',
      '48 748 Td',
      `(Large PDF Stress Audit - Page ${i} of ${pages}) Tj`,
      '/F1 11 Tf',
    ];
    for (let l = 1; l <= 18; l++) {
      lines.push('0 -24 Td');
      lines.push(
        `(Row ${l} on page ${i}: verifying lazy canvas rendering, text layer, and cleanup.) Tj`,
      );
    }
    lines.push('ET');
    const content = lines.join('\n');
    const cId = push(`<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`);
    const pId = push(
      `<< /Type /Page /Parent ${pagesNode} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${cId} 0 R >>`,
    );
    kids.push(`${pId} 0 R`);
  }
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesNode} 0 R >>`;
  objs[pagesNode - 1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages} >>`;
  let out = '%PDF-1.4\n';
  const offsets = [0];
  for (let i = 0; i < objs.length; i++) {
    offsets.push(Buffer.byteLength(out, 'latin1'));
    out += `${i + 1} 0 obj\n${objs[i]}\nendobj\n`;
  }
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objs.length; i++) {
    out += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

function makeLargeXlsx(rowCount) {
  const wb = XLSX.utils.book_new();
  const data = [['ID', 'Department', 'Account', 'Metric', 'Amount', 'Quarter']];
  for (let i = 1; i <= rowCount; i++) {
    data.push([
      `TX-${String(i).padStart(6, '0')}`,
      ['Finance', 'Ops', 'Sales', 'Engineering'][i % 4],
      `ACC-${(i % 250) + 100}`,
      `Entry description number ${i}`,
      ((i * 19.73) % 100000).toFixed(2),
      `Q${(i % 4) + 1}-2026`,
    ]);
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(data), 'Ledger');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

function makeLargeLog(targetBytes) {
  const line =
    '2026-12-21T16:50:12.441Z [WARN] audit-service: synthetic log stress payload for preview cap verification\n';
  const count = Math.ceil(targetBytes / Buffer.byteLength(line));
  return Buffer.from(line.repeat(count));
}

async function makeMaliciousDocx() {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`,
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
  );
  zip.file(
    'word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="javascript:window.__xss='docx-link'" TargetMode="External"/>
</Relationships>`,
  );
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    <w:p><w:r><w:t>Audit DOCX security payload</w:t></w:r></w:p>
    <w:hyperlink r:id="rId9"><w:r><w:t>Unsafe link</w:t></w:r></w:hyperlink>
  </w:body>
</w:document>`,
  );
  return zip.generateAsync({ type: 'nodebuffer' });
}

async function makePathTraversalZip() {
  const zip = new JSZip();
  zip.file('word/document.xml', '<w:document/>');
  zip.file('../escaped.txt', 'bad');
  return zip.generateAsync({ type: 'nodebuffer' });
}

async function makeZipBomb() {
  const zip = new JSZip();
  zip.file('word/document.xml', '<w:document/>');
  zip.file('word/padding.xml', '0'.repeat(15 * 1024 * 1024));
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

function safeJoin(base, rel) {
  const clean = normalize(rel).replace(/^(\.\.[/\\])+/, '');
  const full = resolve(base, clean.replace(/^[/\\]+/, ''));
  return full.startsWith(base) ? full : null;
}

function createAuditServer(standaloneRoot) {
  const port = 4185;
  const server = createServer((req, res) => {
    const url = new URL(req.url || '/', `http://127.0.0.1:${port}`);
    const pathname = decodeURIComponent(url.pathname);

    if (pathname === '/portal/docs/v1/' || pathname === '/portal/docs/v1') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html lang="en"><head>
        <meta charset="utf-8" /><meta name="color-scheme" content="light dark" />
        <title>UDV Audit Harness</title>
        <style>html,body{margin:0;padding:12px;font-family:system-ui,sans-serif;height:100%;box-sizing:border-box;background:#f8fafc}</style>
        <script type="module" src="/portal/docs/v1/udv/index.js"></script>
      </head><body><div id="mount"></div></body></html>`);
      return;
    }

    if (pathname === '/api/auth/header') {
      if (req.headers['authorization'] !== 'Bearer audit-token-xyz') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end('{"error":"unauthorized"}');
        return;
      }
      const p = resolve(fixturesDir, 'sample.pdf');
      res.writeHead(200, { 'Content-Type': 'application/pdf' });
      createReadStream(p).pipe(res);
      return;
    }

    if (pathname === '/api/auth/cookie') {
      if (!(req.headers.cookie || '').includes('udv_sess=valid123')) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end('{"error":"missing cookie"}');
        return;
      }
      const p = resolve(fixturesDir, 'sample.pdf');
      res.writeHead(200, { 'Content-Type': 'application/pdf' });
      createReadStream(p).pipe(res);
      return;
    }

    if (pathname === '/api/set-cookie') {
      res.writeHead(200, {
        'Set-Cookie': 'udv_sess=valid123; HttpOnly; SameSite=Lax; Path=/',
        'Content-Type': 'text/plain',
      });
      res.end('ok');
      return;
    }

    if (pathname === '/api/html-as-png.png') {
      res.writeHead(200, { 'Content-Type': 'image/png' });
      res.end('<script>window.__xss="spoofed-png"</script><html><body>fake</body></html>');
      return;
    }

    let filePath = null;
    if (pathname.startsWith('/portal/docs/v1/udv/')) {
      filePath = safeJoin(standaloneRoot, pathname.slice('/portal/docs/v1/udv/'.length));
    } else if (pathname.startsWith('/files/')) {
      filePath = safeJoin(fixturesDir, pathname.slice('/files/'.length));
    } else if (pathname.startsWith('/large/')) {
      filePath = safeJoin(largeDir, pathname.slice('/large/'.length));
    }

    if (!filePath || !existsSync(filePath) || statSync(filePath).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
      return;
    }

    const stat = statSync(filePath);
    res.writeHead(200, {
      'Content-Type': MIME[extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Accept-Ranges': 'bytes',
    });
    createReadStream(filePath).pipe(res);
  });

  return new Promise((resolveServer) => {
    server.listen(port, '127.0.0.1', () => resolveServer({ server, baseUrl: `http://127.0.0.1:${port}` }));
  });
}

async function runAudit() {
  const results = {
    mode: postFix ? 'post-fix' : 'v0.1.0-published',
    auditedAt: new Date().toISOString(),
    releaseArtifacts: {},
    subpathRequests: {},
    lazyLoadingMatrix: {},
    largeDocs: {},
    memory100Cycles: {},
    authChecks: {},
    securityBattery: {},
    blazorStress: {},
  };

  // 1. Obtain target artifacts (either downloaded from GitHub Release v0.1.0 or local post-fix build)
  let standalonePath = resolve(root, 'dist/standalone');
  if (!postFix) {
    console.log('Downloading GitHub Release v0.1.0 artifacts...');
    execSync(`gh release download v0.1.0 --dir "${releaseDir}"`, { cwd: root, stdio: 'inherit' });
    const tgz = resolve(releaseDir, 'universal-document-viewer-0.1.0.tgz');
    const zip = resolve(releaseDir, 'universal-document-viewer-standalone-v0.1.0.zip');
    execSync(
      `powershell -NoProfile -Command "Expand-Archive -Path '${zip}' -DestinationPath '${standaloneUnzip}' -Force"`,
      { stdio: 'inherit' },
    );
    standalonePath = standaloneUnzip;

    writeFileSync(
      resolve(npmConsumerDir, 'package.json'),
      JSON.stringify({ name: 'udv-audit-consumer', type: 'module', private: true }, null, 2),
    );
    execSync(`npm install --no-fund --no-audit "${tgz}"`, { cwd: npmConsumerDir, stdio: 'inherit' });
    execSync(
      `node -e "import('universal-document-viewer').then(m => { if (!m.DocumentViewerElement || !m.detectDocumentFormat) process.exit(1); });"`,
      { cwd: npmConsumerDir, stdio: 'inherit' },
    );
    writeFileSync(
      resolve(npmConsumerDir, 'check.ts'),
      `import 'universal-document-viewer';
import type { DocumentViewerElement } from 'universal-document-viewer';
import { GotenbergConversionProvider } from 'universal-document-viewer/providers/gotenberg';
const el = document.createElement('document-viewer') as DocumentViewerElement;
el.conversionProvider = new GotenbergConversionProvider({ endpointUrl: '/api/convert' });
export { el };
`,
    );
    writeFileSync(
      resolve(npmConsumerDir, 'tsconfig.json'),
      JSON.stringify(
        {
          compilerOptions: {
            target: 'ES2022',
            module: 'ESNext',
            moduleResolution: 'bundler',
            strict: true,
            noEmit: true,
            skipLibCheck: true,
          },
          include: ['check.ts'],
        },
        null,
        2,
      ),
    );
    execSync(`npx --prefix "${root}" tsc -p "${resolve(npmConsumerDir, 'tsconfig.json')}"`, {
      cwd: npmConsumerDir,
      stdio: 'inherit',
    });

    results.releaseArtifacts = {
      tgzBytes: statSync(tgz).size,
      zipBytes: statSync(zip).size,
      npmInstallAndImport: 'PASS',
      typeDeclarationsCheck: 'PASS',
    };
  } else {
    results.releaseArtifacts = { mode: 'local-dist-post-fix' };
  }

  // Generate large & adversarial audit documents
  console.log('Generating large and adversarial audit documents...');
  writeFileSync(resolve(largeDir, 'large-50p.pdf'), makeLargePdf(50));
  writeFileSync(resolve(largeDir, 'large-25k.xlsx'), makeLargeXlsx(25000));
  writeFileSync(resolve(largeDir, 'large-2mb.log'), makeLargeLog(2 * 1024 * 1024));
  writeFileSync(resolve(largeDir, 'malicious.docx'), await makeMaliciousDocx());
  writeFileSync(resolve(largeDir, 'traversal.docx'), await makePathTraversalZip());
  writeFileSync(resolve(largeDir, 'zipbomb.docx'), await makeZipBomb());
  writeFileSync(resolve(largeDir, 'spoofed-pdf.png'), readFileSync(resolve(fixturesDir, 'sample.pdf')));

  const { server, baseUrl } = await createAuditServer(standalonePath);
  const browser = await chromium.launch();

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 820 } });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Performance.enable');
    await cdp.send('HeapProfiler.enable');

    const failedSubpath = [];
    page.on('response', (res) => {
      if (res.status() >= 400 && res.url().includes('/portal/docs/v1/udv/')) {
        failedSubpath.push(`${res.status()} ${res.url()}`);
      }
    });

    // 2. Subpath verification + visual fidelity captures
    const subpathUrl = `${baseUrl}/portal/docs/v1/`;
    await page.goto(subpathUrl);
    for (const [label, file, theme, capture] of [
      ['pdf', '/files/sample.pdf', 'light', 'audit-pdf.png'],
      ['docx', '/files/sample.docx', 'light', 'audit-docx-light.png'],
      ['docx_dark', '/files/sample.docx', 'dark', 'audit-docx-dark.png'],
      ['xlsx', '/files/sample.xlsx', 'light', 'audit-xlsx-light.png'],
      ['xlsx_dark', '/files/sample.xlsx', 'dark', 'audit-xlsx-dark.png'],
      ['svg', '/files/clean.svg', 'light', null],
      ['md', '/files/sample.md', 'light', null],
    ]) {
      await page.evaluate(
        async ({ f, t }) => {
          const mount = document.getElementById('mount');
          mount.replaceChildren();
          const el = document.createElement('document-viewer');
          el.style.width = '100%';
          el.style.height = '760px';
          el.setAttribute('theme', t);
          el.setAttribute('fit-mode', 'width');
          el.setAttribute('readonly', '');
          mount.append(el);
          await el.load(f, { filename: f.split('/').pop() });
        },
        { f: file, t: theme },
      );
      await page.waitForTimeout(350);
      if (capture) {
        await page.screenshot({ path: resolve(shotDir, capture) });
      }
      if (label === 'xlsx') {
        const sheets = await page.locator('document-viewer .udv-sheet-tab').count();
        const mergedColSpan = await page
          .locator('document-viewer tbody td[colspan="3"]')
          .count();
        results.subpathRequests.xlsxDetails = { sheets, mergedColSpan };
      }
    }
    results.subpathRequests.failedAssetRequests = failedSubpath;
    console.log('Subpath failed asset requests:', failedSubpath.length);

    // 3. Real per-format lazy loading matrix (fresh page per format)
    console.log('Measuring per-format lazy loading matrix...');
    for (const file of [
      '/files/sample.png',
      '/files/sample.txt',
      '/files/sample.wav',
      '/files/clean.svg',
      '/files/sample.md',
      '/files/sample.docx',
      '/files/sample.xlsx',
      '/files/sample.pdf',
    ]) {
      const p2 = await context.newPage();
      const fetched = [];
      p2.on('response', async (res) => {
        const u = res.url();
        if (u.includes('/portal/docs/v1/udv/')) {
          const body = await res.body().catch(() => Buffer.alloc(0));
          fetched.push({
            asset: u.split('/portal/docs/v1/udv/')[1],
            bytes: body.byteLength,
          });
        }
      });
      await p2.goto(subpathUrl);
      await p2.evaluate(async (f) => {
        const el = document.createElement('document-viewer');
        el.style.width = '100%';
        el.style.height = '600px';
        document.getElementById('mount').append(el);
        await el.load(f, { filename: f.split('/').pop() });
      }, file);
      await p2.waitForTimeout(200);
      await p2.close();
      const key = file.split('/').pop();
      results.lazyLoadingMatrix[key] = {
        assets: fetched.map((x) => x.asset),
        totalRawBytes: fetched.reduce((a, b) => a + b.bytes, 0),
      };
    }

    // 4. Large document memory & latency
    console.log('Measuring large document memory & latency...');
    const getMetrics = async () => {
      await cdp.send('HeapProfiler.collectGarbage');
      const m = await cdp.send('Performance.getMetrics');
      const pick = (name) => m.metrics.find((x) => x.name === name)?.value ?? 0;
      return {
        heapMb: Number((pick('JSHeapUsedSize') / (1024 * 1024)).toFixed(2)),
        nodes: pick('Nodes'),
        listeners: pick('JSEventListeners'),
      };
    };

    for (const [label, file] of [
      ['pdf_50_pages', '/large/large-50p.pdf'],
      ['xlsx_25000_rows', '/large/large-25k.xlsx'],
      ['log_2mb', '/large/large-2mb.log'],
    ]) {
      await page.goto(subpathUrl);
      const before = await getMetrics();
      const info = await page.evaluate(async (f) => {
        const t0 = performance.now();
        const el = document.createElement('document-viewer');
        el.style.width = '100%';
        el.style.height = '700px';
        el.setAttribute('fit-mode', 'width');
        document.getElementById('mount').replaceChildren(el);
        let detail = null;
        el.addEventListener('document-loaded', (e) => { detail = e.detail; }, { once: true });
        await el.load(f, { filename: f.split('/').pop() });
        const domRows = el.shadowRoot?.querySelectorAll('.udv-sheet-row-header-cell').length ?? 0;
        const domLogLines = el.shadowRoot?.querySelectorAll('.udv-log-line').length ?? 0;
        return {
          elapsedMs: Number((performance.now() - t0).toFixed(1)),
          byteLength: detail?.byteLength ?? 0,
          pageCount: detail?.pageCount ?? 0,
          domRows,
          domLogLines,
        };
      }, file);
      const active = await getMetrics();
      await page.evaluate(async () => {
        const el = document.querySelector('document-viewer');
        await el?.destroy();
        document.getElementById('mount').replaceChildren();
      });
      const afterDestroy = await getMetrics();
      results.largeDocs[label] = { ...info, before, active, afterDestroy };
    }

    // 5. 100-cycle memory leak stress test
    console.log('Running 100-cycle memory leak stress test...');
    await page.goto(subpathUrl);
    const cycleFiles = [
      '/files/sample.pdf',
      '/files/sample.docx',
      '/files/sample.xlsx',
      '/files/sample.png',
      '/files/clean.svg',
      '/files/sample.md',
      '/files/sample.wav',
    ];
    // Warm up lazy chunks once before cycle 0 baseline
    for (const f of cycleFiles) {
      await page.evaluate(async (src) => {
        const el = document.createElement('document-viewer');
        el.style.width = '100%';
        el.style.height = '500px';
        document.getElementById('mount').replaceChildren(el);
        await el.load(src, { filename: src.split('/').pop() });
        await el.destroy();
        document.getElementById('mount').replaceChildren();
      }, f);
    }

    const snapshots = [{ cycle: 0, ...(await getMetrics()) }];
    for (let i = 1; i <= 100; i++) {
      const f = cycleFiles[i % cycleFiles.length];
      await page.evaluate(async (src) => {
        const el = document.createElement('document-viewer');
        el.style.width = '100%';
        el.style.height = '500px';
        document.getElementById('mount').replaceChildren(el);
        await el.load(src, { filename: src.split('/').pop() });
        await el.destroy();
        document.getElementById('mount').replaceChildren();
      }, f);
      if (i === 25 || i === 50 || i === 75 || i === 100) {
        snapshots.push({ cycle: i, ...(await getMetrics()) });
      }
    }
    const baseSnap = snapshots[0];
    const endSnap = snapshots[snapshots.length - 1];
    results.memory100Cycles = {
      snapshots,
      heapDeltaMb: Number((endSnap.heapMb - baseSnap.heapMb).toFixed(2)),
      nodeDelta: endSnap.nodes - baseSnap.nodes,
      listenerDelta: endSnap.listeners - baseSnap.listeners,
    };
    console.log('100-cycle memory delta:', results.memory100Cycles.heapDeltaMb, 'MB');

    // 6. Auth & private documents
    console.log('Testing authenticated/private document flows...');
    await page.goto(subpathUrl);
    await page.evaluate(async () => { await fetch('/api/set-cookie'); });
    results.authChecks = await page.evaluate(async () => {
      const runCase = async (label, fn) => {
        const el = document.createElement('document-viewer');
        el.style.width = '100%';
        el.style.height = '400px';
        let loaded = null;
        let err = null;
        el.addEventListener('document-loaded', (e) => { loaded = e.detail; });
        el.addEventListener('document-error', (e) => { err = e.detail; });
        document.getElementById('mount').replaceChildren(el);
        await fn(el);
        const outer = el.outerHTML;
        const shadow = el.shadowRoot?.innerHTML ?? '';
        const leakedToken = outer.includes('audit-token-xyz') || shadow.includes('audit-token-xyz');
        await el.destroy();
        return { label, ok: Boolean(loaded), format: loaded?.format, errorCode: err?.code, statusCode: err?.statusCode, leakedToken };
      };
      return [
        await runCase('unauth_401', (el) => el.load('/api/auth/header', { filename: 'secret.pdf' })),
        await runCase('bearer_header_callback', (el) => {
          el.requestConfig = { headers: async () => ({ Authorization: 'Bearer audit-token-xyz' }) };
          return el.load('/api/auth/header', { filename: 'secret.pdf' });
        }),
        await runCase('cookie_credentials', (el) => {
          el.requestConfig = { credentials: 'include' };
          return el.load('/api/auth/cookie', { filename: 'cookie.pdf' });
        }),
        await runCase('custom_fetch', (el) => {
          el.requestConfig = {
            fetch: (input, init) =>
              fetch(input, { ...init, headers: { Authorization: 'Bearer audit-token-xyz' } }),
          };
          return el.load('/api/auth/header', { filename: 'custom.pdf' });
        }),
        await runCase('content_provider', (el) =>
          el.load({
            filename: 'provider.pdf',
            mimeType: 'application/pdf',
            load: async (signal) => {
              const r = await fetch('/api/auth/header', {
                headers: { Authorization: 'Bearer audit-token-xyz' },
                signal,
              });
              return await r.arrayBuffer();
            },
          }),
        ),
      ];
    });

    // 7. Security battery against malicious documents
    console.log('Running malicious document security battery...');
    await page.goto(subpathUrl);
    results.securityBattery = await page.evaluate(async () => {
      window.__xss = undefined;
      const runSec = async (label, fn) => {
        const el = document.createElement('document-viewer');
        el.style.width = '100%';
        el.style.height = '400px';
        let loaded = null;
        let err = null;
        el.addEventListener('document-loaded', (e) => { loaded = e.detail; });
        el.addEventListener('document-error', (e) => { err = e.detail; });
        document.getElementById('mount').replaceChildren(el);
        await fn(el);
        await new Promise((r) => setTimeout(r, 80));
        const xssTriggered = Boolean(window.__xss);
        const badScripts = el.shadowRoot?.querySelectorAll('script, iframe, object, embed').length ?? 0;
        const jsLinks = el.shadowRoot?.querySelectorAll('a[href^="javascript:"]').length ?? 0;
        await el.destroy();
        return { label, loadedFormat: loaded?.format, errorCode: err?.code, xssTriggered, badScripts, jsLinks };
      };

      return [
        await runSec('xss_svg', (el) => el.load('/files/xss.svg', { filename: 'xss.svg' })),
        await runSec('xss_markdown', (el) => el.load('/files/xss.md', { filename: 'xss.md' })),
        await runSec('malicious_docx_js_link', (el) => el.load('/large/malicious.docx', { filename: 'malicious.docx' })),
        await runSec('traversal_zip_docx', (el) => el.load('/large/traversal.docx', { filename: 'traversal.docx' })),
        await runSec('zip_bomb_docx', (el) => {
          el.securityPolicy = { maxZipCompressionRatio: 50 };
          return el.load('/large/zipbomb.docx', { filename: 'zipbomb.docx' });
        }),
        await runSec('spoofed_pdf_as_png', (el) => el.load('/large/spoofed-pdf.png', { filename: 'spoofed-pdf.png' })),
        await runSec('javascript_url', (el) => el.load('javascript:window.__xss=1')),
        await runSec('oversized_cap', (el) => {
          el.securityPolicy = { maxFileSizeBytes: 1024 };
          return el.load('/files/sample.pdf', { filename: 'sample.pdf' });
        }),
        await runSec('stale_filename_attr_with_file', async (el) => {
          el.setAttribute('filename', 'old-report.pdf');
          const file = new File(['hello world'], 'dropped-note.txt', { type: 'text/plain' });
          await el.load(file);
          return;
        }),
      ];
    });

    // Check File filename precedence specifically
    await page.goto(subpathUrl);
    const filenameCheck = await page.evaluate(async () => {
      const el = document.createElement('document-viewer');
      el.setAttribute('filename', 'old-report.pdf');
      document.getElementById('mount').replaceChildren(el);
      let loadedName = '';
      el.addEventListener('document-loaded', (e) => { loadedName = e.detail.filename; });
      const file = new File(['hello world'], 'dropped-note.txt', { type: 'text/plain' });
      await el.load(file);
      return { expected: 'dropped-note.txt', actual: loadedName };
    });
    results.securityBattery.push({ label: 'filename_precedence_check', ...filenameCheck });

    // 8. Blazor & MudBlazor stress check (MudDialog x5, MudTabs x6)
    console.log('Running Blazor & MudBlazor stress check...');
    const blazorUrl = 'http://127.0.0.1:5192';
    const blazorProc = spawn(
      'dotnet',
      ['run', '--no-build', '--project', resolve(root, 'examples/blazor-mudblazor/UniversalDocumentViewer.MudDemo.csproj'), '--urls', blazorUrl],
      { env: { ...process.env, ASPNETCORE_ENVIRONMENT: 'Development' }, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    try {
      const start = Date.now();
      let ready = false;
      while (Date.now() - start < 25_000) {
        try {
          const r = await fetch(blazorUrl);
          if (r.ok) { ready = true; break; }
        } catch { /* retry */ }
        await new Promise((r) => setTimeout(r, 400));
      }
      if (!ready) throw new Error('Blazor server failed to start');

      const bp = await context.newPage();
      const bErrors = [];
      bp.on('console', (m) => { if (m.type() === 'error') bErrors.push(m.text()); });
      bp.on('pageerror', (e) => bErrors.push(String(e)));

      await bp.goto(blazorUrl, { waitUntil: 'networkidle' });
      await bp.waitForSelector('#main-mud-viewer canvas', { timeout: 15_000 });

      for (const tab of ['Word (DOCX)', 'Excel (XLSX)', 'SVG (Sanitized)', 'Markdown', 'Audio (WAV)', 'PDF']) {
        await bp.getByRole('tab', { name: tab }).click();
        await bp.waitForTimeout(250);
      }

      for (let i = 0; i < 5; i++) {
        await bp.getByRole('button', { name: 'Open MudDialog' }).click();
        await bp.waitForSelector('.mud-dialog document-viewer canvas', { timeout: 15_000 });
        await bp.locator('.mud-dialog').getByRole('button', { name: 'Close' }).last().click();
        await bp.waitForTimeout(150);
      }

      results.blazorStress = {
        tabsCycled: 6,
        dialogCycles: 5,
        consoleErrors: bErrors,
      };
      await bp.close();
    } finally {
      blazorProc.kill();
    }

    const outFile = resolve(root, postFix ? 'benchmarks/audit-results-v011.json' : 'benchmarks/audit-results-v010.json');
    writeFileSync(outFile, JSON.stringify(results, null, 2));
    console.log(`\nAudit written to ${outFile}`);
    console.log(JSON.stringify(results, null, 2));
  } finally {
    await browser.close();
    server.close();
    rmSync(workDir, { recursive: true, force: true });
  }
}

runAudit().catch((err) => {
  console.error(err);
  rmSync(workDir, { recursive: true, force: true });
  process.exit(1);
});
