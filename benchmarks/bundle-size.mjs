import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';

const root = resolve(import.meta.dirname, '..');

function walk(dir, prefix = '') {
  const results = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const rel = prefix ? `${prefix}/${entry}` : entry;
    const st = statSync(full);
    if (st.isDirectory()) {
      results.push(...walk(full, rel));
    } else if (entry.endsWith('.js') || entry.endsWith('.mjs')) {
      const buf = readFileSync(full);
      results.push({
        file: rel,
        rawBytes: buf.byteLength,
        gzipBytes: gzipSync(buf).byteLength,
        brotliBytes: brotliCompressSync(buf).byteLength,
      });
    }
  }
  return results;
}

const standalone = walk(resolve(root, 'dist/standalone'));
const npmBuild = walk(resolve(root, 'dist')).filter((f) => !f.file.startsWith('standalone/'));

const fmt = (bytes) => `${(bytes / 1024).toFixed(2)} KB`;

console.log('=== Standalone Bundle Sizes ===');
for (const item of standalone.sort((a, b) => a.gzipBytes - b.gzipBytes)) {
  console.log(
    `${item.file.padEnd(50)} raw=${fmt(item.rawBytes).padStart(10)} gzip=${fmt(item.gzipBytes).padStart(10)} br=${fmt(item.brotliBytes).padStart(10)}`,
  );
}

const coreEntry = standalone.find((f) => f.file === 'index.js');
if (!coreEntry) throw new Error('Missing dist/standalone/index.js');
const coreGzipKb = coreEntry.gzipBytes / 1024;
console.log(`\nInitial standalone core (index.js): ${coreGzipKb.toFixed(2)} KB gzip (budget: < 30.00 KB)`);

const out = {
  measuredAt: new Date().toISOString(),
  coreBudgetKbGzip: 30,
  standaloneCoreGzipKb: Number(coreGzipKb.toFixed(2)),
  standalone,
  npmBuild,
};

writeFileSync(resolve(root, 'benchmarks/bundle-results.json'), JSON.stringify(out, null, 2));
if (coreGzipKb >= 30) {
  console.error('Core bundle exceeded 30 KB gzip budget!');
  process.exit(1);
}
