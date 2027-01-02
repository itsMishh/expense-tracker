import type { BudgetPeriod } from '../../core/types/index.js';

export const MAX_LIMIT = 1_000_000;

export const roundToCents = (amount: number): number => Math.round(amount * 100) / 100;

export const periodName = (period: BudgetPeriod): string => (period === 'weekly' ? 'Weekly' : 'Monthly');

/** Reads a typed limit, or returns what's wrong with it. */
export function readLimit(raw: string): number | string {
  const limit = roundToCents(parseFloat(raw));
  if (!(limit > 0)) return 'Limit must be a valid number greater than zero.';
  if (limit > MAX_LIMIT) return 'Limit must be $1,000,000 or less.';
  return limit;
}
