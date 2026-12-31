// Turns the text of a credit card statement into transactions.
//
// Pure functions with no DOM and no PDF library, so the rules can be tested directly.
// There is no standard statement layout, so nothing here is specific to one bank: a
// transaction is any line that starts with a date, has some words, and has an amount.
// Whatever can't be worked out for certain (the year, MM/DD against DD/MM) is reported
// back for the caller to ask about, the same contract as import.utils.ts.
import { isRealDate } from '../utils/date.utils.js';

/** One run of text as the PDF positions it. `y` grows upwards, as in PDF space. */
export interface TextItem {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  page: number;
}

/** Text separated from its neighbours by a gap wide enough to be a column break. */
export interface Cell {
  text: string;
  x: number;
  right: number;
}

export type DateOrder = 'MDY' | 'DMY';

/** `payment` is money sent to the card; `refund` is any other credit. */
export type RowKind = 'charge' | 'refund' | 'payment';

export interface StatementRow {
  date: string;
  description: string;
  /** Always positive; `kind` carries the direction. */
  amount: number;
  kind: RowKind;
  /** The spending category printed on the statement, for banks that print one. */
  printedCategory?: string;
}

export interface ParseOptions {
  /** yyyy-mm-dd. Stops a far-off date (an offer's expiry) being read as the closing date. */
  today: string;
  /** Year for dates printed without one, when the statement doesn't show it anywhere. */
  year?: number;
  dateOrder?: DateOrder;
}

export type ParseResult =
  /** `unread`: lines that start with a date but couldn't be read as a transaction. */
  | { kind: 'ok'; rows: StatementRow[]; printedTotals: number[]; unread: string[] }
  | { kind: 'empty' }
  | { kind: 'bankAccount' }
  | { kind: 'needsYear'; count: number }
  | { kind: 'needsDateOrder'; count: number; sample: string };

// ── Layout: positioned text → lines of cells ─────────────────────

export function linesFromItems(items: TextItem[]): Cell[][] {
  const words = items.flatMap(splitWideSpaces).filter(i => i.text.trim() !== '');
  words.sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x);

  const rows: TextItem[][] = [];
  for (const word of words) {
    const row = rows[rows.length - 1];
    const first = row?.[0];
    if (first && first.page === word.page && first.y - word.y <= Math.max(first.height, word.height) * 0.35) {
      row.push(word);
    } else {
      rows.push([word]);
    }
  }
  return rows.map(toCells);
}

/** Some PDFs pad columns with spaces inside one string; estimate where each part sits. */
function splitWideSpaces(item: TextItem): TextItem[] {
  if (!/\S\s{3,}\S/.test(item.text)) return [item];
  const perChar = item.width / item.text.length;
  const parts: TextItem[] = [];
  for (const m of item.text.matchAll(/\S+(?:\s{1,2}\S+)*/g)) {
    parts.push({ ...item, text: m[0], x: item.x + m.index * perChar, width: m[0].length * perChar });
  }
  return parts;
}

function toCells(row: TextItem[]): Cell[] {
  row.sort((a, b) => a.x - b.x);
  const cells: Cell[] = [];
  for (const item of row) {
    const text = item.text.replace(/\s+/g, ' ');
    const last = cells[cells.length - 1];
    const gap = last ? item.x - last.right : 0;
    // A currency sign or minus is often set apart from its number to line the column up,
    // and "CR" often trails it.
    const belongs = last && (/^[-−–]?\s*\$$/.test(last.text.trim()) || /^(CR|DR|[-−–])$/i.test(text.trim()));
    if (last && (gap < item.height * 0.6 || belongs)) {
      last.text += (gap > item.height * 0.15 || belongs ? ' ' : '') + text;
      last.right = Math.max(last.right, item.x + item.width);
    } else {
      cells.push({ text, x: item.x, right: item.x + item.width });
    }
  }
  return cells.map(c => ({ ...c, text: c.text.replace(/\s+/g, ' ').trim() }));
}

// ── Dates ────────────────────────────────────────────────────────

// English, plus French for statements from Quebec. Accents are stripped before matching.
const MONTH_NAMES: string[][] = [
  ['january', 'janvier', 'janv', 'jan'], ['february', 'fevrier', 'fevr', 'fev', 'feb'],
  ['march', 'mars', 'mar'], ['april', 'avril', 'avr', 'apr'], ['may', 'mai'],
  ['june', 'juin', 'jun'], ['july', 'juillet', 'juil', 'jul'], ['august', 'aout', 'aug'],
  ['september', 'septembre', 'sept', 'sep'], ['october', 'octobre', 'oct'],
  ['november', 'novembre', 'nov'], ['december', 'decembre', 'dec'],
];
const MONTH = `(${MONTH_NAMES.flat().join('|')})(?![a-z])\\.?`;
const ISO_DATE = /^(\d{4})[-/](\d{2})[-/](\d{2})(?!\d)/;
const MONTH_DAY = new RegExp(`^${MONTH}\\s*(\\d{1,2})(?![\\d.,]\\d)(?:,?\\s+(20\\d{2})(?!\\d))?`);
const DAY_MONTH = new RegExp(`^(\\d{1,2})[\\s-]*${MONTH}(?:[,\\s-]+(20\\d{2})(?!\\d)|-(\\d{2})(?!\\d))?`);
const NUMERIC_DATE = /^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}|\d{2}))?(?![\d/.-])/;

type RawDate =
  | { kind: 'known'; year?: number; month: number; day: number }
  | { kind: 'numeric'; year?: number; a: number; b: number };

function fold(s: string): string {
  // Unlike normalize() on the whole string, this keeps length and so keeps offsets valid.
  return Array.from(s, c => c.normalize('NFD')[0].toLowerCase()[0]).join('');
}

function monthNumber(name: string): number {
  return MONTH_NAMES.findIndex(names => names.includes(name)) + 1;
}

function fullYear(y: string | undefined): number | undefined {
  if (!y) return undefined;
  return y.length === 2 ? 2000 + Number(y) : Number(y);
}

/** Reads a date at the very start of already-folded text. */
function dateAtStart(s: string): { date: RawDate; length: number } | null {
  let m = ISO_DATE.exec(s);
  if (m) return { date: { kind: 'known', year: +m[1], month: +m[2], day: +m[3] }, length: m[0].length };
  m = MONTH_DAY.exec(s);
  if (m) return { date: { kind: 'known', year: fullYear(m[3]), month: monthNumber(m[1]), day: +m[2] }, length: m[0].length };
  m = DAY_MONTH.exec(s);
  if (m) return { date: { kind: 'known', year: fullYear(m[3] ?? m[4]), month: monthNumber(m[2]), day: +m[1] }, length: m[0].length };
  m = NUMERIC_DATE.exec(s);
  if (m && +m[1] >= 1 && +m[1] <= 31 && +m[2] >= 1 && +m[2] <= 31) {
    return { date: { kind: 'numeric', year: fullYear(m[3]), a: +m[1], b: +m[2] }, length: m[0].length };
  }
  return null;
}

function iso(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function daysBetween(a: string, b: string): number {
  return (Date.parse(b) - Date.parse(a)) / 86_400_000;
}

function monthDay(raw: RawDate, order: DateOrder): [number, number] {
  if (raw.kind === 'known') return [raw.month, raw.day];
  return order === 'MDY' ? [raw.a, raw.b] : [raw.b, raw.a];
}

/**
 * The latest day a transaction on this statement could fall on. Prefers a line that names
 * the statement date or period; otherwise takes the latest full date printed. That may be
 * the payment due date, which is harmless: it's only used to pick a year, and nothing on a
 * statement is eleven months old.
 */
function findLatestDate(lines: Cell[][], order: DateOrder, today: string): string | null {
  const labelled: string[] = [];
  const all: string[] = [];
  const limit = addDays(today, 45);
  for (const line of lines) {
    const text = fold(line.map(c => c.text).join(' '));
    for (let i = 0; i < text.length; i++) {
      if (i > 0 && /[a-z0-9]/.test(text[i - 1])) continue;
      const found = dateAtStart(text.slice(i));
      if (!found) continue;
      i += found.length - 1;
      if (!found.date.year) continue;
      const [m, d] = monthDay(found.date, order);
      const date = iso(found.date.year, m, d);
      if (!isRealDate(date) || date > limit) continue;
      all.push(date);
      if (/statement|closing|billing|period|cycle|releve/.test(text) && !/\bdue\b|echeance/.test(text)) labelled.push(date);
    }
  }
  return (labelled.length ? labelled : all).sort().pop() ?? null;
}

// ── Amounts ──────────────────────────────────────────────────────

const NUMBER = String.raw`(?:\d{1,3}(?:[, ]\d{3})+|\d+)\.\d{2}|(?:\d{1,3}(?:[. ]\d{3})+|\d+),\d{2}`;
const AMOUNT = String.raw`[-−–+(]?\s?(?:CA|C|US)?\$?\s?[-−–]?(?:${NUMBER})(?!\d)\s?\$?\)?(?:\s?(?:CR|DR|[-−–]))?`;
const WHOLE_AMOUNT = new RegExp(`^${AMOUNT}$`, 'i');
const TRAILING_AMOUNT = new RegExp(`\\s(${AMOUNT})$`, 'i');

function amountValue(text: string): number {
  const digits = /[\d., ]*\d/.exec(text)![0].replace(/ /g, '');
  const n = Number(digits.slice(0, -3).replace(/[.,]/g, '') + '.' + digits.slice(-2));
  return /[-−–(]|CR$/i.test(text) ? -n : n;
}

// ── Lines → transactions ─────────────────────────────────────────

const NOT_A_TRANSACTION = /^(sub-?)?total\b|\b(previous|opening|closing|new|current|outstanding|statement)( statement| account)? balance\b|\bminimum payment\b|\bpayment due\b|\bcredit limit\b|\bavailable credit\b|\bsolde (precedent|anterieur)\b/;
const CREDIT_HEADING = /^(your )?(payments?|credits|returns)( received)?(,? (and|&) (other )?(credits|payments|returns|refunds))?( ?\(?\$\)?)?$/;
const CHARGE_HEADING = /^(your )?(new )?(purchases?|charges|transactions?|fees|interest|cash advances?)\b/;
const PAYMENT_WORDS = /\b(payment|paiement|autopay|thank you|merci)\b/;
const PAYMENT_CONFIRMED = /\b(payment|paiement)\b.*\b(thank you|merci|received|recu)\b|\bautopay\b/;
const PRINTED_TOTAL = /^(total )?(of )?(new |your )?(purchases|charges|achats)\b/;
const BANK_ACCOUNT = /\bwithdrawals?\b.*\bdeposits?\b|\bdeposits?\b.*\bwithdrawals?\b|deducted from your account/;

// CIBC prints its own category in a column between the merchant and the amount.
const PRINTED_CATEGORIES: Record<string, string> = {
  'retail and grocery': 'Food',
  'restaurants': 'Food',
  'transportation': 'Transport',
  'home and office improvement': 'Housing',
  'hotel, entertainment and recreation': 'Entertainment',
  'health and education': 'Health',
  'professional and financial services': 'Other',
  'personal and household expenses': 'Other',
  'foreign currency transactions': 'Other',
};

interface Candidate {
  date: RawDate;
  dateText: string;
  words: Cell[];
  amounts: { value: number; right: number; cell: number }[];
  inCredits: boolean;
}

/** Drops a row number or reference printed before the date: "004 Jul. 12" → "Jul. 12". */
function withoutReference(text: string): string {
  if (dateAtStart(fold(text))) return text;
  const rest = text.replace(/^\d+\s+/, '');
  return dateAtStart(fold(rest)) ? rest : text;
}

/** The first run of cells on a line that reads as date(s), then words, then an amount. */
function readLine(line: Cell[], inCredits: boolean): Candidate | null {
  for (let start = 0; start < line.length; start++) {
    const rest = line.slice(start).map(c => ({ ...c }));
    rest[0].text = withoutReference(rest[0].text);
    const found = dateAtStart(fold(rest[0].text));
    if (!found) continue;

    const dateText = rest[0].text.slice(0, found.length);
    const drop = (n: number): void => {
      rest[0].text = rest[0].text.slice(n).replace(/^[\s*]+/, '');
      if (!rest[0].text) rest.shift();
    };
    drop(found.length);
    // A second date is the day it was posted. The first, when it happened, is the one kept.
    const posted = rest.length ? dateAtStart(fold(rest[0].text)) : null;
    if (posted) drop(posted.length);

    const amounts: Candidate['amounts'] = [];
    const words: Cell[] = [];
    rest.forEach((cell) => {
      const at = words.length;
      if (WHOLE_AMOUNT.test(cell.text)) {
        amounts.push({ value: amountValue(cell.text), right: cell.right, cell: at });
        return;
      }
      const tail = TRAILING_AMOUNT.exec(cell.text);
      if (tail) {
        words.push({ ...cell, text: cell.text.slice(0, tail.index).trim() });
        amounts.push({ value: amountValue(tail[1]), right: cell.right, cell: at + 1 });
      } else {
        words.push(cell);
      }
    });
    if (!amounts.length || amounts[amounts.length - 1].cell === 0 || !/[a-z]/i.test(words[0]?.text ?? '')) continue;
    return { date: found.date, dateText, words, amounts, inCredits };
  }
  return null;
}

/** A line that opens with a transaction's date and posting date, or a date and an amount. */
function looksDated(line: Cell[]): boolean {
  const text = fold(withoutReference(line.map(c => c.text).join(' ')));
  const first = dateAtStart(text);
  if (!first) return false;
  const rest = text.slice(first.length).trim();
  return /[a-z]{3}/.test(rest) && (dateAtStart(rest) !== null || line.some(c => WHOLE_AMOUNT.test(c.text)));
}

/**
 * Finds the right edge the amount column lines up on. A purchase in another currency can
 * have two amounts on its line, and some layouts print a summary box beside the
 * transactions, so "the last number on the line" is not reliable.
 */
function amountColumn(candidates: Candidate[]): number {
  const columns: { right: number; count: number }[] = [];
  for (const { amounts } of candidates) {
    for (const { right } of amounts) {
      const col = columns.find(c => Math.abs(c.right - right) <= 14);
      if (col) col.count++;
      else columns.push({ right, count: 1 });
    }
  }
  columns.sort((a, b) => b.count - a.count || a.right - b.right);
  return columns[0].right;
}

function describe(words: Cell[]): { description: string; printedCategory?: string } {
  const parts = words.map(w => w.text);
  const printed = parts.length > 1 ? PRINTED_CATEGORIES[fold(parts[parts.length - 1])] : undefined;
  if (printed) parts.pop();
  const description = parts.join(' ')
    .replace(/\b\d{9,}\b/g, ' ')   // reference numbers
    .replace(/\s+/g, ' ')
    .replace(/[\s$*]+$/, '')
    .trim()
    .slice(0, 120);
  return { description, printedCategory: printed };
}

export function parseStatement(lines: Cell[][], opts: ParseOptions): ParseResult {
  const candidates: Candidate[] = [];
  const printedTotals: number[] = [];
  const unread: string[] = [];
  let inCredits = false;

  for (const line of lines) {
    const text = fold(line.map(c => c.text).join(' '));
    if (BANK_ACCOUNT.test(text) && !/\d/.test(text) && (line.length > 1 || /balance|\$/.test(text))) return { kind: 'bankAccount' };

    line.forEach((cell, i) => {
      const label = fold(cell.text);
      if (!PRINTED_TOTAL.test(label)) return;
      const tail = TRAILING_AMOUNT.exec(cell.text)?.[1] ?? line[i + 1]?.text ?? '';
      if (WHOLE_AMOUNT.test(tail)) printedTotals.push(Math.abs(amountValue(tail)));
    });

    const candidate = readLine(line, inCredits);
    if (candidate) {
      if (!NOT_A_TRANSACTION.test(fold(candidate.words[0].text))) candidates.push(candidate);
      else unread.push(line.map(c => c.text).join(' '));
      continue;
    }
    if (looksDated(line)) unread.push(line.map(c => c.text).join(' '));
    if (CREDIT_HEADING.test(text)) inCredits = true;
    else if (CHARGE_HEADING.test(text)) inCredits = false;
  }
  if (!candidates.length) return { kind: 'empty' };

  // ── Work out the dates ──
  const readings = (['MDY', 'DMY'] as const).map((order) => {
    const latest = findLatestDate(lines, order, opts.today);
    const dates = candidates.map(({ date }) => {
      const [m, d] = monthDay(date, order);
      if (date.year) return iso(date.year, m, d);
      if (opts.year) return iso(opts.year, m, d);
      if (!latest) return null;
      const year = Number(latest.slice(0, 4));
      // A December purchase on a January statement belongs to the year before.
      return iso(iso(year, m, d) > addDays(latest, 3) ? year - 1 : year, m, d);
    });
    return { order, latest, dates };
  });

  let reading = readings[0];
  const numeric = candidates.filter(c => c.date.kind === 'numeric');
  if (numeric.length) {
    const chosen = readings.filter(r => r.order === opts.dateOrder);
    // One statement covers about a month, so usually only one order makes sense.
    const plausible = readings.filter(({ order, dates, latest }) => {
      const known = dates.filter((d): d is string => d !== null).sort();
      if (known.some(d => !isRealDate(d))) return false;
      if (!known.length) return numeric.every(c => isRealDate(iso(2024, ...monthDay(c.date, order))));
      const last = known[known.length - 1];
      return daysBetween(known[0], last) <= 100 && (!latest || daysBetween(last, latest) <= 75);
    });
    if (chosen.length) reading = chosen[0];
    else if (plausible.length === 1) reading = plausible[0];
    else if (plausible.length === 2 && plausible[0].dates.every((d, i) => d !== null && d === plausible[1].dates[i])) reading = plausible[0];
    else return { kind: 'needsDateOrder', count: numeric.length, sample: numeric[0].dateText };
  }

  const undated = reading.dates.filter(d => d === null).length;
  if (undated) return { kind: 'needsYear', count: undated };

  // ── Build the rows ──
  const column = amountColumn(candidates);
  const rows: StatementRow[] = [];
  candidates.forEach((c, i) => {
    const date = reading.dates[i]!;
    const amount = c.amounts.find(a => Math.abs(a.right - column) <= 14) ?? c.amounts[0];
    const { description, printedCategory } = describe(c.words.slice(0, Math.max(amount.cell, 1)));
    if (!isRealDate(date) || !description || amount.value === 0) {
      unread.push([c.dateText, ...c.words.map(w => w.text)].join(' '));
      return;
    }

    const words = fold(description);
    const credit = amount.value < 0 || c.inCredits;
    const kind: RowKind = PAYMENT_CONFIRMED.test(words) || (credit && PAYMENT_WORDS.test(words)) ? 'payment'
      : credit ? 'refund' : 'charge';
    rows.push({ date, description, amount: Math.abs(amount.value), kind, ...(printedCategory && { printedCategory }) });
  });
  return rows.length ? { kind: 'ok', rows, printedTotals, unread } : { kind: 'empty' };
}
