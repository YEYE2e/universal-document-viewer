import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { deflateSync } from 'node:zlib';
import JSZip from 'jszip';
import * as XLSX from '@e965/xlsx';
import { generateV020Fixtures } from './generate-v020-fixtures.mjs';

const outDir = resolve(import.meta.dirname, 'files');
mkdirSync(outDir, { recursive: true });

// ---- 1. Valid multi-page PDF with selectable text ----
function generatePdf(pageCount = 3) {
  const objects = [];
  const addObj = (body) => {
    objects.push(body);
    return objects.length;
  };

  const catalogId = addObj(''); // placeholder 1
  const pagesId = addObj(''); // placeholder 2
  const fontId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const pageIds = [];

  for (let i = 1; i <= pageCount; i++) {
    const text = `Universal Document Viewer - Page ${i} of ${pageCount}`;
    const sub = `Synthetic test fixture with selectable text layer. Zero external assets.`;
    const stream = [
      'BT',
      '/F1 20 Tf',
      '50 740 Td',
      `(${text}) Tj`,
      '0 -32 Td',
      '/F1 12 Tf',
      `(${sub}) Tj`,
      '0 -28 Td',
      `(Section ${i}.1: Verified local rendering via PDF.js Web Worker.) Tj`,
      'ET',
    ].join('\n');
    const contentId = addObj(
      `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`,
    );
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    pageIds.push(pageId);
  }

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] =
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

// ---- 2. Minimal valid PNG (64x64 blue square with border) ----
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let j = 0; j < 8; j++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function generatePng(width = 160, height = 100) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < width; x++) {
      const px = rowStart + 1 + x * 4;
      const border = x < 4 || y < 4 || x >= width - 4 || y >= height - 4;
      raw[px] = border ? 30 : 37;
      raw[px + 1] = border ? 64 : 99;
      raw[px + 2] = border ? 175 : 235;
      raw[px + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---- 3. Minimal valid GIF (1x1) ----
function generateGif() {
  return Buffer.from(
    'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
    'base64',
  );
}

// ---- 4. Minimal valid BMP (16x16 24-bit) ----
function generateBmp(width = 16, height = 16) {
  const rowSize = Math.ceil((width * 3) / 4) * 4;
  const pixelSize = rowSize * height;
  const buf = Buffer.alloc(54 + pixelSize);
  buf.write('BM', 0);
  buf.writeUInt32LE(buf.length, 2);
  buf.writeUInt32LE(54, 10);
  buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(width, 18);
  buf.writeInt32LE(height, 22);
  buf.writeUInt16LE(1, 26);
  buf.writeUInt16LE(24, 28);
  buf.writeUInt32LE(pixelSize, 34);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = 54 + y * rowSize + x * 3;
      buf[i] = 235;
      buf[i + 1] = 99;
      buf[i + 2] = 37;
    }
  }
  return buf;
}

// ---- 5. Minimal valid WAV (0.5s 440Hz sine wave) ----
function generateWav() {
  const sampleRate = 8000;
  const numSamples = 4000;
  const dataSize = numSamples;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate, 28);
  buf.writeUInt16LE(1, 32);
  buf.writeUInt16LE(8, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < numSamples; i++) {
    buf[44 + i] = Math.floor(128 + 40 * Math.sin((2 * Math.PI * 440 * i) / sampleRate));
  }
  return buf;
}

// ---- 6. Valid DOCX with heading, table, header, and footer ----
async function generateDocx() {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>
  <Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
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
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>
</Relationships>`,
  );
  zip.file(
    'word/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:rPr><w:sz w:val="22"/></w:rPr>
  </w:style>
</w:styles>`,
  );
  zip.file(
    'word/header1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:r><w:t>Universal Document Viewer - Sample Header</w:t></w:r></w:p>
</w:hdr>`,
  );
  zip.file(
    'word/footer1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:r><w:t>Confidential Synthetic Fixture - Page Footer</w:t></w:r></w:p>
</w:ftr>`,
  );
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    <w:p><w:r><w:rPr><w:b/><w:sz w:val="36"/></w:rPr><w:t>Standard Operating Procedure</w:t></w:r></w:p>
    <w:p><w:r><w:t>This synthetic DOCX document verifies text, bold formatting, tables, headers, and footers rendered directly in the browser.</w:t></w:r></w:p>
    <w:tbl>
      <w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:color="999999"/><w:bottom w:val="single" w:sz="4" w:color="999999"/><w:left w:val="single" w:sz="4" w:color="999999"/><w:right w:val="single" w:sz="4" w:color="999999"/><w:insideH w:val="single" w:sz="4" w:color="cccccc"/><w:insideV w:val="single" w:sz="4" w:color="cccccc"/></w:tblBorders></w:tblPr>
      <w:tr>
        <w:tc><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Format</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Engine</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:p><w:r><w:t>DOCX</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>docx-preview</w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
    <w:sectPr>
      <w:headerReference w:type="default" r:id="rId2"/>
      <w:footerReference w:type="default" r:id="rId3"/>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/>
    </w:sectPr>
  </w:body>
</w:document>`,
  );
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

// ---- 7. Valid multi-sheet XLSX with merged cells + 5000-row virtualized XLSX ----
function generateSpreadsheets() {
  const wb = XLSX.utils.book_new();
  const ws1 = XLSX.utils.aoa_to_sheet([
    ['Quarterly Summary Report', '', ''],
    ['Quarter', 'Revenue', 'Status'],
    ['Q1 2026', 124500, 'Approved'],
    ['Q2 2026', 148200, 'Approved'],
    ['Q3 2026', 162900, 'Pending'],
    ['Q4 2026', 191000, 'Forecast'],
  ]);
  ws1['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 2 } }];
  XLSX.utils.book_append_sheet(wb, ws1, 'Summary');

  const ws2 = XLSX.utils.aoa_to_sheet([
    ['Item', 'Category', 'Quantity'],
    ['Widget A', 'Hardware', 42],
    ['Widget B', 'Software', 128],
    ['Widget C', 'Services', 17],
  ]);
  XLSX.utils.book_append_sheet(wb, ws2, 'Details');

  writeFileSync(resolve(outDir, 'sample.xlsx'), XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
  writeFileSync(resolve(outDir, 'sample.xls'), XLSX.write(wb, { type: 'buffer', bookType: 'xls' }));

  // Large 5,000-row workbook for virtualization & benchmarks
  const largeWb = XLSX.utils.book_new();
  const rows = [['RowID', 'Code', 'Description', 'Amount', 'Region']];
  for (let i = 1; i <= 5000; i++) {
    rows.push([
      `R-${String(i).padStart(5, '0')}`,
      `CODE-${i % 97}`,
      `Synthetic ledger record #${i}`,
      String((i * 13.37).toFixed(2)),
      ['North', 'South', 'East', 'West'][i % 4],
    ]);
  }
  XLSX.utils.book_append_sheet(largeWb, XLSX.utils.aoa_to_sheet(rows), 'Records');
  writeFileSync(resolve(outDir, 'large.xlsx'), XLSX.write(largeWb, { type: 'buffer', bookType: 'xlsx' }));
}

// ---- 8. Minimal valid PPTX stub (for ConversionProvider testing) ----
async function generatePptxStub() {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>');
  zip.file('ppt/presentation.xml', '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>');
  return zip.generateAsync({ type: 'nodebuffer' });
}

// ---- 9. Write all fixtures ----
async function main() {
  writeFileSync(resolve(outDir, 'sample.pdf'), generatePdf(3));
  writeFileSync(resolve(outDir, 'sample.png'), generatePng());
  writeFileSync(resolve(outDir, 'sample.gif'), generateGif());
  writeFileSync(resolve(outDir, 'sample.bmp'), generateBmp());
  writeFileSync(resolve(outDir, 'sample.wav'), generateWav());
  writeFileSync(resolve(outDir, 'sample.docx'), await generateDocx());
  writeFileSync(resolve(outDir, 'sample.pptx'), await generatePptxStub());
  generateSpreadsheets();

  writeFileSync(
    resolve(outDir, 'sample.csv'),
    'id,name,role,active\n1,Alice,Architect,true\n2,Bob,Security Engineer,true\n3,Carol,QA Lead,false\n',
  );
  writeFileSync(
    resolve(outDir, 'sample.txt'),
    'Universal Document Viewer V0.1\nPlain text fixture rendered via safe textContent.\nLine 3: Special chars <script>alert(1)</script> must stay literal.\n',
  );
  writeFileSync(
    resolve(outDir, 'sample.json'),
    JSON.stringify(
      {
        name: 'universal-document-viewer',
        version: '0.1.0',
        zeroCoreDeps: true,
        formats: ['pdf', 'docx', 'xlsx', 'xls', 'csv', 'png', 'svg', 'markdown'],
      },
      null,
      2,
    ),
  );
  writeFileSync(
    resolve(outDir, 'sample.xml'),
    '<?xml version="1.0" encoding="UTF-8"?><catalog><item id="1"><title>Policy</title><version>1.0</version></item></catalog>',
  );
  writeFileSync(
    resolve(outDir, 'sample.log'),
    Array.from({ length: 120 }, (_, i) => `2026-12-21T16:00:${String(i % 60).padStart(2, '0')}Z [INFO] Synthetic log entry #${i + 1}`).join('\n'),
  );
  writeFileSync(
    resolve(outDir, 'sample.md'),
    `# Universal Document Viewer\n\nThis **Markdown** fixture verifies sanitized rendering.\n\n- Zero core dependencies\n- Dynamic lazy loading\n- Open Shadow DOM\n\n> Built for security and framework independence.\n\n| Feature | Status |\n| --- | --- |\n| PDF | Ready |\n| DOCX | Ready |\n| XLSX | Virtualized |\n`,
  );
  writeFileSync(
    resolve(outDir, 'xss.md'),
    `# Security Test\n\nSafe text.\n\n<script>window.__xss = 'md-script';</script>\n<img src="x" onerror="window.__xss = 'md-img'">\n[Click me](javascript:window.__xss='md-link')\n`,
  );
  writeFileSync(
    resolve(outDir, 'clean.svg'),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 120" width="240" height="120"><rect width="240" height="120" rx="12" fill="#2563eb"/><circle cx="60" cy="60" r="28" fill="#60a5fa"/><text x="104" y="67" font-family="system-ui,sans-serif" font-size="22" font-weight="700" fill="#ffffff">UDV SVG</text></svg>`,
  );
  writeFileSync(
    resolve(outDir, 'xss.svg'),
    `<svg xmlns="http://www.w3.org/2000/svg" onload="window.__xss='svg-onload'" viewBox="0 0 100 100"><script>window.__xss='svg-script'</script><foreignObject width="100" height="100"><body xmlns="http://www.w3.org/1999/xhtml"><img src="x" onerror="window.__xss='svg-fo'"/></body></foreignObject><rect width="80" height="80" fill="#ef4444"/></svg>`,
  );
  writeFileSync(resolve(outDir, 'empty.pdf'), Buffer.alloc(0));
  writeFileSync(resolve(outDir, 'corrupt.pdf'), Buffer.from('%PDF-1.4\nnot-actually-valid-pdf-bytes'));
  writeFileSync(resolve(outDir, 'spoofed.txt'), generatePdf(1));
  writeFileSync(resolve(outDir, 'unsupported.xyz'), Buffer.from([0xde, 0xad, 0xbe, 0xef, 0x01, 0x02]));
  await generateV020Fixtures(outDir);

  console.log(`Generated synthetic test fixtures in ${outDir}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
