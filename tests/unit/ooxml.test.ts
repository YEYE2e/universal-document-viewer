import { describe, expect, it } from 'vitest';
import { getRelsPathForPart, parseRelationships, resolveOoxmlPath } from '../../src/ooxml/rels.js';
import {
  applyExcelTint,
  EXCEL_INDEXED_COLORS,
  parseThemeXml,
  resolveDrawingColor,
  resolveSpreadsheetColor,
} from '../../src/ooxml/theme-colors.js';
import { angleToDeg, emuToPx, excelColWidthToPx, twipsToPx } from '../../src/ooxml/units.js';
import { attr, child, descendants, parseXml, textOf } from '../../src/ooxml/xml-parser.js';

describe('ooxml xml-parser', () => {
  it('parses namespaced XML, attributes, entities, comments, and CDATA', () => {
    const xml = `<?xml version="1.0"?>
      <!-- comment -->
      <p:root xmlns:p="urn:p"><a:item id="1" label="A &amp; B &lt;ok&gt;"><a:t><![CDATA[raw <text>]]></a:t></a:item></p:root>`;
    const doc = parseXml(xml);
    expect(doc.localName).toBe('root');
    const item = child(doc, 'item');
    expect(attr(item, 'id')).toBe('1');
    expect(attr(item, 'label')).toBe('A & B <ok>');
    expect(textOf(descendants(doc, 't')[0])).toBe('raw <text>');
  });
});

describe('ooxml units', () => {
  it('converts EMU, twips, angles, and Excel column widths accurately', () => {
    expect(emuToPx(914400)).toBeCloseTo(96, 3);
    expect(twipsToPx(1440)).toBeCloseTo(96, 3);
    expect(angleToDeg(5400000)).toBeCloseTo(90, 3);
    expect(excelColWidthToPx(0)).toBe(0);
    expect(excelColWidthToPx(10)).toBe(82);
  });
});

describe('ooxml theme-colors', () => {
  it('resolves theme, indexed, and tinted Excel colors', () => {
    const theme = parseThemeXml(`
      <a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
        <a:themeElements>
          <a:clrScheme name="Test">
            <a:dk1><a:srgbClr val="111827"/></a:dk1>
            <a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>
            <a:accent1><a:srgbClr val="2563EB"/></a:accent1>
          </a:clrScheme>
          <a:fontScheme>
            <a:majorFont><a:latin typeface="Segoe UI"/></a:majorFont>
            <a:minorFont><a:latin typeface="Inter"/></a:minorFont>
          </a:fontScheme>
        </a:themeElements>
      </a:theme>
    `);
    expect(theme.majorFont).toBe('Segoe UI');
    expect(theme.minorFont).toBe('Inter');
    expect(EXCEL_INDEXED_COLORS.length).toBeGreaterThanOrEqual(64);

    const nodeTheme = parseXml('<color theme="4"/>');
    expect(resolveSpreadsheetColor(nodeTheme, theme)).toBe('#2563EB');

    const nodeIdx = parseXml('<color indexed="42"/>');
    expect(resolveSpreadsheetColor(nodeIdx, theme)).toBe('#CCFFCC');

    const tinted = applyExcelTint('2563EB', 0.8);
    expect(tinted).not.toBe('#2563EB');
    expect(tinted).toMatch(/^#[0-9A-F]{6}$/);

    const drawNode = parseXml('<a:solidFill><a:schemeClr val="accent1"><a:alpha val="50000"/></a:schemeClr></a:solidFill>');
    expect(resolveDrawingColor(drawNode, theme)).toContain('rgba(');
  });
});

describe('ooxml rels', () => {
  it('resolves relative OOXML part paths and relationship maps', () => {
    expect(getRelsPathForPart('xl/worksheets/sheet1.xml')).toBe('xl/worksheets/_rels/sheet1.xml.rels');
    expect(resolveOoxmlPath('xl/worksheets/sheet1.xml', '../drawings/drawing1.xml')).toBe('xl/drawings/drawing1.xml');
    expect(resolveOoxmlPath('ppt/slides/slide1.xml', '/ppt/media/img.png')).toBe('ppt/media/img.png');
    const rels = parseRelationships(
      '<Relationships><Relationship Id="rId1" Type="urn:t" Target="../media/a.png"/></Relationships>',
    );
    expect(rels.get('rId1')?.target).toBe('../media/a.png');
  });
});
