// Spots statement rows that are already in the account, so uploading the same statement
// twice, or two that overlap, doesn't count anything twice.
import type { Transaction } from '../../core/types/index.js';
import type { StatementRow } from './statement-parser.js';

/** `same`: this exact row is saved. `similar`: same amount within three days, other wording. */
export type Match = 'same' | 'similar' | null;

const cents = (n: number): number => Math.round(n * 100);
const text = (s: string): string => s.trim().replace(/\s+/g, ' ').toLowerCase();
const THREE_DAYS = 3 * 86_400_000;

export function findDuplicates(rows: StatementRow[], existing: Transaction[]): Match[] {
  // Each saved transaction can account for one row only: two coffees at the same price on
  // the same day are two purchases, not a repeat.
  const unused = new Set(existing);
  const take = (test: (tx: Transaction) => boolean): boolean => {
    for (const tx of unused) {
      if (test(tx)) { unused.delete(tx); return true; }
    }
    return false;
  };
  const typeOf = (row: StatementRow): string => (row.kind === 'charge' ? 'expense' : 'income');

  const matches: Match[] = rows.map(row => take(tx =>
    tx.type === typeOf(row) && tx.date === row.date && cents(tx.amount) === cents(row.amount) && text(tx.description) === text(row.description),
  ) ? 'same' : null);

  return matches.map((match, i) => {
    if (match) return match;
    const row = rows[i];
    return take(tx =>
      tx.type === typeOf(row) && cents(tx.amount) === cents(row.amount) && Math.abs(Date.parse(tx.date) - Date.parse(row.date)) <= THREE_DAYS,
    ) ? 'similar' : null;
  });
}
