// Excel export helper — wraps the locally vendored SheetJS-with-styles build
// (vendor/xlsx-js-style.min.js, Apache-2.0). Loaded globally as `XLSX` via a <script>
// tag in each HTML page (CSP: script-src 'self', so this is self-hosted rather than a
// CDN import). Swapped in from the plain community `xlsx` build specifically because
// that build silently drops any cell style (fill color, etc.) on write — verified by
// inspecting the actual .xlsx output, not assumed.
import type { Transaction } from '../../core/types/index.js';

interface CellStyle {
  fill: { patternType: 'solid'; fgColor: { rgb: string } };
}

interface CellRef { r: number; c: number }
interface CellRange { s: CellRef; e: CellRef }

declare const XLSX: {
  utils: {
    json_to_sheet: (rows: Record<string, unknown>[], opts?: { dateNF?: string }) => Record<string, { s?: CellStyle } | undefined> & { '!ref'?: string };
    book_new: () => unknown;
    book_append_sheet: (wb: unknown, ws: unknown, name: string) => void;
    decode_range: (ref: string) => CellRange;
    encode_cell: (cell: CellRef) => string;
  };
  writeFile: (wb: unknown, filename: string, opts?: { cellStyles?: boolean }) => void;
};

// Light background tint per transaction type, applied to every cell in a row.
const ROW_FILL: Record<Transaction['type'], string> = {
  expense: 'FFCCCC', // light red
  income: 'CCFFCC',  // light green
};

// Neutralize CSV/XLSX formula injection: a string cell starting with =, +, -, or @
// is interpreted as a formula by Excel/LibreOffice/Sheets on open. Prefixing with an
// apostrophe forces it to be read as plain text.
function sanitizeCell(value: unknown): unknown {
  if (typeof value === 'string' && /^[=+\-@]/.test(value)) {
    return `'${value}`;
  }
  return value;
}

function sanitizeRows(rows: Record<string, unknown>[]): Record<string, unknown>[] {
  return rows.map(row => {
    const safe: Record<string, unknown> = {};
    for (const key of Object.keys(row)) {
      safe[key] = sanitizeCell(row[key]);
    }
    return safe;
  });
}

/** Tints every cell in each data row per `rowFills[i]` (1:1 with the row's position,
 *  skipping the header row). Entries left `undefined` are untouched. */
function applyRowFills(
  ws: ReturnType<typeof XLSX.utils.json_to_sheet>,
  rowFills: (string | undefined)[],
): void {
  if (!ws['!ref']) return;
  const range = XLSX.utils.decode_range(ws['!ref']);
  for (let i = 0; i < rowFills.length; i++) {
    const rgb = rowFills[i];
    if (!rgb) continue;
    const sheetRow = range.s.r + 1 + i; // +1: row 0 is the header
    for (let c = range.s.c; c <= range.e.c; c++) {
      const addr = XLSX.utils.encode_cell({ r: sheetRow, c });
      const cell = ws[addr];
      if (cell) cell.s = { fill: { patternType: 'solid', fgColor: { rgb } } };
    }
  }
}

function download(
  rows: Record<string, unknown>[],
  sheetName: string,
  filename: string,
  rowFills?: (string | undefined)[],
): void {
  // dateNF only affects actual Date-instance values (see exportTransactionsToExcel) — a
  // real date-typed cell displayed as yyyy-mm-dd, not a plain string. That matters
  // because a text cell like "2026-07-28" can get silently reformatted (e.g. to "Jul 28",
  // Bug #24) if the file is later opened and resaved in Excel; a genuine date cell can't.
  const ws = XLSX.utils.json_to_sheet(sanitizeRows(rows), { dateNF: 'yyyy-mm-dd' });
  if (rowFills) applyRowFills(ws, rowFills);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`, { cellStyles: true });
}

export function exportTransactionsToExcel(txs: Transaction[], filename: string): void {
  const rows = txs.map(tx => ({
    Description: tx.description,
    Amount: tx.amount,
    Type: tx.type === 'income' ? 'Income' : 'Expense',
    Category: tx.category ?? '',
    // A real Date object, not the raw ISO string — see the comment in download().
    Date: new Date(`${tx.date}T00:00:00`),
  }));
  download(rows, 'Transactions', filename, txs.map(tx => ROW_FILL[tx.type]));
}

export function exportRowsToExcel(
  rows: Record<string, unknown>[],
  sheetName: string,
  filename: string,
): void {
  download(rows, sheetName, filename);
}
