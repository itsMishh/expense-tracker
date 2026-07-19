// Weekly page — shows this Mon–Sun week's transactions.
import { init } from '../../shared/page.js';
import * as filter from '../../data/filters/transaction.filter.js';

init({
  getTransactions: (all) => filter.thisWeek(all),
  countLabel:      'this week',
  periodLabel:     'This Week',
});
