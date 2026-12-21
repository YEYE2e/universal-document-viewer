import 'universal-document-viewer';
import type { DocumentViewerElement } from 'universal-document-viewer';

const viewer = document.getElementById('viewer') as DocumentViewerElement;
const sampleSelect = document.getElementById('sample-select') as HTMLSelectElement;
const fileInput = document.getElementById('file-input') as HTMLInputElement;
const themeSelect = document.getElementById('theme-select') as HTMLSelectElement;
const langSelect = document.getElementById('lang-select') as HTMLSelectElement;
const logContainer = document.getElementById('event-log') as HTMLDivElement;

function appendLog(name: string, detail: unknown): void {
  const row = document.createElement('div');
  row.className = 'log-entry';
  const time = new Date().toLocaleTimeString();
  row.textContent = `[${time}] ${name}: ${JSON.stringify(detail)}`;
  logContainer.prepend(row);
  while (logContainer.childElementCount > 40) {
    logContainer.lastElementChild?.remove();
  }
}

for (const evt of [
  'document-loading',
  'document-loaded',
  'document-error',
  'document-page-change',
  'document-zoom-change',
  'document-download',
  'document-print',
  'document-destroyed',
] as const) {
  viewer.addEventListener(evt, (e) => appendLog(evt, (e as CustomEvent).detail));
}

sampleSelect.addEventListener('change', () => {
  const url = sampleSelect.value;
  const filename = url.split('/').pop() ?? 'document';
  viewer.filename = filename;
  viewer.src = url;
});

fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0];
  if (file) {
    void viewer.load(file);
  }
});

themeSelect.addEventListener('change', () => {
  viewer.theme = themeSelect.value as 'auto' | 'light' | 'dark';
});

langSelect.addEventListener('change', () => {
  viewer.language = langSelect.value as 'en' | 'es';
});
