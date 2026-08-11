// Expenses page: the expense-only variant of the single-type transaction page.
// All behaviour lives in shared/single-type-page.ts; this file is just its config.
import { initSingleTypePage } from '../../shared/single-type-page.js';
import type { Transaction } from '../../core/types/index.js';

/** Second overview card: the category this page's rows spend the most on. */
function topCategory(txs: Transaction[]): string {
  const counts: Record<string, number> = {};
  for (const tx of txs) {
    const cat = tx.category ?? 'Other';
    counts[cat] = (counts[cat] ?? 0) + tx.amount;
  }
  const entries = Object.entries(counts);
  if (!entries.length) return '—';
  return entries.sort((a, b) => b[1] - a[1])[0][0];
}

initSingleTypePage({
  txType: 'expense',
  noun: 'expense',
  exportName: 'mishamath-expenses',
  logTag: 'expenses',
  secondaryCardId: 'overview-top-category',
  computeSecondary: topCategory,
});
