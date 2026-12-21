import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, normalize, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const standaloneDir = resolve(root, 'dist/standalone');
const fixturesDir = resolve(root, 'tests/fixtures/files');
const port = Number(process.env.E2E_PORT || 4173);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.webp': 'image/webp',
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
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

const HARNESS_HTML = (modulePath) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
  <title>UDV E2E Harness</title>
  <style>
    html, body { margin: 0; padding: 12px; font-family: system-ui, sans-serif; height: 100%; box-sizing: border-box; }
  </style>
  <script type="module" src="${modulePath}"></script>
</head>
<body>
  <div id="mount"></div>
</body>
</html>`;

function safeJoin(base, rel) {
  const cleaned = normalize(rel).replace(/^(\.\.[/\\])+/, '');
  const full = resolve(base, cleaned.replace(/^[/\\]+/, ''));
  if (!full.startsWith(base)) return null;
  return full;
}

const server = createServer((req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${port}`);
  const pathname = decodeURIComponent(url.pathname);

  if (pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('ok');
    return;
  }

  if (pathname === '/e2e') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(HARNESS_HTML('/udv/index.js'));
    return;
  }

  if (pathname === '/nested/subpath/app' || pathname === '/nested/subpath/app/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(HARNESS_HTML('/nested/subpath/app/udv/index.js'));
    return;
  }

  // Protected endpoint requiring X-Demo-Auth header
  if (pathname === '/api/protected.pdf') {
    if (req.headers['x-demo-auth'] !== 'secret-session') {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Unauthorized' }));
      return;
    }
    const file = resolve(fixturesDir, 'sample.pdf');
    res.writeHead(200, { 'Content-Type': 'application/pdf' });
    createReadStream(file).pipe(res);
    return;
  }

  if (pathname === '/api/server-error.pdf') {
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('Internal server error');
    return;
  }

  // Serve standalone bundle under both /udv/ and /nested/subpath/app/udv/
  let filePath = null;
  if (pathname.startsWith('/udv/')) {
    filePath = safeJoin(standaloneDir, pathname.slice('/udv/'.length));
  } else if (pathname.startsWith('/nested/subpath/app/udv/')) {
    filePath = safeJoin(standaloneDir, pathname.slice('/nested/subpath/app/udv/'.length));
  } else if (pathname.startsWith('/files/')) {
    filePath = safeJoin(fixturesDir, pathname.slice('/files/'.length));
  }

  if (!filePath || !existsSync(filePath) || statSync(filePath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
    return;
  }

  const stat = statSync(filePath);
  const contentType = MIME[extname(filePath).toLowerCase()] || 'application/octet-stream';

  // Support HTTP Range requests for PDFs
  const range = req.headers.range;
  if (range) {
    const match = /bytes=(\d+)-(\d*)/.exec(range);
    if (match) {
      const start = Number.parseInt(match[1], 10);
      const end = match[2] ? Math.min(Number.parseInt(match[2], 10), stat.size - 1) : stat.size - 1;
      res.writeHead(206, {
        'Content-Type': contentType,
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1,
      });
      createReadStream(filePath, { start, end }).pipe(res);
      return;
    }
  }

  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': stat.size,
    'Accept-Ranges': 'bytes',
  });
  createReadStream(filePath).pipe(res);
});

server.listen(port, '127.0.0.1', () => {
  console.log(`UDV E2E server listening at http://127.0.0.1:${port}`);
});
