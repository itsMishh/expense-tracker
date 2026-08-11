// Earnings page: the income-only variant of the single-type transaction page.
// All behaviour lives in shared/single-type-page.ts; this file is just its config.
import { initSingleTypePage } from '../../shared/single-type-page.js';
import * as filter from '../../data/filters/transaction.filter.js';
import * as currency from '../../shared/utils/currency.utils.js';
import type { Transaction } from '../../core/types/index.js';

/** Second overview card: the average size of an earning in the current view. */
function averageEarning(txs: Transaction[]): string {
  const total = filter.sum(txs);
  return currency.format(txs.length ? total / txs.length : 0);
}

initSingleTypePage({
  txType: 'income',
  noun: 'earning',
  exportName: 'mishamath-earnings',
  logTag: 'earnings',
  secondaryCardId: 'overview-avg',
  computeSecondary: averageEarning,
});
