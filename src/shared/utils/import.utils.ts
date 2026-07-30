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
  /** Rows whose Date was a valid month+day but had no year (e.g. "Jul 28" — the
   *  old formatDateShort() export format, from before Bug #15). Not put in
   *  `errors`: the caller should ask the user which year to apply, then re-call
   *  parseTransactionsFile with `yearForShortDates` set. */
  ambiguousDates: ImportRowError[];
}

const SHORT_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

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

/** Matches formatDateShort()'s output, e.g. "Jul 28" — month abbreviation + day, no year. */
function parseShortDate(s: string): { month: number; day: number } | null {
  const match = /^([A-Za-z]{3})\s+(\d{1,2})$/.exec(s);
  if (!match) return null;
  const monthIndex = SHORT_MONTHS.indexOf(match[1].toLowerCase());
  const day = parseInt(match[2], 10);
  if (monthIndex === -1 || day < 1 || day > 31) return null;
  return { month: monthIndex, day };
}

type DateResult =
  | { kind: 'ok'; date: string }
  | { kind: 'needsYear' }
  | { kind: 'invalid' };

function normalizeDate(raw: unknown, yearForShortDates?: number): DateResult {
  if (raw instanceof Date) {
    return { kind: 'ok', date: `${raw.getFullYear()}-${pad2(raw.getMonth() + 1)}-${pad2(raw.getDate())}` };
  }
  if (typeof raw === 'number') {
    return { kind: 'ok', date: excelSerialToISO(raw) };
  }
  const s = String(raw ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return { kind: 'ok', date: s };

  const shortDate = parseShortDate(s);
  if (shortDate) {
    if (yearForShortDates == null) return { kind: 'needsYear' };
    return { kind: 'ok', date: `${yearForShortDates}-${pad2(shortDate.month + 1)}-${pad2(shortDate.day)}` };
  }

  // Deliberately no loose fallback parse here: formats like "02/03/2024" are
  // ambiguous (MM/DD vs DD/MM) and would silently import on the wrong date
  // depending on the spreadsheet's locale. Reject instead of guessing.
  return { kind: 'invalid' };
}

/**
 * Prompts once for a single year to apply to every row whose Date has no year.
 * Returns null if the user cancels or enters something that isn't a plausible year —
 * callers should treat those rows as skipped in that case, not silently guess.
 */
export function promptYearForAmbiguousDates(count: number): number | null {
  const currentYear = new Date().getFullYear();
  const rows = count === 1 ? 'row has' : 'rows have';
  const them = count === 1 ? 'it' : 'them';
  const input = window.prompt(
    `${count} ${rows} a date with no year (e.g. "Jul 28"). Enter the year to use for ${them}, or Cancel to skip ${them}.`,
    String(currentYear)
  );
  if (input === null) return null;
  const year = parseInt(input.trim(), 10);
  if (!Number.isInteger(year) || String(year) !== input.trim() || year < 1900 || year > currentYear + 1) return null;
  return year;
}

/**
 * Parses an uploaded .xlsx/.xls file into transaction rows.
 * If `forcedType` is given, every row is imported as that type and the
 * file's Type column is ignored (used on expenses.html/earnings.html,
 * which are single-type pages by design).
 */
export async function parseTransactionsFile(
  file: File,
  forcedType?: TransactionType,
  yearForShortDates?: number
): Promise<ImportResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  const rows = sheet ? XLSX.utils.sheet_to_json(sheet) : [];

  const valid: NewTransaction[] = [];
  const errors: ImportRowError[] = [];
  const ambiguousDates: ImportRowError[] = [];

  rows.forEach((row, idx) => {
    const rowNum = idx + 2; // +1 for 0-index, +1 for the header row
    const description = String(row['Description'] ?? '').trim();
    const amountRaw = row['Amount'];
    const amount = typeof amountRaw === 'number' ? amountRaw : parseFloat(String(amountRaw ?? ''));
    const type = forcedType ?? normalizeType(row['Type']);
    const category = String(row['Category'] ?? '').trim() || 'Other';
    const dateResult = normalizeDate(row['Date'], yearForShortDates);

    if (!description) { errors.push({ row: rowNum, message: 'missing Description' }); return; }
    if (isNaN(amount)) { errors.push({ row: rowNum, message: 'missing or invalid Amount' }); return; }
    if (amount <= 0) { errors.push({ row: rowNum, message: 'Amount must be greater than 0' }); return; }
    if (amount > 999_999_999.99) { errors.push({ row: rowNum, message: 'Amount is too large' }); return; }
    if (!type) { errors.push({ row: rowNum, message: `Type must be "Income" or "Expense" (got "${String(row['Type'] ?? '')}")` }); return; }
    if (dateResult.kind === 'needsYear') { ambiguousDates.push({ row: rowNum, message: `"${String(row['Date'] ?? '')}" has no year` }); return; }
    if (dateResult.kind === 'invalid') { errors.push({ row: rowNum, message: `unrecognized Date value ("${String(row['Date'] ?? '')}")` }); return; }

    valid.push({
      description,
      amount,
      type,
      category: category as NewTransaction['category'],
      date: dateResult.date,
    });
  });

  return { valid, errors, ambiguousDates };
}
