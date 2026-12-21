import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const standaloneDir = resolve(root, 'dist/standalone');
const targetDir = resolve(root, 'integrations/blazor/UniversalDocumentViewer.Blazor/wwwroot/udv');

if (!existsSync(standaloneDir)) {
  throw new Error('dist/standalone does not exist. Run "npm run build" first.');
}

rmSync(targetDir, { recursive: true, force: true });
mkdirSync(targetDir, { recursive: true });
cpSync(standaloneDir, targetDir, { recursive: true });

console.log(`Synced standalone bundle to ${targetDir}`);

const fixturesDir = resolve(root, 'tests/fixtures/files');
const blazorSamplesDir = resolve(root, 'examples/blazor-mudblazor/wwwroot/samples');
if (existsSync(fixturesDir)) {
  rmSync(blazorSamplesDir, { recursive: true, force: true });
  mkdirSync(blazorSamplesDir, { recursive: true });
  cpSync(fixturesDir, blazorSamplesDir, { recursive: true });
  console.log(`Synced sample fixtures to ${blazorSamplesDir}`);
}
