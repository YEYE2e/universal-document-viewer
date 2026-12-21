import * as XLSX from '@e965/xlsx';
import {
  parseXlsxVisualData,
  type SheetVisualData,
} from '../renderers/spreadsheet/ooxml-xlsx.js';

export interface ParsedMerge {
  s: { r: number; c: number };
  e: { r: number; c: number };
}

export interface ParsedSheet {
  name: string;
  rows: string[][];
  merges: ParsedMerge[];
  columnCount: number;
  rowCount: number;
  visual?: SheetVisualData;
}

export interface ParseRequest {
  id: number;
  bytes: ArrayBuffer;
  format: 'xlsx' | 'xls' | 'csv';
}

export interface ParseResponse {
  id: number;
  sheets?: ParsedSheet[];
  error?: string;
}

export async function parseWorkbookBytes(
  bytes: Uint8Array,
  format: 'xlsx' | 'xls' | 'csv',
): Promise<ParsedSheet[]> {
  const visualPromise =
    format === 'xlsx'
      ? parseXlsxVisualData(bytes).catch(() => new Map<string, SheetVisualData>())
      : Promise.resolve(new Map<string, SheetVisualData>());

  const workbook = XLSX.read(bytes, {
    type: 'array',
    cellFormula: false, // Never evaluate formulas
    bookVBA: false, // Never parse or run macros
    cellHTML: false, // Never generate HTML strings
    cellDates: true,
    raw: false,
    ...(format === 'csv' ? { codepage: 65001 } : {}),
  });

  const visualMap = await visualPromise;
  const sheets: ParsedSheet[] = [];

  for (const name of workbook.SheetNames) {
    const ws = workbook.Sheets[name];
    if (!ws) continue;

    const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
      blankrows: true,
      raw: false,
    });

    let maxCols = 0;
    const rows: string[][] = matrix.map((row) => {
      const arr = Array.isArray(row) ? row : [];
      if (arr.length > maxCols) maxCols = arr.length;
      return arr.map((cell) => {
        if (cell === null || cell === undefined) return '';
        if (cell instanceof Date) return cell.toISOString().slice(0, 10);
        return String(cell);
      });
    });

    const merges: ParsedMerge[] = Array.isArray(ws['!merges'])
      ? ws['!merges'].map((m) => ({
          s: { r: m.s.r, c: m.s.c },
          e: { r: m.e.r, c: m.e.c },
        }))
      : [];

    const visual = visualMap.get(name);
    // Ensure hidden/styled columns or rows beyond data bounds are still considered
    let visualMaxCol = maxCols;
    let visualMaxRow = rows.length;
    if (visual) {
      for (const img of visual.images) {
        if (img.leftPx + img.widthPx > 0 && visualMaxCol < 4) visualMaxCol = 4;
      }
      if (visual.hiddenRows.length > 0) {
        const maxH = Math.max(...visual.hiddenRows) + 1;
        if (maxH > visualMaxRow) visualMaxRow = maxH;
      }
    }

    sheets.push({
      name,
      rows,
      merges,
      columnCount: Math.max(visualMaxCol, 1),
      rowCount: visualMaxRow,
      ...(visual ? { visual } : {}),
    });
  }

  return sheets;
}

// Worker listener when executed inside a Web Worker context
if (typeof self !== 'undefined' && typeof (self as unknown as Worker).postMessage === 'function') {
  self.addEventListener('message', (event: MessageEvent<ParseRequest>) => {
    const { id, bytes, format } = event.data;
    void parseWorkbookBytes(new Uint8Array(bytes), format)
      .then((sheets) => {
        const response: ParseResponse = { id, sheets };
        (self as unknown as DedicatedWorkerGlobalScope).postMessage(response);
      })
      .catch((error: unknown) => {
        const response: ParseResponse = {
          id,
          error: error instanceof Error ? error.message : 'Failed to parse spreadsheet.',
        };
        (self as unknown as DedicatedWorkerGlobalScope).postMessage(response);
      });
  });
}
