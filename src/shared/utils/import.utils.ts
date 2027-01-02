// Excel import — reads the same shape produced by export.utils.ts
// (Description, Amount, Type, Category, Date), wrapped around the vendored SheetJS build.
// User-supplied files are unpredictable (header casing/naming, currency symbols, date
// formats, extra whitespace) so parsing here is deliberately tolerant of variation —
// except where being tolerant would mean silently guessing at ambiguous data (e.g. a
// year-less date, or a slash-date that could be MM/DD or DD/MM). Those cases are
// surfaced to the caller instead of guessed at; see ambiguousDates/needsFormat below.
import type { NewTransaction, TransactionType } from '../../core/types/index.js';
import { DB_LIMITS } from '../../core/constants/db.constants.js';
import { promptModalInput, promptModalChoice } from './modal.utils.js';
import { isRealDate } from './date.utils.js';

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
  /** Rows with a numeric slash/dash date where both parts are <=12 (e.g. "03/04/2026"),
   *  so it's genuinely ambiguous whether that's MM/DD or DD/MM. Caller should ask the
   *  user once and re-call parseTransactionsFile with `dateOrder` set. */
  ambiguousDateOrder: ImportRowError[];
}

const SHORT_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export type DateOrder = 'MDY' | 'DMY';

// Column headers are matched case/whitespace/punctuation-insensitively against this
// alias list, so "amount", "Amt", " AMOUNT " etc. all resolve to the same field.
const HEADER_ALIASES: Record<'Description' | 'Amount' | 'Type' | 'Category' | 'Date', string[]> = {
  Description: ['description', 'desc', 'memo', 'note', 'notes', 'details'],
  Amount: ['amount', 'amt', 'value', 'total'],
  Type: ['type', 'transactiontype', 'txntype'],
  Category: ['category', 'cat'],
  Date: ['date', 'transactiondate', 'txndate', 'when'],
};

function normalizeHeaderText(h: string): string {
  return h.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Maps each canonical field name to whatever the file's actual header text was. */
function buildFieldMap(sampleRow: Record<string, unknown> | undefined): Partial<Record<keyof typeof HEADER_ALIASES, string>> {
  const map: Partial<Record<keyof typeof HEADER_ALIASES, string>> = {};
  if (!sampleRow) return map;
  for (const actualHeader of Object.keys(sampleRow)) {
    const normalized = normalizeHeaderText(actualHeader);
    for (const field of Object.keys(HEADER_ALIASES) as (keyof typeof HEADER_ALIASES)[]) {
      if (!map[field] && HEADER_ALIASES[field].includes(normalized)) {
        map[field] = actualHeader;
      }
    }
  }
  return map;
}

function normalizeType(raw: unknown): TransactionType | null {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'income') return 'income';
  if (s === 'expense') return 'expense';
  return null;
}

/**
 * Reads digits that may contain thousands and decimal separators in either style:
 * "1,234.56" and "1.234,56" are the same amount. A lone comma is a decimal point
 * ("12,50") unless it groups thousands ("1,250"). Returns NaN for anything else, so
 * the row is reported rather than imported with a guessed amount.
 */
function parseSeparatedNumber(s: string): number {
  if (/^(\d+\.?\d*|\.\d+)$/.test(s)) return parseFloat(s);
  // Grouped thousands, including the Indian style ("1,00,000").
  if (/^[1-9]\d{0,2}(,\d{2,3})*,\d{3}(\.\d*)?$/.test(s)) return parseFloat(s.replace(/,/g, ''));
  if (/^[1-9]\d{0,2}(\.\d{3})+,\d*$/.test(s) || /^[1-9]\d{0,2}(\.\d{3}){2,}$/.test(s)) {
    return parseFloat(s.replace(/\./g, '').replace(',', '.'));
  }
  if (/^(\d+,\d*|,\d+)$/.test(s)) return parseFloat(s.replace(',', '.'));
  return NaN;
}

/** Strips currency symbols and stray whitespace; "(12.34)" (the accounting convention
 *  for negative) becomes -12.34. Returns NaN if nothing usable. */
function normalizeAmount(raw: unknown): number {
  if (typeof raw === 'number') return raw;
  const original = String(raw ?? '').trim();
  const isParenNegative = /^\(.*\)$/.test(original);
  const stripped = original.replace(/[^0-9.,\-]/g, '');
  const isNegative = isParenNegative || stripped.startsWith('-');
  const n = parseSeparatedNumber(stripped.replace(/^-/, ''));
  return isNegative ? -n : n;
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
  const match = /^([A-Za-z]{3})\.?\s+(\d{1,2})$/.exec(s);
  if (!match) return null;
  const monthIndex = SHORT_MONTHS.indexOf(match[1].toLowerCase());
  const day = parseInt(match[2], 10);
  if (monthIndex === -1 || day < 1 || day > 31) return null;
  return { month: monthIndex, day };
}

/** "Jul 28, 2026" / "Jul 28 2026" / "28 Jul 2026" / "28 Jul, 2026" — spelled-out month
 *  makes these unambiguous regardless of which side the day is on. */
function parseFullTextDate(s: string): { year: number; month: number; day: number } | null {
  let match = /^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(s);
  if (match) {
    const monthIndex = SHORT_MONTHS.indexOf(match[1].slice(0, 3).toLowerCase());
    const day = parseInt(match[2], 10);
    const year = parseInt(match[3], 10);
    if (monthIndex !== -1 && day >= 1 && day <= 31) return { year, month: monthIndex, day };
    return null;
  }
  match = /^(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})$/.exec(s);
  if (match) {
    const day = parseInt(match[1], 10);
    const monthIndex = SHORT_MONTHS.indexOf(match[2].slice(0, 3).toLowerCase());
    const year = parseInt(match[3], 10);
    if (monthIndex !== -1 && day >= 1 && day <= 31) return { year, month: monthIndex, day };
    return null;
  }
  return null;
}

/** "03/04/2026" or "03-04-2026" — two numeric parts (1-31) + a 4-digit year. Resolves
 *  automatically whenever only one reading is possible (either part > 12); otherwise
 *  the caller needs to say which order the file uses. */
function parseNumericDate(s: string): { year: number; a: number; b: number } | null {
  const match = /^(\d{1,2})[/\-](\d{1,2})[/\-](\d{4})$/.exec(s);
  if (!match) return null;
  const a = parseInt(match[1], 10);
  const b = parseInt(match[2], 10);
  const year = parseInt(match[3], 10);
  if (a < 1 || a > 31 || b < 1 || b > 31) return null;
  return { year, a, b };
}

type DateResult =
  | { kind: 'ok'; date: string }
  | { kind: 'needsYear' }
  | { kind: 'needsDateOrder' }
  | { kind: 'invalid' };

/**
 * Every successful path funnels through here. Each branch below assembles a
 * yyyy-mm-dd string from parts it has already range-checked individually, but a
 * day that is valid on its own can still be impossible for its month — "31/04"
 * reads unambiguously as DD/MM yet April has 30 days, and a spreadsheet can hold
 * a literal "2026-02-30". Those would otherwise import as real transactions and
 * then be rejected by the backend's LocalDate as a failed request.
 */
function ok(date: string): DateResult {
  return isRealDate(date) ? { kind: 'ok', date } : { kind: 'invalid' };
}

function normalizeDate(raw: unknown, yearForShortDates?: number, dateOrder?: DateOrder): DateResult {
  if (raw instanceof Date) {
    return ok(`${raw.getFullYear()}-${pad2(raw.getMonth() + 1)}-${pad2(raw.getDate())}`);
  }
  if (typeof raw === 'number') {
    return ok(excelSerialToISO(raw));
  }
  const s = String(raw ?? '').trim();

  // ISO, optionally with a time component ("2026-07-28T00:00:00", "2026-07-28 14:30").
  const isoMatch = /^(\d{4}-\d{2}-\d{2})(?:[T ].*)?$/.exec(s);
  if (isoMatch) return ok(isoMatch[1]);

  const shortDate = parseShortDate(s);
  if (shortDate) {
    if (yearForShortDates == null) return { kind: 'needsYear' };
    return ok(`${yearForShortDates}-${pad2(shortDate.month + 1)}-${pad2(shortDate.day)}`);
  }

  const fullText = parseFullTextDate(s);
  if (fullText) return ok(`${fullText.year}-${pad2(fullText.month + 1)}-${pad2(fullText.day)}`);

  const numeric = parseNumericDate(s);
  if (numeric) {
    const { year, a, b } = numeric;
    // Unambiguous whenever only one of the two readings is a valid calendar date.
    if (a > 12 && b <= 12) return ok(`${year}-${pad2(b)}-${pad2(a)}`); // must be DD/MM
    if (b > 12 && a <= 12) return ok(`${year}-${pad2(a)}-${pad2(b)}`); // must be MM/DD
    if (a === b) return ok(`${year}-${pad2(a)}-${pad2(b)}`); // same either way
    if (a > 12 && b > 12) return { kind: 'invalid' }; // neither reading is a valid date
    if (!dateOrder) return { kind: 'needsDateOrder' };
    return dateOrder === 'MDY'
      ? ok(`${year}-${pad2(a)}-${pad2(b)}`)
      : ok(`${year}-${pad2(b)}-${pad2(a)}`);
  }

  return { kind: 'invalid' };
}

/**
 * Prompts for a single year to apply to every row whose Date has no year, re-asking
 * (with the reason) if the answer isn't a plausible year. Returns null only if the user
 * cancels — callers should treat those rows as skipped in that case, not silently guess.
 */
export async function promptYearForAmbiguousDates(count: number): Promise<number | null> {
  const currentYear = new Date().getFullYear();
  const rows = count === 1 ? 'row has' : 'rows have';
  const them = count === 1 ? 'it' : 'them';
  const ask = `${count} ${rows} a date with no year (e.g. "Jul 28"). Enter the year to use for ${them}, or Cancel to skip ${them}.`;

  let message = ask;
  let prefill = String(currentYear);
  // A typo shouldn't be indistinguishable from "skip these rows" — say what was wrong and re-ask.
  for (;;) {
    const input = await promptModalInput(message, prefill);
    if (input === null) return null;
    const text = input.trim();
    const year = parseInt(text, 10);
    if (Number.isInteger(year) && String(year) === text && year >= 1900 && year <= currentYear + 1) return year;
    message = `"${text}" isn't a year between 1900 and ${currentYear + 1}. ${ask}`;
    prefill = text;
  }
}

/**
 * Prompts once for whether ambiguous numeric dates (e.g. "03/04/2026") are Month/Day
 * or Day/Month. Returns null if the user cancels (Escape / click outside).
 */
export function promptDateOrderForAmbiguousDates(count: number, sample: string): Promise<DateOrder | null> {
  const rows = count === 1 ? 'row has' : 'rows have';
  return promptModalChoice<DateOrder>(
    `${count} ${rows} an ambiguous date like "${sample}" — it could be Month/Day/Year or Day/Month/Year. ` +
    `Which order does the file use?`,
    [
      { label: 'Month/Day/Year', value: 'MDY', primary: true },
      { label: 'Day/Month/Year', value: 'DMY' },
    ]
  );
}

/**
 * Given a first-pass parseTransactionsFile() result, prompts (as needed, at most once
 * each) for a year and/or a date order to resolve ambiguousDates/ambiguousDateOrder
 * rows, re-parses the same file with those answers applied, and folds anything the
 * user didn't resolve (cancelled, or gave an unusable answer) into `errors` so callers
 * only ever have to deal with `valid`/`errors`.
 */
export async function resolveAmbiguousImportRows(
  file: File,
  first: ImportResult,
  forcedType?: TransactionType
): Promise<ImportResult> {
  if (!first.ambiguousDates.length && !first.ambiguousDateOrder.length) return first;

  let year: number | undefined;
  let dateOrder: DateOrder | undefined;

  if (first.ambiguousDates.length) {
    const resolved = await promptYearForAmbiguousDates(first.ambiguousDates.length);
    if (resolved != null) year = resolved;
  }
  if (first.ambiguousDateOrder.length) {
    const sample = first.ambiguousDateOrder[0].message.match(/"([^"]+)"/)?.[1] ?? '';
    const resolved = await promptDateOrderForAmbiguousDates(first.ambiguousDateOrder.length, sample);
    if (resolved != null) dateOrder = resolved;
  }

  if (year == null && dateOrder == null) {
    // Nothing resolved — leave the ambiguous rows skipped, same as a hard error.
    return { ...first, errors: [...first.errors, ...first.ambiguousDates, ...first.ambiguousDateOrder], ambiguousDates: [], ambiguousDateOrder: [] };
  }

  const second = await parseTransactionsFile(file, forcedType, year, dateOrder);
  // Whichever kind wasn't resolved this round (user cancelled just that prompt) still
  // needs to be skipped rather than silently dropped.
  return {
    valid: second.valid,
    errors: [
      ...second.errors,
      ...(year == null ? first.ambiguousDates : []),
      ...(dateOrder == null ? first.ambiguousDateOrder : []),
    ],
    ambiguousDates: [],
    ambiguousDateOrder: [],
  };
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
  yearForShortDates?: number,
  dateOrder?: DateOrder
): Promise<ImportResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  const rows = sheet ? XLSX.utils.sheet_to_json(sheet) : [];
  const fieldMap = buildFieldMap(rows[0]);

  const valid: NewTransaction[] = [];
  const errors: ImportRowError[] = [];
  const ambiguousDates: ImportRowError[] = [];
  const ambiguousDateOrder: ImportRowError[] = [];

  const get = (row: Record<string, unknown>, field: keyof typeof HEADER_ALIASES): unknown =>
    row[fieldMap[field] ?? field];

  rows.forEach((row, idx) => {
    const rowNum = idx + 2; // +1 for 0-index, +1 for the header row
    const description = String(get(row, 'Description') ?? '').trim();
    const amount = normalizeAmount(get(row, 'Amount'));
    const type = forcedType ?? normalizeType(get(row, 'Type'));
    const category = String(get(row, 'Category') ?? '').trim() || 'Other';
    const rawDate = get(row, 'Date');
    const dateResult = normalizeDate(rawDate, yearForShortDates, dateOrder);

    if (!description) { errors.push({ row: rowNum, message: 'missing Description' }); return; }
    if (isNaN(amount)) { errors.push({ row: rowNum, message: 'missing or invalid Amount' }); return; }
    if (amount <= 0) { errors.push({ row: rowNum, message: 'Amount must be greater than 0' }); return; }
    if (amount > DB_LIMITS.AMOUNT_MAX) { errors.push({ row: rowNum, message: 'Amount is too large' }); return; }
    if (!type) { errors.push({ row: rowNum, message: `Type must be "Income" or "Expense" (got "${String(get(row, 'Type') ?? '')}")` }); return; }
    // Length is bounded by the column, not by taste: a spreadsheet cell longer than
    // the VARCHAR would otherwise be accepted here and fail at the database, which
    // reaches the user as a failed import with a 500 rather than a named bad row.
    if (description.length > DB_LIMITS.DESCRIPTION_MAX) { errors.push({ row: rowNum, message: `Description is longer than ${DB_LIMITS.DESCRIPTION_MAX} characters` }); return; }
    if (category.length > DB_LIMITS.CATEGORY_MAX) { errors.push({ row: rowNum, message: `Category is longer than ${DB_LIMITS.CATEGORY_MAX} characters` }); return; }
    if (dateResult.kind === 'needsYear') { ambiguousDates.push({ row: rowNum, message: `"${String(rawDate ?? '')}" has no year` }); return; }
    if (dateResult.kind === 'needsDateOrder') { ambiguousDateOrder.push({ row: rowNum, message: `"${String(rawDate ?? '')}" could be MM/DD or DD/MM` }); return; }
    if (dateResult.kind === 'invalid') { errors.push({ row: rowNum, message: `unrecognized Date value ("${String(rawDate ?? '')}")` }); return; }

    valid.push({
      description,
      amount,
      type,
      category,
      date: dateResult.date,
    });
  });

  return { valid, errors, ambiguousDates, ambiguousDateOrder };
}
