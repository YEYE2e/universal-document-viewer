const SAMPLES = [
  { label: 'Excel estilizado', url: '/files/excel-styled.xlsx', name: 'excel-styled.xlsx', ref: 'excel-styled.png' },
  { label: 'Word layout/imágenes', url: '/files/word-layout.docx', name: 'word-layout.docx', ref: 'word-layout.png' },
  { label: 'PowerPoint (4 slides)', url: '/files/presentation.pptx', name: 'presentation.pptx', ref: 'presentation.png' },
  { label: 'PDF (3 págs)', url: '/files/sample.pdf', name: 'sample.pdf' },
  { label: 'DOCX básico', url: '/files/sample.docx', name: 'sample.docx' },
  { label: 'XLSX (2 hojas)', url: '/files/sample.xlsx', name: 'sample.xlsx' },
  { label: 'XLSX (5,000 filas)', url: '/files/large.xlsx', name: 'large.xlsx' },
  { label: 'XLS', url: '/files/sample.xls', name: 'sample.xls' },
  { label: 'CSV (tabla/texto)', url: '/files/sample.csv', name: 'sample.csv' },
  { label: 'PNG panorámica', url: '/files/image-wide.png', name: 'image-wide.png' },
  { label: 'PNG vertical', url: '/files/image-tall.png', name: 'image-tall.png' },
  { label: 'PNG', url: '/files/sample.png', name: 'sample.png' },
  { label: 'GIF', url: '/files/sample.gif', name: 'sample.gif' },
  { label: 'BMP', url: '/files/sample.bmp', name: 'sample.bmp' },
  { label: 'SVG limpio', url: '/files/clean.svg', name: 'clean.svg' },
  { label: 'TXT', url: '/files/sample.txt', name: 'sample.txt' },
  { label: 'JSON', url: '/files/sample.json', name: 'sample.json' },
  { label: 'XML', url: '/files/sample.xml', name: 'sample.xml' },
  { label: 'LOG', url: '/files/sample.log', name: 'sample.log' },
  { label: 'Markdown', url: '/files/sample.md', name: 'sample.md' },
  { label: 'Audio WAV', url: '/files/sample.wav', name: 'sample.wav' },
  { label: 'ODP (conversión)', url: '/files/sample.odp', name: 'sample.odp' },
  { label: 'SVG XSS test', url: '/files/xss.svg', name: 'xss.svg', security: true },
  { label: 'MD XSS test', url: '/files/xss.md', name: 'xss.md', security: true },
  { label: 'PDF suplantado (.txt)', url: '/files/spoofed.txt', name: 'spoofed.txt', security: true },
  { label: 'PDF corrupto', url: '/files/corrupt.pdf', name: 'corrupt.pdf', security: true },
  { label: 'Archivo vacío', url: '/files/empty.pdf', name: 'empty.pdf', security: true },
];

const viewer = document.getElementById('viewer');
const dropzone = document.getElementById('dropzone');
const globalDrop = document.getElementById('global-drop');
const fileInput = document.getElementById('file-input');
const btnPick = document.getElementById('btn-pick');
const btnAuth = document.getElementById('btn-auth-demo');
const btnClear = document.getElementById('btn-clear');
const btnCompare = document.getElementById('btn-compare');
const compareGrid = document.getElementById('compare-grid');
const refPane = document.getElementById('ref-pane');
const refImg = document.getElementById('ref-img');
const refTitle = document.getElementById('ref-title');
const refEngine = document.getElementById('ref-engine');
const samplesGrid = document.getElementById('samples-grid');
const inspectorBody = document.getElementById('inspector-body');
const eventsLog = document.getElementById('events-log');

let refManifest = { references: {}, engine: 'LibreOffice' };
let compareActive = false;
let currentRefFile = null;

fetch('/references/manifest.json')
  .then((r) => (r.ok ? r.json() : null))
  .then((data) => {
    if (data && data.references) refManifest = data;
  })
  .catch(() => {});

function syncReferencePane(filename) {
  const refName = refManifest.references?.[filename] ?? null;
  currentRefFile = refName;
  btnCompare.hidden = !refName;
  if (!refName) {
    compareActive = false;
    refPane.hidden = true;
    compareGrid.classList.remove('is-comparing');
    return;
  }
  refTitle.textContent = `Referencia: ${filename} (pág. 1)`;
  refEngine.textContent = refManifest.engine || 'LibreOffice';
  refImg.src = `/references/${refName}`;
  if (compareActive) {
    refPane.hidden = false;
    compareGrid.classList.add('is-comparing');
  }
}

btnCompare.addEventListener('click', () => {
  if (!currentRefFile) return;
  compareActive = !compareActive;
  refPane.hidden = !compareActive;
  compareGrid.classList.toggle('is-comparing', compareActive);
  btnCompare.textContent = compareActive
    ? 'Ocultar referencia LibreOffice'
    : 'Comparar con referencia LibreOffice';
});

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function setInspector(rows) {
  inspectorBody.replaceChildren();
  for (const [key, value] of rows) {
    const tr = document.createElement('tr');
    const th = document.createElement('th');
    th.textContent = key;
    const td = document.createElement('td');
    td.textContent = value;
    tr.append(th, td);
    inspectorBody.append(tr);
  }
}

function logEvent(name, detail, kind = '') {
  const item = document.createElement('div');
  item.className = `event-item ${kind}`;
  const ts = new Date().toLocaleTimeString();
  item.textContent = `[${ts}] ${name} ${JSON.stringify(detail)}`;
  eventsLog.prepend(item);
  while (eventsLog.childElementCount > 40) {
    eventsLog.lastElementChild?.remove();
  }
}

async function openFile(file) {
  if (!file) return;
  viewer.requestConfig = undefined;
  logEvent('local-file', { name: file.name, size: file.size, type: file.type });
  await viewer.load(file);
}

for (const sample of SAMPLES) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = sample.security ? 'btn is-security' : 'btn';
  btn.textContent = sample.label;
  btn.title = sample.name;
  btn.addEventListener('click', () => {
    viewer.requestConfig = undefined;
    void viewer.load(sample.url, { filename: sample.name });
  });
  samplesGrid.append(btn);
}

// Live controls
document.getElementById('ctrl-theme').addEventListener('change', (e) => {
  viewer.theme = e.target.value;
});
document.getElementById('ctrl-lang').addEventListener('change', (e) => {
  viewer.language = e.target.value;
});
document.getElementById('ctrl-fit').addEventListener('change', (e) => {
  viewer.fitMode = e.target.value;
});
document.getElementById('ctrl-toolbar').addEventListener('change', (e) => {
  viewer.toolbar = e.target.checked;
});
document.getElementById('ctrl-readonly').addEventListener('change', (e) => {
  viewer.readonly = e.target.checked;
});
document.getElementById('ctrl-download').addEventListener('change', (e) => {
  viewer.allowDownload = e.target.checked;
});
document.getElementById('ctrl-print').addEventListener('change', (e) => {
  viewer.allowPrint = e.target.checked;
});

// File picker
btnPick.addEventListener('click', (e) => {
  e.stopPropagation();
  fileInput.click();
});
dropzone.addEventListener('click', () => fileInput.click());
dropzone.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    fileInput.click();
  }
});
fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0];
  if (file) void openFile(file);
  fileInput.value = '';
});

// Drag & Drop (local zone + global window)
let dragDepth = 0;
window.addEventListener('dragenter', (e) => {
  e.preventDefault();
  dragDepth++;
  globalDrop.hidden = false;
  dropzone.classList.add('is-dragging');
});
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('dragleave', (e) => {
  e.preventDefault();
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) {
    globalDrop.hidden = true;
    dropzone.classList.remove('is-dragging');
  }
});
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  globalDrop.hidden = true;
  dropzone.classList.remove('is-dragging');
  const file = e.dataTransfer?.files?.[0];
  if (file) void openFile(file);
});

// Auth demo (header callback in JS, never in HTML attributes)
btnAuth.addEventListener('click', async () => {
  viewer.requestConfig = {
    headers: async () => ({ Authorization: 'Bearer demo-session-token' }),
  };
  await viewer.load('/api/protected.pdf', { filename: 'protected-contract.pdf' });
});

btnClear.addEventListener('click', () => {
  void viewer.clear();
  syncReferencePane('');
  setInspector([['Estado', 'Esperando archivo…']]);
});

// Events & Inspector
viewer.addEventListener('document-loading', (e) => {
  logEvent('document-loading', e.detail);
  setInspector([['Estado', 'Cargando…'], ['Archivo', e.detail.filename || '—']]);
});

viewer.addEventListener('document-loaded', (e) => {
  const d = e.detail;
  logEvent('document-loaded', d, 'is-loaded');
  syncReferencePane(d.filename);
  const enabledCaps = Object.entries(d.capabilities)
    .filter(([, v]) => (Array.isArray(v) ? v.length > 0 : Boolean(v)))
    .map(([k]) => k)
    .join(', ');
  setInspector([
    ['Archivo', d.filename],
    ['Formato / Motor', `${d.format.toUpperCase()} (${d.rendererId})`],
    ['MIME', d.mimeType],
    ['Tamaño', formatSize(d.byteLength)],
    ['Páginas / Hojas', String(d.pageCount)],
    ['Carga + render', `${d.durationMs} ms`],
    ['Capacidades', enabledCaps || 'ninguna'],
  ]);
});

viewer.addEventListener('document-error', (e) => {
  const d = e.detail;
  logEvent('document-error', d, 'is-error');
  setInspector([
    ['Estado', 'Error'],
    ['Código', d.code],
    ['Mensaje', d.message],
    ['Recuperable', d.recoverable ? 'Sí' : 'No'],
  ]);
});

for (const ev of [
  'document-page-change',
  'document-zoom-change',
  'document-download',
  'document-print',
  'document-destroyed',
]) {
  viewer.addEventListener(ev, (e) => logEvent(ev, e.detail));
}

// Load initial sample
void viewer.load('/files/sample.pdf', { filename: 'sample.pdf' });
