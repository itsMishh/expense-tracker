// Daily page — shows today's transactions only.
import { init } from '../../shared/page.js';
import * as filter from '../../data/filters/transaction.filter.js';

init({
  getTransactions: (all) => filter.today(all),
  countLabel:      'today',
  periodLabel:     new Date().toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }),
  // Ask which year / date order an ambiguous imported date means, instead of
  // silently dropping those rows — matches dashboard, expenses and earnings.
  resolveAmbiguousDates: true,
});
