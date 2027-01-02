import { DB_LIMITS } from '../../core/constants/db.constants.js';
import type { BudgetPeriod } from '../../core/types/index.js';

export const roundToCents = (amount: number): number => Math.round(amount * 100) / 100;

export const periodName = (period: BudgetPeriod): string => (period === 'weekly' ? 'Weekly' : 'Monthly');

/** Reads a typed limit, or returns what's wrong with it. */
export function readLimit(raw: string): number | string {
  const limit = roundToCents(parseFloat(raw));
  if (!(limit > 0)) return 'Limit must be a valid number greater than zero.';
  if (limit > DB_LIMITS.BUDGET_LIMIT_MAX) return 'Limit must be $1,000,000 or less.';
  return limit;
}
