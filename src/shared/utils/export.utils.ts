// Excel export helper — wraps the locally vendored SheetJS build (vendor/xlsx.mini.min.js).
// Loaded globally as `XLSX` via a <script> tag in each HTML page (CSP: script-src 'self',
// so this is a self-hosted vendor file rather than a CDN import).
import type { Transaction } from '../../core/types/index.js';

declare const XLSX: {
  utils: {
    json_to_sheet: (rows: Record<string, unknown>[]) => unknown;
    book_new: () => unknown;
    book_append_sheet: (wb: unknown, ws: unknown, name: string) => void;
  };
  writeFile: (wb: unknown, filename: string) => void;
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

function download(rows: Record<string, unknown>[], sheetName: string, filename: string): void {
  const ws = XLSX.utils.json_to_sheet(sanitizeRows(rows));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportTransactionsToExcel(txs: Transaction[], filename: string): void {
  const rows = txs.map(tx => ({
    Description: tx.description,
    Amount: tx.amount,
    Type: tx.type === 'income' ? 'Income' : 'Expense',
    Category: tx.category ?? '',
    Date: tx.date, // ISO yyyy-mm-dd — kept machine-parseable so Import can round-trip it.
  }));
  download(rows, 'Transactions', filename);
}

export function exportRowsToExcel(
  rows: Record<string, unknown>[],
  sheetName: string,
  filename: string,
): void {
  download(rows, sheetName, filename);
}
