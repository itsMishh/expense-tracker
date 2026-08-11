// Dashboard (home) page: the mixed-type transaction page scoped to the current month.
// All behaviour lives in shared/page.ts; this file is just its config.
import { init } from '../../shared/page.js';
import * as filter from '../../data/filters/transaction.filter.js';

init({
  getTransactions: (all) => filter.thisMonth(all),
  countLabel:      'this month',
  periodLabel:     new Date().toLocaleDateString('en-CA', { month: 'long', year: 'numeric' }),
  exportAll:       true,                          // dashboard exports every transaction, not just this month
  exportName:      'mishamath-all-transactions',
  resolveAmbiguousDates: true,                    // prompt to resolve year-less / ambiguous import dates
});
