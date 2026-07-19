// Monthly page — shows the current calendar month's transactions.
import { init } from '../../shared/page.js';
import * as filter from '../../data/filters/transaction.filter.js';

init({
  getTransactions: (all) => filter.thisMonth(all),
  countLabel:      'this month',
  periodLabel:     new Date().toLocaleDateString('en-CA', { month: 'long', year: 'numeric' }),
});
