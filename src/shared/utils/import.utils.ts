// Excel import — reads the same shape produced by export.utils.ts
// (Description, Amount, Type, Category, Date), wrapped around the vendored SheetJS build.
import type { NewTransaction, TransactionType } from '../../core/types/index.js';

declare const XLSX: {
  read: (data: ArrayBuffer, opts: { type: string }) => {
    SheetNames: string[];
    Sheets: Record<string, unknown>;
  };
  utils: {
    sheet_to_json: (sheet: unknown) => Record<string, unknown>[];
  };
};

export interface ImportRowError {
  row: number;
  message: string;
}

export interface ImportResult {
  valid: NewTransaction[];
  errors: ImportRowError[];
}

function normalizeType(raw: unknown): TransactionType | null {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'income') return 'income';
  if (s === 'expense') return 'expense';
  return null;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Excel's date epoch is Dec 30, 1899 — this converts its serial day-count to an ISO date. */
function excelSerialToISO(serial: number): string {
  const utcMs = Math.round((serial - 25569) * 86400 * 1000);
  const d = new Date(utcMs);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

function normalizeDate(raw: unknown): string | null {
  if (raw instanceof Date) {
    return `${raw.getFullYear()}-${pad2(raw.getMonth() + 1)}-${pad2(raw.getDate())}`;
  }
  if (typeof raw === 'number') {
    return excelSerialToISO(raw);
  }
  const s = String(raw ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  // Deliberately no loose fallback parse here: formats like "02/03/2024" are
  // ambiguous (MM/DD vs DD/MM) and would silently import on the wrong date
  // depending on the spreadsheet's locale. Reject instead of guessing.
  return null;
}

/**
 * Parses an uploaded .xlsx/.xls file into transaction rows.
 * If `forcedType` is given, every row is imported as that type and the
 * file's Type column is ignored (used on expenses.html/earnings.html,
 * which are single-type pages by design).
 */
export async function parseTransactionsFile(file: File, forcedType?: TransactionType): Promise<ImportResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  const rows = sheet ? XLSX.utils.sheet_to_json(sheet) : [];

  const valid: NewTransaction[] = [];
  const errors: ImportRowError[] = [];

  rows.forEach((row, idx) => {
    const rowNum = idx + 2; // +1 for 0-index, +1 for the header row
    const description = String(row['Description'] ?? '').trim();
    const amountRaw = row['Amount'];
    const amount = typeof amountRaw === 'number' ? amountRaw : parseFloat(String(amountRaw ?? ''));
    const type = forcedType ?? normalizeType(row['Type']);
    const category = String(row['Category'] ?? '').trim() || 'Other';
    const date = normalizeDate(row['Date']);

    if (!description) { errors.push({ row: rowNum, message: 'missing Description' }); return; }
    if (isNaN(amount)) { errors.push({ row: rowNum, message: 'missing or invalid Amount' }); return; }
    if (amount <= 0) { errors.push({ row: rowNum, message: 'Amount must be greater than 0' }); return; }
    if (amount > 999_999_999.99) { errors.push({ row: rowNum, message: 'Amount is too large' }); return; }
    if (!type) { errors.push({ row: rowNum, message: `Type must be "Income" or "Expense" (got "${String(row['Type'] ?? '')}")` }); return; }
    if (!date) { errors.push({ row: rowNum, message: `unrecognized Date value ("${String(row['Date'] ?? '')}")` }); return; }

    valid.push({
      description,
      amount,
      type,
      category: category as NewTransaction['category'],
      date,
    });
  });

  return { valid, errors };
}
