import { execSync } from 'node:child_process';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, normalize, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const demoDir = resolve(root, 'examples/demo');
const standaloneDir = resolve(root, 'dist/standalone');
const fixturesDir = resolve(root, 'tests/fixtures/files');
const referencesDir = resolve(root, 'examples/demo/references');
const port = Number(process.env.DEMO_PORT || 4180);

if (!existsSync(resolve(standaloneDir, 'index.js'))) {
  console.log('dist/standalone not found — running "npm run build"...');
  execSync('npm run build', { cwd: root, stdio: 'inherit' });
}
if (!existsSync(resolve(fixturesDir, 'sample.pdf'))) {
  console.log('Sample fixtures not found — running "npm run fixtures:generate"...');
  execSync('npm run fixtures:generate', { cwd: root, stdio: 'inherit' });
}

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
  '.odp': 'application/vnd.oasis.opendocument.presentation',
  '.csv': 'text/csv; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.log': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

function safeJoin(base, rel) {
  const clean = normalize(rel).replace(/^(\.\.[/\\])+/, '');
  const full = resolve(base, clean.replace(/^[/\\]+/, ''));
  return full.startsWith(base) ? full : null;
}

const server = createServer((req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${port}`);
  const pathname = decodeURIComponent(url.pathname);

  if (pathname === '/api/protected.pdf') {
    if (req.headers['authorization'] !== 'Bearer demo-session-token') {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Authorization header required' }));
      return;
    }
    const file = resolve(fixturesDir, 'sample.pdf');
    res.writeHead(200, { 'Content-Type': 'application/pdf' });
    createReadStream(file).pipe(res);
    return;
  }

  let filePath;
  if (pathname === '/' || pathname === '/index.html') {
    filePath = resolve(demoDir, 'index.html');
  } else if (pathname.startsWith('/udv/')) {
    filePath = safeJoin(standaloneDir, pathname.slice('/udv/'.length));
  } else if (pathname.startsWith('/files/')) {
    filePath = safeJoin(fixturesDir, pathname.slice('/files/'.length));
  } else if (pathname.startsWith('/references/')) {
    filePath = safeJoin(referencesDir, pathname.slice('/references/'.length));
  } else {
    filePath = safeJoin(demoDir, pathname);
  }

  if (!filePath || !existsSync(filePath) || statSync(filePath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
    return;
  }

  const stat = statSync(filePath);
  const contentType = MIME[extname(filePath).toLowerCase()] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': stat.size,
    'Accept-Ranges': 'bytes',
  });
  createReadStream(filePath).pipe(res);
});

server.listen(port, '127.0.0.1', () => {
  console.log(`\n  Universal Document Viewer — Interactive Demo`);
  console.log(`  URL: http://127.0.0.1:${port}`);
  console.log(`  Press Ctrl+C to stop.\n`);
});
