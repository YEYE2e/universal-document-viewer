import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const candidates = [
  resolve(root, 'node_modules/pdfjs-dist/build/pdf.worker.min.mjs'),
  resolve(root, 'node_modules/pdfjs-dist/build/pdf.worker.mjs'),
];

const pdfWorkerSrc = candidates.find((p) => existsSync(p));
if (!pdfWorkerSrc) {
  throw new Error(
    `Could not locate pdf.worker in node_modules/pdfjs-dist/build/. Checked: ${candidates.join(', ')}`,
  );
}

const destinations = [
  resolve(root, 'dist/workers/pdf.worker.min.mjs'),
  resolve(root, 'dist/standalone/workers/pdf.worker.min.mjs'),
];

for (const dest of destinations) {
  mkdirSync(resolve(dest, '..'), { recursive: true });
  copyFileSync(pdfWorkerSrc, dest);
}

console.log(`Copied PDF.js worker from ${pdfWorkerSrc} to dist/workers and dist/standalone/workers.`);
