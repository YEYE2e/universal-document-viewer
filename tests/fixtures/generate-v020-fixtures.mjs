import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { deflateSync } from 'node:zlib';
import JSZip from 'jszip';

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

export function generatePatternPng(width, height, colorFn) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < width; x++) {
      const [r, g, b, a = 255] = colorFn(x, y, width, height);
      const px = rowStart + 1 + x * 4;
      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function generateBadgePng(w = 180, h = 90, primary = [37, 99, 235], accent = [96, 165, 250]) {
  return generatePatternPng(w, h, (x, y, width, height) => {
    const border = x < 4 || y < 4 || x >= width - 4 || y >= height - 4;
    if (border) return [15, 23, 42, 255];
    const cx = width * 0.25;
    const cy = height * 0.5;
    const dist = Math.hypot(x - cx, y - cy);
    if (dist < Math.min(width, height) * 0.28) return [...accent, 255];
    if (x > width * 0.45 && y > height * 0.3 && y < height * 0.44 && x < width * 0.85) return [255, 255, 255, 255];
    if (x > width * 0.45 && y > height * 0.55 && y < height * 0.67 && x < width * 0.72) return [226, 232, 240, 255];
    return [...primary, 255];
  });
}

const OFFICE_THEME_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="UDV Office Theme">
  <a:themeElements>
    <a:clrScheme name="UDV">
      <a:dk1><a:srgbClr val="111827"/></a:dk1>
      <a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>
      <a:dk2><a:srgbClr val="1E3A5F"/></a:dk2>
      <a:lt2><a:srgbClr val="F1F5F9"/></a:lt2>
      <a:accent1><a:srgbClr val="2563EB"/></a:accent1>
      <a:accent2><a:srgbClr val="EA580C"/></a:accent2>
      <a:accent3><a:srgbClr val="64748B"/></a:accent3>
      <a:accent4><a:srgbClr val="D97706"/></a:accent4>
      <a:accent5><a:srgbClr val="0891B2"/></a:accent5>
      <a:accent6><a:srgbClr val="16A34A"/></a:accent6>
      <a:hlink><a:srgbClr val="1D4ED8"/></a:hlink>
      <a:folHlink><a:srgbClr val="7C3AED"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="UDV Fonts">
      <a:majorFont><a:latin typeface="Calibri Light"/></a:majorFont>
      <a:minorFont><a:latin typeface="Calibri"/></a:minorFont>
    </a:fontScheme>
    <a:fmtScheme name="UDV Format"/>
  </a:themeElements>
</a:theme>`;

// ---- 1. Rich styled XLSX (styles, theme, tints, indexed, borders, heights/widths, hidden, merges, CF, PNG, chart) ----
async function generateExcelStyled() {
  const zip = new JSZip();
  const logoPng = generateBadgePng(200, 72, [30, 58, 138], [56, 189, 248]);

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
  <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>
  <Override PartName="/xl/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>
</Types>`,
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
  );

  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Dashboard" sheetId="1" r:id="rId1"/>
    <sheet name="Details" sheetId="2" r:id="rId2"/>
  </sheets>
</workbook>`,
  );

  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>
  <Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>
</Relationships>`,
  );

  zip.file('xl/theme/theme1.xml', OFFICE_THEME_XML);
  zip.file('xl/media/logo.png', logoPng);

  const strings = [
    'UDV v0.2.0 — Executive Quarterly Dashboard',
    'Region',
    'Q1 Revenue',
    'Q2 Revenue',
    'Growth %',
    'Hidden Note',
    'Report Date',
    'North America (Wrapped header and longer multi-line label)',
    'Europe & EMEA',
    'Latin America',
    'Asia Pacific',
    'Total / Average',
    'CONFIDENTIAL ROW (must be hidden)',
    'Indexed & Tint Color Legend',
    'Theme Accent 1 (+80% tint)',
    'Indexed Color #42 (Green)',
    'Bold + Italic + Strike',
    'Underlined Note',
    'Status: Approved',
    'Status: Review',
    'Status: Growth',
    'Status: Forecast',
    'Key Item',
    'Category',
    'Amount',
  ];
  const sIdx = (s) => strings.indexOf(s);
  zip.file(
    'xl/sharedStrings.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${strings.length}" uniqueCount="${strings.length}">
  ${strings.map((s) => `<si><t>${s.replaceAll('&', '&amp;').replaceAll('<', '&lt;')}</t></si>`).join('')}
</sst>`,
  );

  // Fonts: 0=default, 1=title white 16pt bold, 2=header white 11pt bold, 3=bold dark, 4=italic strike red, 5=underline blue, 6=green bold, 7=Georgia 10pt
  // Fills: 0=none, 1=gray125, 2=theme dk2 (#1E3A5F), 3=theme accent1 (#2563EB), 4=theme accent1 tint 0.80, 5=indexed 42 (#CCFFCC), 6=zebra #F8FAFC, 7=total #E2E8F0, 8=accent4 tint 0.75
  // Borders: 0=none, 1=thin slate, 2=medium navy bottom + thin sides, 3=double bottom + top thin
  zip.file(
    'xl/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="3">
    <numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0.00"/>
    <numFmt numFmtId="165" formatCode="0.0%"/>
    <numFmt numFmtId="166" formatCode="yyyy-mm-dd"/>
  </numFmts>
  <fonts count="8">
    <font><sz val="11"/><name val="Calibri"/><color rgb="FF111827"/></font>
    <font><b/><sz val="16"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>
    <font><b/><sz val="11"/><name val="Arial"/><color rgb="FFFFFFFF"/></font>
    <font><b/><sz val="11"/><name val="Calibri"/><color theme="3" tint="-0.25"/></font>
    <font><i/><strike/><sz val="10"/><name val="Calibri"/><color rgb="FFDC2626"/></font>
    <font><u/><sz val="10"/><name val="Calibri"/><color rgb="FF1D4ED8"/></font>
    <font><b/><sz val="11"/><name val="Calibri"/><color rgb="FF15803D"/></font>
    <font><sz val="10"/><name val="Georgia"/><color rgb="FF334155"/></font>
  </fonts>
  <fills count="9">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor theme="3"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor theme="4"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor theme="4" tint="0.80"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor indexed="42"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF8FAFC"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor theme="7" tint="0.72"/></patternFill></fill>
  </fills>
  <borders count="4">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
      <diagonal/>
    </border>
    <border>
      <left style="thin"><color rgb="FF1E3A5F"/></left>
      <right style="thin"><color rgb="FF1E3A5F"/></right>
      <top style="medium"><color rgb="FF1E3A5F"/></top>
      <bottom style="medium"><color rgb="FF1E3A5F"/></bottom>
      <diagonal/>
    </border>
    <border>
      <left style="thin"><color rgb="FF64748B"/></left>
      <right style="thin"><color rgb="FF64748B"/></right>
      <top style="thin"><color rgb="FF0F172A"/></top>
      <bottom style="double"><color rgb="FF0F172A"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="14">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
    <!-- 1: Title banner -->
    <xf numFmtId="0" fontId="1" fillId="2" borderId="2" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>
    <!-- 2: Table header -->
    <xf numFmtId="0" fontId="2" fillId="3" borderId="2" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <!-- 3: Text wrapped -->
    <xf numFmtId="0" fontId="7" fillId="0" borderId="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <!-- 4: Currency -->
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <!-- 5: Percent -->
    <xf numFmtId="165" fontId="6" fillId="0" borderId="1" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <!-- 6: Zebra text -->
    <xf numFmtId="0" fontId="7" fillId="6" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <!-- 7: Zebra currency -->
    <xf numFmtId="164" fontId="0" fillId="6" borderId="1" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <!-- 8: Date -->
    <xf numFmtId="166" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <!-- 9: Total label -->
    <xf numFmtId="0" fontId="3" fillId="7" borderId="3" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <!-- 10: Total currency -->
    <xf numFmtId="164" fontId="3" fillId="7" borderId="3" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <!-- 11: Theme tint box -->
    <xf numFmtId="0" fontId="3" fillId="4" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <!-- 12: Indexed green box -->
    <xf numFmtId="0" fontId="6" fillId="5" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <!-- 13: Strike italic / warning -->
    <xf numFmtId="0" fontId="4" fillId="8" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
  </cellXfs>
  <dxfs count="1">
    <dxf>
      <font><b/><color rgb="FF166534"/></font>
      <fill><patternFill patternType="solid"><bgColor rgb="FFDCFCE7"/></patternFill></fill>
    </dxf>
  </dxfs>
</styleSheet>`,
  );

  zip.file(
    'xl/worksheets/sheet1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheetFormatPr defaultRowHeight="22" defaultColWidth="14"/>
  <cols>
    <col min="1" max="1" width="28" customWidth="1"/>
    <col min="2" max="2" width="16" customWidth="1"/>
    <col min="3" max="3" width="16" customWidth="1"/>
    <col min="4" max="4" width="13" customWidth="1"/>
    <col min="5" max="5" width="16" customWidth="1"/>
    <col min="6" max="6" width="18" customWidth="1" hidden="1"/>
    <col min="7" max="7" width="18" customWidth="1"/>
  </cols>
  <sheetData>
    <row r="1" ht="36" customHeight="1">
      <c r="A1" t="s" s="1"><v>${sIdx('UDV v0.2.0 — Executive Quarterly Dashboard')}</v></c>
      <c r="B1" s="1"/><c r="C1" s="1"/><c r="D1" s="1"/><c r="E1" s="1"/><c r="F1" s="1"/><c r="G1" s="1"/>
    </row>
    <row r="2" ht="30" customHeight="1">
      <c r="A2" t="s" s="2"><v>${sIdx('Region')}</v></c>
      <c r="B2" t="s" s="2"><v>${sIdx('Q1 Revenue')}</v></c>
      <c r="C2" t="s" s="2"><v>${sIdx('Q2 Revenue')}</v></c>
      <c r="D2" t="s" s="2"><v>${sIdx('Growth %')}</v></c>
      <c r="E2" t="s" s="2"><v>${sIdx('Report Date')}</v></c>
      <c r="F2" t="s" s="2"><v>${sIdx('Hidden Note')}</v></c>
      <c r="G2" t="s" s="2"><v>${sIdx('Status: Approved')}</v></c>
    </row>
    <row r="3" ht="34" customHeight="1">
      <c r="A3" t="s" s="3"><v>${sIdx('North America (Wrapped header and longer multi-line label)')}</v></c>
      <c r="B3" s="4"><v>124500.5</v></c>
      <c r="C3" s="4"><v>148200.75</v></c>
      <c r="D3" s="5"><v>0.19</v></c>
      <c r="E3" s="8"><v>46096</v></c>
      <c r="F3" t="s" s="3"><v>${sIdx('Hidden Note')}</v></c>
      <c r="G3" t="s" s="11"><v>${sIdx('Status: Approved')}</v></c>
    </row>
    <row r="4" ht="24" customHeight="1">
      <c r="A4" t="s" s="6"><v>${sIdx('Europe & EMEA')}</v></c>
      <c r="B4" s="7"><v>98300</v></c>
      <c r="C4" s="7"><v>112450</v></c>
      <c r="D4" s="5"><v>0.144</v></c>
      <c r="E4" s="8"><v>46126</v></c>
      <c r="F4" t="s" s="6"><v>${sIdx('Hidden Note')}</v></c>
      <c r="G4" t="s" s="12"><v>${sIdx('Status: Growth')}</v></c>
    </row>
    <row r="5" ht="24" customHeight="1">
      <c r="A5" t="s" s="3"><v>${sIdx('Latin America')}</v></c>
      <c r="B5" s="4"><v>41200</v></c>
      <c r="C5" s="4"><v>53900</v></c>
      <c r="D5" s="5"><v>0.308</v></c>
      <c r="E5" s="8"><v>46157</v></c>
      <c r="F5" t="s" s="3"><v>${sIdx('Hidden Note')}</v></c>
      <c r="G5" t="s" s="13"><v>${sIdx('Status: Review')}</v></c>
    </row>
    <row r="6" ht="24" customHeight="1">
      <c r="A6" t="s" s="6"><v>${sIdx('Asia Pacific')}</v></c>
      <c r="B6" s="7"><v>76800</v></c>
      <c r="C6" s="7"><v>84100</v></c>
      <c r="D6" s="5"><v>0.095</v></c>
      <c r="E6" s="8"><v>46188</v></c>
      <c r="F6" t="s" s="6"><v>${sIdx('Hidden Note')}</v></c>
      <c r="G6" t="s" s="11"><v>${sIdx('Status: Forecast')}</v></c>
    </row>
    <row r="7" ht="28" customHeight="1">
      <c r="A7" t="s" s="9"><v>${sIdx('Total / Average')}</v></c>
      <c r="B7" s="10"><v>340800.5</v></c>
      <c r="C7" s="10"><v>398650.75</v></c>
      <c r="D7" s="5"><v>0.17</v></c>
      <c r="E7" s="9"/><c r="F7" s="9"/><c r="G7" s="9"/>
    </row>
    <row r="8" ht="22" hidden="1" customHeight="1">
      <c r="A8" t="s" s="13"><v>${sIdx('CONFIDENTIAL ROW (must be hidden)')}</v></c>
    </row>
    <row r="10" ht="24" customHeight="1">
      <c r="A10" t="s" s="11"><v>${sIdx('Theme Accent 1 (+80% tint)')}</v></c>
      <c r="B10" t="s" s="12"><v>${sIdx('Indexed Color #42 (Green)')}</v></c>
      <c r="C10" s="12"/>
      <c r="D10" t="s" s="13"><v>${sIdx('Bold + Italic + Strike')}</v></c>
      <c r="E10" s="13"/>
    </row>
  </sheetData>
  <mergeCells count="3">
    <mergeCell ref="A1:G1"/>
    <mergeCell ref="B10:C10"/>
    <mergeCell ref="D10:E10"/>
  </mergeCells>
  <conditionalFormatting sqref="D3:D6">
    <cfRule type="cellIs" dxfId="0" priority="1" operator="greaterThan"><formula>0.18</formula></cfRule>
  </conditionalFormatting>
  <conditionalFormatting sqref="C3:C6">
    <cfRule type="dataBar" priority="2">
      <dataBar><cfvo type="min"/><cfvo type="max"/><color rgb="FF3B82F6"/></dataBar>
    </cfRule>
  </conditionalFormatting>
  <drawing r:id="rId1"/>
</worksheet>`,
  );

  zip.file(
    'xl/worksheets/_rels/sheet1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>
</Relationships>`,
  );

  const s2Rows = [
    `<row r="1"><c r="A1" t="s" s="2"><v>${sIdx('Key Item')}</v></c><c r="B1" t="s" s="2"><v>${sIdx('Category')}</v></c><c r="C1" t="s" s="2"><v>${sIdx('Amount')}</v></c></row>`,
  ];
  for (let i = 2; i <= 60; i++) {
    s2Rows.push(`<row r="${i}"><c r="A${i}" s="3"><v>${i - 1}</v></c><c r="B${i}" s="6"><v>${(i % 5) * 100}</v></c><c r="C${i}" s="4"><v>${(i * 123.45).toFixed(2)}</v></c></row>`);
  }
  zip.file(
    'xl/worksheets/sheet2.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cols><col min="1" max="3" width="18" customWidth="1"/></cols>
  <sheetData>${s2Rows.join('')}</sheetData>
</worksheet>`,
  );

  zip.file(
    'xl/drawings/drawing1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <xdr:twoCellAnchor>
    <xdr:from><xdr:col>0</xdr:col><xdr:colOff>38100</xdr:colOff><xdr:row>11</xdr:row><xdr:rowOff>38100</xdr:rowOff></xdr:from>
    <xdr:to><xdr:col>1</xdr:col><xdr:colOff>381000</xdr:colOff><xdr:row>14</xdr:row><xdr:rowOff>95250</xdr:rowOff></xdr:to>
    <xdr:pic>
      <xdr:nvPicPr><xdr:cNvPr id="2" name="UDV Logo" descr="Embedded brand logo"/><xdr:cNvPicPr/></xdr:nvPicPr>
      <xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>
      <xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr>
    </xdr:pic>
    <xdr:clientData/>
  </xdr:twoCellAnchor>
  <xdr:twoCellAnchor>
    <xdr:from><xdr:col>2</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>11</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>
    <xdr:to><xdr:col>7</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>22</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>
    <xdr:graphicFrame macro="">
      <xdr:nvGraphicFramePr><xdr:cNvPr id="3" name="RevenueChart"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>
      <a:graphic>
        <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">
          <c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rId2"/>
        </a:graphicData>
      </a:graphic>
    </xdr:graphicFrame>
    <xdr:clientData/>
  </xdr:twoCellAnchor>
</xdr:wsDr>`,
  );

  zip.file(
    'xl/drawings/_rels/drawing1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/logo.png"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart1.xml"/>
</Relationships>`,
  );

  zip.file(
    'xl/charts/chart1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <c:chart>
    <c:title><c:tx><c:rich><a:p><a:r><a:t>Q1 vs Q2 Revenue</a:t></a:r></a:p></c:rich></c:tx></c:title>
    <c:plotArea>
      <c:barChart>
        <c:barDir val="col"/>
        <c:ser>
          <c:idx val="0"/>
          <c:tx><c:v>Q1</c:v></c:tx>
          <c:spPr><a:solidFill><a:srgbClr val="2563EB"/></a:solidFill></c:spPr>
          <c:cat><c:strLit><c:pt idx="0"><c:v>NA</c:v></c:pt><c:pt idx="1"><c:v>EU</c:v></c:pt><c:pt idx="2"><c:v>LATAM</c:v></c:pt><c:pt idx="3"><c:v>APAC</c:v></c:pt></c:strLit></c:cat>
          <c:val><c:numLit><c:pt idx="0"><c:v>124500</c:v></c:pt><c:pt idx="1"><c:v>98300</c:v></c:pt><c:pt idx="2"><c:v>41200</c:v></c:pt><c:pt idx="3"><c:v>76800</c:v></c:pt></c:numLit></c:val>
        </c:ser>
        <c:ser>
          <c:idx val="1"/>
          <c:tx><c:v>Q2</c:v></c:tx>
          <c:spPr><a:solidFill><a:srgbClr val="16A34A"/></a:solidFill></c:spPr>
          <c:cat><c:strLit><c:pt idx="0"><c:v>NA</c:v></c:pt><c:pt idx="1"><c:v>EU</c:v></c:pt><c:pt idx="2"><c:v>LATAM</c:v></c:pt><c:pt idx="3"><c:v>APAC</c:v></c:pt></c:strLit></c:cat>
          <c:val><c:numLit><c:pt idx="0"><c:v>148200</c:v></c:pt><c:pt idx="1"><c:v>112450</c:v></c:pt><c:pt idx="2"><c:v>53900</c:v></c:pt><c:pt idx="3"><c:v>84100</c:v></c:pt></c:numLit></c:val>
        </c:ser>
      </c:barChart>
    </c:plotArea>
  </c:chart>
</c:chartSpace>`,
  );

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

// ---- 2. Rich Word layout DOCX (A4, header logo, inline img, floating wrapSquare, behindDoc watermark, rotated+cropped img, img in table, page 2) ----
async function generateWordLayout() {
  const zip = new JSZip();
  const logoPng = generateBadgePng(160, 48, [15, 23, 42], [56, 189, 248]);
  const floatPng = generateBadgePng(180, 120, [37, 99, 235], [250, 204, 21]);
  const watermarkPng = generatePatternPng(220, 80, (x, y) => {
    const band = (x + y) % 24 < 6;
    return band ? [226, 232, 240, 180] : [248, 250, 252, 120];
  });
  const cropPng = generatePatternPng(200, 120, (x, y, w, h) => {
    if (x < w * 0.2 || x > w * 0.8 || y < h * 0.2 || y > h * 0.8) return [239, 68, 68, 255];
    return [22, 163, 74, 255];
  });

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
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
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/float.png"/>
  <Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/watermark.png"/>
  <Relationship Id="rId6" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/crop.png"/>
</Relationships>`,
  );
  zip.file(
    'word/_rels/header1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo.png"/>
</Relationships>`,
  );

  zip.file('word/media/logo.png', logoPng);
  zip.file('word/media/float.png', floatPng);
  zip.file('word/media/watermark.png', watermarkPng);
  zip.file('word/media/crop.png', cropPng);

  zip.file(
    'word/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr>
  </w:style>
</w:styles>`,
  );

  const inlineDrawing = (docPrId, name, rId, cx, cy, extraSpPr = '', srcRect = '') => `
<w:drawing xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <wp:inline distT="0" distB="0" distL="0" distR="0">
    <wp:extent cx="${cx}" cy="${cy}"/>
    <wp:docPr id="${docPrId}" name="${name}"/>
    <a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
      <pic:pic>
        <pic:nvPicPr><pic:cNvPr id="${docPrId}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr>
        <pic:blipFill><a:blip r:embed="${rId}"/>${srcRect}<a:stretch><a:fillRect/></a:stretch></pic:blipFill>
        <pic:spPr><a:xfrm ${extraSpPr}><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>
      </pic:pic>
    </a:graphicData></a:graphic>
  </wp:inline>
</w:drawing>`;

  zip.file(
    'word/header1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:p>
    <w:r>${inlineDrawing(10, 'HeaderLogo', 'rId1', 1524000, 457200)}</w:r>
    <w:r><w:t xml:space="preserve">   Universal Document Viewer — Layout Fidelity Fixture</w:t></w:r>
  </w:p>
</w:hdr>`,
  );

  zip.file(
    'word/footer1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:color w:val="64748B"/><w:sz w:val="18"/></w:rPr><w:t>Synthetic OOXML Word Reference — A4 Portrait (210 × 297 mm)</w:t></w:r></w:p>
</w:ftr>`,
  );

  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <w:body>
    <w:p><w:r><w:rPr><w:b/><w:sz w:val="36"/><w:color w:val="1E3A5F"/></w:rPr><w:t>Word Layout &amp; Image Positioning Test</w:t></w:r></w:p>
    <w:p>
      <w:r>
        <w:drawing>
          <wp:anchor distT="76200" distB="76200" distL="114300" distR="114300" simplePos="0" relativeHeight="1" behindDoc="1" locked="0" layoutInCell="1" allowOverlap="1">
            <wp:positionH relativeFrom="margin"><wp:posOffset>2200000</wp:posOffset></wp:positionH>
            <wp:positionV relativeFrom="paragraph"><wp:posOffset>120000</wp:posOffset></wp:positionV>
            <wp:extent cx="2095500" cy="762000"/>
            <wp:wrapNone/>
            <wp:docPr id="1" name="WatermarkBehind"/>
            <a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
              <pic:pic>
                <pic:nvPicPr><pic:cNvPr id="1" name="WatermarkBehind"/><pic:cNvPicPr/></pic:nvPicPr>
                <pic:blipFill><a:blip r:embed="rId5"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
                <pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="2095500" cy="762000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>
              </pic:pic>
            </a:graphicData></a:graphic>
          </wp:anchor>
        </w:drawing>
      </w:r>
      <w:r>
        <w:drawing>
          <wp:anchor distT="57150" distB="57150" distL="152400" distR="0" simplePos="0" relativeHeight="2" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1">
            <wp:positionH relativeFrom="column"><wp:align>right</wp:align></wp:positionH>
            <wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV>
            <wp:extent cx="1714500" cy="1143000"/>
            <wp:wrapSquare wrapText="left"/>
            <wp:docPr id="2" name="FloatingRightSquare"/>
            <a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
              <pic:pic>
                <pic:nvPicPr><pic:cNvPr id="2" name="FloatingRightSquare"/><pic:cNvPicPr/></pic:nvPicPr>
                <pic:blipFill><a:blip r:embed="rId4"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
                <pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1714500" cy="1143000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>
              </pic:pic>
            </a:graphicData></a:graphic>
          </wp:anchor>
        </w:drawing>
      </w:r>
      <w:r><w:t>This paragraph wraps neatly around a right-aligned floating image (wp:anchor with wp:wrapSquare and relativeFrom="column"). In v0.1.1, docx-preview forced display:inline-block and position:relative, breaking floating alignment and causing text to overlap or displace the graphic. In v0.2.0, the OOXML layout reconciliation pass restores proper CSS floats, wrap margins, behindDoc z-index stacking, cropping, and rotation without altering internal table metrics.</w:t></w:r>
    </w:p>
    <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Cropped &amp; Rotated Inline Graphic (12° rotation, 20% srcRect crop showing green core):</w:t></w:r></w:p>
    <w:p><w:r>${inlineDrawing(3, 'CroppedRotated', 'rId6', 1524000, 914400, 'rot="720000"', '<a:srcRect l="20000" t="20000" r="20000" b="20000"/>')}</w:r></w:p>
    <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Table with Embedded Image &amp; Fixed Column Alignment:</w:t></w:r></w:p>
    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="9000" w:type="dxa"/>
        <w:tblBorders>
          <w:top w:val="single" w:sz="6" w:color="1E3A5F"/>
          <w:bottom w:val="single" w:sz="6" w:color="1E3A5F"/>
          <w:left w:val="single" w:sz="4" w:color="94A3B8"/>
          <w:right w:val="single" w:sz="4" w:color="94A3B8"/>
          <w:insideH w:val="single" w:sz="4" w:color="CBD5E1"/>
          <w:insideV w:val="single" w:sz="4" w:color="CBD5E1"/>
        </w:tblBorders>
      </w:tblPr>
      <w:tblGrid><w:gridCol w:w="3000"/><w:gridCol w:w="6000"/></w:tblGrid>
      <w:tr>
        <w:tc><w:tcPr><w:shd w:val="clear" w:fill="1E3A5F"/></w:tcPr><w:p><w:r><w:rPr><w:b/><w:color w:val="FFFFFF"/></w:rPr><w:t>Preview Asset</w:t></w:r></w:p></w:tc>
        <w:tc><w:tcPr><w:shd w:val="clear" w:fill="1E3A5F"/></w:tcPr><w:p><w:r><w:rPr><w:b/><w:color w:val="FFFFFF"/></w:rPr><w:t>Verification Purpose</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:p><w:r>${inlineDrawing(4, 'TableImage', 'rId4', 1143000, 762000)}</w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Image constrained strictly inside its table cell with preserved aspect ratio and zero overflow.</w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
    <w:p><w:r><w:br w:type="page"/></w:r></w:p>
    <w:p><w:r><w:rPr><w:b/><w:sz w:val="30"/><w:color w:val="2563EB"/></w:rPr><w:t>Page 2 — Multi-Page Break Verification</w:t></w:r></w:p>
    <w:p><w:r><w:t>This section begins explicitly after a Word page break (&lt;w:br w:type="page"/&gt;) and confirms pagination, headers/footers repetition, and unclipped zoom scaling.</w:t></w:r></w:p>
    <w:sectPr>
      <w:headerReference w:type="default" r:id="rId2"/>
      <w:footerReference w:type="default" r:id="rId3"/>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720"/>
    </w:sectPr>
  </w:body>
</w:document>`,
  );

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

// ---- 3. Rich 4-slide 16:9 PPTX presentation ----
async function generatePresentationPptx() {
  const zip = new JSZip();
  const slideImg = generateBadgePng(320, 200, [15, 23, 42], [249, 115, 22]);

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  <Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>
  <Override PartName="/ppt/slides/slide2.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>
  <Override PartName="/ppt/slides/slide3.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>
  <Override PartName="/ppt/slides/slide4.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>
</Types>`,
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`,
  );

  zip.file('ppt/theme/theme1.xml', OFFICE_THEME_XML);
  zip.file('ppt/media/card.png', slideImg);

  zip.file(
    'ppt/presentation.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
  <p:sldIdLst>
    <p:sldId id="256" r:id="rId2"/>
    <p:sldId id="257" r:id="rId3"/>
    <p:sldId id="258" r:id="rId4"/>
    <p:sldId id="259" r:id="rId5"/>
  </p:sldIdLst>
  <p:sldSz cx="12192000" cy="6858000" type="screen16x9"/>
</p:presentation>`,
  );

  zip.file(
    'ppt/_rels/presentation.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide2.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide3.xml"/>
  <Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide4.xml"/>
  <Relationship Id="rId6" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>
</Relationships>`,
  );

  zip.file(
    'ppt/slideMasters/slideMaster1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill><a:schemeClr val="lt1"/></a:solidFill></p:bgPr></p:bg>
    <p:spTree>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="1" name="MasterTopBar"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="0" y="0"/><a:ext cx="12192000" cy="114300"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:solidFill><a:schemeClr val="accent1"/></a:solidFill>
        </p:spPr>
      </p:sp>
    </p:spTree>
  </p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
</p:sldMaster>`,
  );

  zip.file(
    'ppt/slideMasters/_rels/slideMaster1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`,
  );

  zip.file(
    'ppt/slideLayouts/slideLayout1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:cSld><p:spTree>
    <p:sp>
      <p:nvSpPr><p:cNvPr id="1" name="TitlePH"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>
      <p:spPr><a:xfrm><a:off x="685800" y="457200"/><a:ext cx="10820400" cy="914400"/></a:xfrm></p:spPr>
    </p:sp>
  </p:spTree></p:cSld>
</p:sldLayout>`,
  );

  zip.file(
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`,
  );

  const slideLayoutRel = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>`;

  const slideWithImgRel = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/card.png"/>
</Relationships>`;

  // Slide 1: Gradient hero cover
  zip.file(
    'ppt/slides/slide1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:cSld>
    <p:bg><p:bgPr><a:gradFill><a:gsLst>
      <a:gs pos="0"><a:srgbClr val="0F172A"/></a:gs>
      <a:gs pos="100000"><a:srgbClr val="1E3A8A"/></a:gs>
    </a:gsLst><a:lin ang="2700000" scaled="1"/></a:gradFill></p:bgPr></p:bg>
    <p:spTree>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Badge"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="800000" y="1300000"/><a:ext cx="2400000" cy="480000"/></a:xfrm>
          <a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 45000"/></a:avLst></a:prstGeom>
          <a:solidFill><a:schemeClr val="accent2"/></a:solidFill>
        </p:spPr>
        <p:txBody><a:bodyPr anchor="ctr"/><a:p><a:pPr algn="ctr"/><a:r><a:rPr sz="1400" b="1"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:rPr><a:t>RELEASE v0.2.0</a:t></a:r></a:p></p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="3" name="Title"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="800000" y="2100000"/><a:ext cx="7400000" cy="1800000"/></a:xfrm><a:prstGeom prst="rect"/></p:spPr>
        <p:txBody><a:bodyPr/><a:p><a:r><a:rPr sz="4400" b="1"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:rPr><a:t>Universal Document Viewer</a:t></a:r></a:p>
        <a:p><a:pPr><a:spcBef><a:spcPts val="1400"/></a:spcBef></a:pPr><a:r><a:rPr sz="2200"><a:solidFill><a:srgbClr val="CBD5E1"/></a:solidFill></a:rPr><a:t>Direct Browser PPTX Rendering · Zero External Services</a:t></a:r></a:p></p:txBody>
      </p:sp>
      <p:pic>
        <p:nvPicPr><p:cNvPr id="4" name="HeroImage" descr="Brand preview card"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>
        <p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>
        <p:spPr><a:xfrm><a:off x="8500000" y="2150000"/><a:ext cx="2900000" cy="1812500"/></a:xfrm><a:prstGeom prst="roundRect"/></p:spPr>
      </p:pic>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="5" name="AccentBar"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="800000" y="4700000"/><a:ext cx="10500000" cy="48000"/></a:xfrm>
          <a:prstGeom prst="rect"/>
          <a:solidFill><a:srgbClr val="38BDF8"><a:alpha val="70000"/></a:srgbClr></a:solidFill>
        </p:spPr>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:sld>`,
  );
  zip.file('ppt/slides/_rels/slide1.xml.rels', slideWithImgRel);

  // Slide 2: Shapes, transparency, rotation, grouped shape (<p:grpSp>)
  zip.file(
    'ppt/slides/slide2.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="1" name="Header"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>
        <p:txBody><a:bodyPr anchor="ctr"/><a:p><a:r><a:rPr sz="3000" b="1"><a:solidFill><a:schemeClr val="dk2"/></a:solidFill></a:rPr><a:t>Geometric Shapes, Rotation &amp; Grouping</a:t></a:r></a:p></p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="EllipseAlpha"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="700000" y="1800000"/><a:ext cx="2100000" cy="2100000"/></a:xfrm>
          <a:prstGeom prst="ellipse"/>
          <a:solidFill><a:srgbClr val="2563EB"><a:alpha val="65000"/></a:srgbClr></a:solidFill>
          <a:ln w="25400"><a:solidFill><a:srgbClr val="1E3A8A"/></a:solidFill></a:ln>
        </p:spPr>
        <p:txBody><a:bodyPr anchor="ctr"/><a:p><a:pPr algn="ctr"/><a:r><a:rPr sz="1600" b="1"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:rPr><a:t>65% Alpha</a:t></a:r></a:p></p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="3" name="RotatedDiamond"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm rot="720000"><a:off x="3300000" y="1900000"/><a:ext cx="1900000" cy="1900000"/></a:xfrm>
          <a:prstGeom prst="diamond"/>
          <a:solidFill><a:schemeClr val="accent2"/></a:solidFill>
        </p:spPr>
        <p:txBody><a:bodyPr anchor="ctr"/><a:p><a:pPr algn="ctr"/><a:r><a:rPr sz="1400" b="1"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:rPr><a:t>Rotated 12°</a:t></a:r></a:p></p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="4" name="Arrow"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="5700000" y="2350000"/><a:ext cx="2000000" cy="950000"/></a:xfrm>
          <a:prstGeom prst="rightArrow"/>
          <a:solidFill><a:schemeClr val="accent6"/></a:solidFill>
        </p:spPr>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="5" name="Star"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="8300000" y="1850000"/><a:ext cx="2000000" cy="2000000"/></a:xfrm>
          <a:prstGeom prst="star5"/>
          <a:solidFill><a:schemeClr val="accent4"/></a:solidFill>
          <a:ln w="19050"><a:solidFill><a:srgbClr val="92400E"/></a:solidFill></a:ln>
        </p:spPr>
      </p:sp>
      <p:grpSp>
        <p:grpSpPr>
          <a:xfrm>
            <a:off x="700000" y="4500000"/><a:ext cx="9600000" cy="1400000"/>
            <a:chOff x="0" y="0"/><a:chExt cx="9600000" cy="1400000"/>
          </a:xfrm>
        </p:grpSpPr>
        <p:sp>
          <p:nvSpPr><p:cNvPr id="10" name="GrpBg"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
          <p:spPr>
            <a:xfrm><a:off x="0" y="0"/><a:ext cx="9600000" cy="1400000"/></a:xfrm>
            <a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 12000"/></a:avLst></a:prstGeom>
            <a:solidFill><a:srgbClr val="F1F5F9"/></a:solidFill>
            <a:ln w="19050"><a:solidFill><a:srgbClr val="94A3B8"/></a:solidFill></a:ln>
          </p:spPr>
        </p:sp>
        <p:sp>
          <p:nvSpPr><p:cNvPr id="11" name="GrpHex"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
          <p:spPr>
            <a:xfrm><a:off x="300000" y="250000"/><a:ext cx="900000" cy="900000"/></a:xfrm>
            <a:prstGeom prst="hexagon"/>
            <a:solidFill><a:schemeClr val="accent5"/></a:solidFill>
          </p:spPr>
        </p:sp>
        <p:sp>
          <p:nvSpPr><p:cNvPr id="12" name="GrpLabel"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
          <p:spPr><a:xfrm><a:off x="1500000" y="250000"/><a:ext cx="7600000" cy="900000"/></a:xfrm><a:prstGeom prst="rect"/></p:spPr>
          <p:txBody><a:bodyPr anchor="ctr"/><a:p><a:r><a:rPr sz="1800" b="1"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill></a:rPr><a:t>Grouped Element (&lt;p:grpSp&gt;): Coordinates mapped via chOff / chExt</a:t></a:r></a:p></p:txBody>
        </p:sp>
      </p:grpSp>
    </p:spTree>
  </p:cSld>
</p:sld>`,
  );
  zip.file('ppt/slides/_rels/slide2.xml.rels', slideLayoutRel);

  // Slide 3: Cropped image + styled table with merged header + bulleted text
  zip.file(
    'ppt/slides/slide3.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:cSld>
    <p:spTree>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="1" name="Header"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>
        <p:txBody><a:bodyPr anchor="ctr"/><a:p><a:r><a:rPr sz="3000" b="1"><a:solidFill><a:schemeClr val="dk2"/></a:solidFill></a:rPr><a:t>Tables, Images &amp; Rich Typography</a:t></a:r></a:p></p:txBody>
      </p:sp>
      <p:graphicFrame>
        <a:xfrm><a:off x="700000" y="1700000"/><a:ext cx="6200000" cy="2600000"/></a:xfrm>
        <a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table">
          <a:tbl>
            <a:tblGrid><a:gridCol w="2000000"/><a:gridCol w="2100000"/><a:gridCol w="2100000"/></a:tblGrid>
            <a:tr h="600000">
              <a:tc gridSpan="3">
                <a:txBody><a:bodyPr anchor="ctr"/><a:p><a:pPr algn="ctr"/><a:r><a:rPr sz="1400" b="1"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:rPr><a:t>Merged Summary Matrix</a:t></a:r></a:p></a:txBody>
                <a:tcPr><a:solidFill><a:srgbClr val="1E3A5F"/></a:solidFill><a:lnL w="12700"><a:solidFill><a:srgbClr val="1E3A5F"/></a:solidFill></a:lnL><a:lnR w="12700"><a:solidFill><a:srgbClr val="1E3A5F"/></a:solidFill></a:lnR><a:lnT w="12700"><a:solidFill><a:srgbClr val="1E3A5F"/></a:solidFill></a:lnT><a:lnB w="12700"><a:solidFill><a:srgbClr val="1E3A5F"/></a:solidFill></a:lnB></a:tcPr>
              </a:tc>
              <a:tc hMerge="1"><a:txBody><a:bodyPr/><a:p/></a:txBody></a:tc>
              <a:tc hMerge="1"><a:txBody><a:bodyPr/><a:p/></a:txBody></a:tc>
            </a:tr>
            <a:tr h="600000">
              <a:tc><a:txBody><a:bodyPr anchor="ctr"/><a:p><a:r><a:rPr sz="1300" b="1"/><a:t>Renderer</a:t></a:r></a:p></a:txBody><a:tcPr><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:tcPr></a:tc>
              <a:tc><a:txBody><a:bodyPr anchor="ctr"/><a:p><a:r><a:rPr sz="1300" b="1"/><a:t>Zero External</a:t></a:r></a:p></a:txBody><a:tcPr><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:tcPr></a:tc>
              <a:tc><a:txBody><a:bodyPr anchor="ctr"/><a:p><a:r><a:rPr sz="1300" b="1"/><a:t>Status</a:t></a:r></a:p></a:txBody><a:tcPr><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:tcPr></a:tc>
            </a:tr>
            <a:tr h="700000">
              <a:tc><a:txBody><a:bodyPr anchor="ctr"/><a:p><a:r><a:rPr sz="1200"/><a:t>Excel OOXML</a:t></a:r></a:p></a:txBody><a:tcPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:tcPr></a:tc>
              <a:tc><a:txBody><a:bodyPr anchor="ctr"/><a:p><a:r><a:rPr sz="1200"/><a:t>Yes</a:t></a:r></a:p></a:txBody><a:tcPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:tcPr></a:tc>
              <a:tc><a:txBody><a:bodyPr anchor="ctr"/><a:p><a:r><a:rPr sz="1200" b="1"><a:solidFill><a:srgbClr val="15803D"/></a:solidFill></a:rPr><a:t>Upgraded</a:t></a:r></a:p></a:txBody><a:tcPr><a:solidFill><a:srgbClr val="DCFCE7"/></a:solidFill></a:tcPr></a:tc>
            </a:tr>
            <a:tr h="700000">
              <a:tc><a:txBody><a:bodyPr anchor="ctr"/><a:p><a:r><a:rPr sz="1200"/><a:t>PPTX Direct</a:t></a:r></a:p></a:txBody><a:tcPr><a:solidFill><a:srgbClr val="F8FAFC"/></a:solidFill></a:tcPr></a:tc>
              <a:tc><a:txBody><a:bodyPr anchor="ctr"/><a:p><a:r><a:rPr sz="1200"/><a:t>Yes</a:t></a:r></a:p></a:txBody><a:tcPr><a:solidFill><a:srgbClr val="F8FAFC"/></a:solidFill></a:tcPr></a:tc>
              <a:tc><a:txBody><a:bodyPr anchor="ctr"/><a:p><a:r><a:rPr sz="1200" b="1"><a:solidFill><a:srgbClr val="1D4ED8"/></a:solidFill></a:rPr><a:t>New v0.2.0</a:t></a:r></a:p></a:txBody><a:tcPr><a:solidFill><a:srgbClr val="DBEAFE"/></a:solidFill></a:tcPr></a:tc>
            </a:tr>
          </a:tbl>
        </a:graphicData></a:graphic>
      </p:graphicFrame>
      <p:pic>
        <p:nvPicPr><p:cNvPr id="3" name="CroppedCard"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>
        <p:blipFill><a:blip r:embed="rId2"/><a:srcRect l="10000" t="10000" r="10000" b="10000"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>
        <p:spPr><a:xfrm><a:off x="7500000" y="1700000"/><a:ext cx="3800000" cy="2400000"/></a:xfrm><a:prstGeom prst="roundRect"/><a:ln w="25400"><a:solidFill><a:srgbClr val="2563EB"/></a:solidFill></a:ln></p:spPr>
      </p:pic>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="4" name="Bullets"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="700000" y="4650000"/><a:ext cx="10600000" cy="1400000"/></a:xfrm><a:prstGeom prst="rect"/></p:spPr>
        <p:txBody><a:bodyPr/>
          <a:p><a:pPr><a:buChar char="•"/></a:pPr><a:r><a:rPr sz="1600"/><a:t>Lazy slide mounting via IntersectionObserver keeps large decks responsive.</a:t></a:r></a:p>
          <a:p><a:pPr><a:buChar char="•"/></a:pPr><a:r><a:rPr sz="1600"/><a:t>Gotenberg conversion remains optional for legacy .ppt or ultra-complex decks.</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:sld>`,
  );
  zip.file('ppt/slides/_rels/slide3.xml.rels', slideWithImgRel);

  // Slide 4: Dark theme + connectors with arrowheads & dashed strokes
  zip.file(
    'ppt/slides/slide4.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill></p:bgPr></p:bg>
    <p:spTree>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="1" name="DarkTitle"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="800000" y="600000"/><a:ext cx="10500000" cy="900000"/></a:xfrm><a:prstGeom prst="rect"/></p:spPr>
        <p:txBody><a:bodyPr/><a:p><a:r><a:rPr sz="3200" b="1"><a:solidFill><a:srgbClr val="F8FAFC"/></a:solidFill></a:rPr><a:t>Architecture Pipeline (Connectors &amp; Arrowheads)</a:t></a:r></a:p></p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Box1"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="900000" y="2500000"/><a:ext cx="2600000" cy="1400000"/></a:xfrm><a:prstGeom prst="roundRect"/><a:solidFill><a:srgbClr val="1E293B"/></a:solidFill><a:ln w="25400"><a:solidFill><a:srgbClr val="38BDF8"/></a:solidFill></a:ln></p:spPr>
        <p:txBody><a:bodyPr anchor="ctr"/><a:p><a:pPr algn="ctr"/><a:r><a:rPr sz="1800" b="1"><a:solidFill><a:srgbClr val="F8FAFC"/></a:solidFill></a:rPr><a:t>1. Detect Magic Bytes</a:t></a:r></a:p></p:txBody>
      </p:sp>
      <p:cxnSp>
        <p:nvCxnSpPr><p:cNvPr id="3" name="Arrow1"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr>
        <p:spPr><a:xfrm><a:off x="3550000" y="3190000"/><a:ext cx="1150000" cy="20000"/></a:xfrm><a:prstGeom prst="straightConnector1"/><a:ln w="38100"><a:solidFill><a:srgbClr val="38BDF8"/></a:solidFill><a:tailEnd type="triangle"/></a:ln></p:spPr>
      </p:cxnSp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="4" name="Box2"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="4750000" y="2500000"/><a:ext cx="2600000" cy="1400000"/></a:xfrm><a:prstGeom prst="roundRect"/><a:solidFill><a:srgbClr val="1E293B"/></a:solidFill><a:ln w="25400"><a:solidFill><a:srgbClr val="22C55E"/></a:solidFill></a:ln></p:spPr>
        <p:txBody><a:bodyPr anchor="ctr"/><a:p><a:pPr algn="ctr"/><a:r><a:rPr sz="1800" b="1"><a:solidFill><a:srgbClr val="F8FAFC"/></a:solidFill></a:rPr><a:t>2. Parse OOXML Tree</a:t></a:r></a:p></p:txBody>
      </p:sp>
      <p:cxnSp>
        <p:nvCxnSpPr><p:cNvPr id="5" name="Arrow2"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr>
        <p:spPr><a:xfrm><a:off x="7400000" y="3190000"/><a:ext cx="1150000" cy="20000"/></a:xfrm><a:prstGeom prst="straightConnector1"/><a:ln w="38100"><a:solidFill><a:srgbClr val="22C55E"/></a:solidFill><a:prstDash val="dash"/><a:tailEnd type="triangle"/></a:ln></p:spPr>
      </p:cxnSp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="6" name="Box3"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="8600000" y="2500000"/><a:ext cx="2600000" cy="1400000"/></a:xfrm><a:prstGeom prst="roundRect"/><a:solidFill><a:srgbClr val="2563EB"/></a:solidFill></p:spPr>
        <p:txBody><a:bodyPr anchor="ctr"/><a:p><a:pPr algn="ctr"/><a:r><a:rPr sz="1800" b="1"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:rPr><a:t>3. Render Shadow DOM</a:t></a:r></a:p></p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:sld>`,
  );
  zip.file('ppt/slides/_rels/slide4.xml.rels', slideLayoutRel);

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

// ---- 4. Minimal valid ODP archive (for CONVERSION_REQUIRED verification) ----
async function generateOdpStub() {
  const zip = new JSZip();
  zip.file('mimetype', 'application/vnd.oasis.opendocument.presentation', { compression: 'STORE' });
  zip.file(
    'content.xml',
    '<?xml version="1.0" encoding="UTF-8"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"/>',
  );
  return zip.generateAsync({ type: 'nodebuffer' });
}

export async function generateV020Fixtures(outDir) {
  writeFileSync(resolve(outDir, 'excel-styled.xlsx'), await generateExcelStyled());
  writeFileSync(resolve(outDir, 'word-layout.docx'), await generateWordLayout());
  writeFileSync(resolve(outDir, 'presentation.pptx'), await generatePresentationPptx());
  writeFileSync(resolve(outDir, 'sample.odp'), await generateOdpStub());

  // Wide & tall aspect-ratio test images with border + diagonal cross
  const markerColor = (x, y, w, h) => {
    const border = x < 8 || y < 8 || x >= w - 8 || y >= h - 8;
    if (border) return [15, 23, 42, 255];
    const diag = Math.abs(x / w - y / h) < 0.025;
    if (diag) return [239, 68, 68, 255];
    return [
      Math.round(37 + (x / w) * 180),
      Math.round(99 + (y / h) * 110),
      235,
      255,
    ];
  };
  writeFileSync(resolve(outDir, 'image-wide.png'), generatePatternPng(1200, 240, markerColor));
  writeFileSync(resolve(outDir, 'image-tall.png'), generatePatternPng(240, 1200, markerColor));
}
