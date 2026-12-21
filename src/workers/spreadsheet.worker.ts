import * as XLSX from '@e965/xlsx';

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

export function parseWorkbookBytes(
  bytes: Uint8Array,
  format: 'xlsx' | 'xls' | 'csv',
): ParsedSheet[] {
  const workbook = XLSX.read(bytes, {
    type: 'array',
    cellFormula: false, // Never evaluate formulas
    bookVBA: false, // Never parse or run macros
    cellHTML: false, // Never generate HTML strings
    cellDates: true,
    raw: false,
    ...(format === 'csv' ? { codepage: 65001 } : {}),
  });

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

    sheets.push({
      name,
      rows,
      merges,
      columnCount: Math.max(maxCols, 1),
      rowCount: rows.length,
    });
  }

  return sheets;
}

// Worker listener when executed inside a Web Worker context
if (typeof self !== 'undefined' && typeof (self as unknown as Worker).postMessage === 'function') {
  self.addEventListener('message', (event: MessageEvent<ParseRequest>) => {
    const { id, bytes, format } = event.data;
    try {
      const sheets = parseWorkbookBytes(new Uint8Array(bytes), format);
      const response: ParseResponse = { id, sheets };
      (self as unknown as DedicatedWorkerGlobalScope).postMessage(response);
    } catch (error) {
      const response: ParseResponse = {
        id,
        error: error instanceof Error ? error.message : 'Failed to parse spreadsheet.',
      };
      (self as unknown as DedicatedWorkerGlobalScope).postMessage(response);
    }
  });
}
