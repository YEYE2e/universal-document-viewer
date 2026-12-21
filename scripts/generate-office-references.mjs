/* global FormData, Blob */
import { execFileSync, execSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const fixturesDir = resolve(root, 'tests/fixtures/files');
const refDir = resolve(root, 'tests/visual/references');
const demoRefDir = resolve(root, 'examples/demo/references');

mkdirSync(refDir, { recursive: true });
mkdirSync(demoRefDir, { recursive: true });

const TARGETS = [
  { file: 'word-layout.docx', key: 'word-layout' },
  { file: 'excel-styled.xlsx', key: 'excel-styled' },
  { file: 'presentation.pptx', key: 'presentation' },
];

const CONTAINER_NAME = 'udv-ref-gotenberg';
const PORT = 3099;

function run(cmd) {
  return execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

async function waitForHealth(url, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/health`);
      if (res.ok) return true;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 800));
  }
  return false;
}

async function convertViaGotenberg(filePath) {
  const form = new FormData();
  const bytes = readFileSync(filePath);
  const name = filePath.split(/[/\\]/).pop();
  form.append('files', new Blob([bytes]), name);
  const res = await fetch(`http://127.0.0.1:${PORT}/forms/libreoffice/convert`, {
    method: 'POST',
    body: form,
  });
  if (!res.ok) {
    throw new Error(`Gotenberg returned HTTP ${res.status}: ${await res.text()}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

async function main() {
  // Check local fixtures exist
  for (const t of TARGETS) {
    if (!existsSync(resolve(fixturesDir, t.file))) {
      execSync('npm run fixtures:generate', { cwd: root, stdio: 'inherit' });
      break;
    }
  }

  // Ensure Docker image gotenberg/gotenberg:8 is available
  let hasGotenberg;
  try {
    const out = run('docker images -q gotenberg/gotenberg:8');
    hasGotenberg = out.length > 0;
  } catch {
    throw new Error('Docker daemon is not available.');
  }

  if (!hasGotenberg) {
    console.log('Pulling gotenberg/gotenberg:8 for authentic LibreOffice reference generation...');
    execSync('docker pull gotenberg/gotenberg:8', { stdio: 'inherit' });
  }

  try {
    execSync(`docker rm -f ${CONTAINER_NAME}`, { stdio: 'ignore' });
  } catch {
    // ignore
  }

  console.log(`Starting temporary container ${CONTAINER_NAME}...`);
  run(`docker run -d --name ${CONTAINER_NAME} -p ${PORT}:3000 gotenberg/gotenberg:8`);

  let engineVersion;
  try {
    const healthy = await waitForHealth(`http://127.0.0.1:${PORT}`);
    if (!healthy) throw new Error('Gotenberg health check timed out.');

    try {
      engineVersion = run(`docker exec ${CONTAINER_NAME} libreoffice --version`);
    } catch {
      engineVersion = 'LibreOffice (inside gotenberg/gotenberg:8)';
    }
    console.log(`Reference engine: ${engineVersion}`);

    const manifest = {
      generatedAt: new Date().toISOString(),
      engine: engineVersion,
      containerImage: 'gotenberg/gotenberg:8',
      dpi: 144,
      references: {},
    };

    for (const target of TARGETS) {
      const srcPath = resolve(fixturesDir, target.file);
      console.log(`Converting ${target.file} via LibreOffice...`);
      const pdfBytes = await convertViaGotenberg(srcPath);
      const pdfPath = resolve(refDir, `${target.key}.pdf`);
      writeFileSync(pdfPath, pdfBytes);

      const outPrefix = resolve(refDir, target.key);
      execFileSync('pdftoppm', ['-png', '-r', '144', '-f', '1', '-l', '1', pdfPath, outPrefix], {
        stdio: 'inherit',
      });

      const produced = resolve(refDir, `${target.key}-1.png`);
      const producedAlt = resolve(refDir, `${target.key}-01.png`);
      const finalPng = resolve(refDir, `${target.key}.png`);
      if (existsSync(produced)) {
        copyFileSync(produced, finalPng);
        rmSync(produced);
      } else if (existsSync(producedAlt)) {
        copyFileSync(producedAlt, finalPng);
        rmSync(producedAlt);
      }

      if (existsSync(finalPng)) {
        copyFileSync(finalPng, resolve(demoRefDir, `${target.key}.png`));
        rmSync(pdfPath, { force: true });
        manifest.references[target.file] = `${target.key}.png`;
        console.log(`  -> Saved ${finalPng}`);
      } else {
        throw new Error(`pdftoppm did not produce PNG for ${target.file}`);
      }
    }

    const manifestJson = JSON.stringify(manifest, null, 2);
    writeFileSync(resolve(refDir, 'manifest.json'), manifestJson);
    writeFileSync(resolve(demoRefDir, 'manifest.json'), manifestJson);
    console.log('All LibreOffice reference PNGs generated successfully.');
  } finally {
    try {
      execSync(`docker rm -f ${CONTAINER_NAME}`, { stdio: 'ignore' });
      console.log(`Stopped temporary container ${CONTAINER_NAME}.`);
    } catch {
      // ignore
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
