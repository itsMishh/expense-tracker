// Dashboard (home) page: the mixed-type transaction page with All/Daily/Weekly/Monthly tabs.
// All behaviour lives in shared/page.ts; this file is just its config.
import { init } from '../../shared/page.js';

init({
  exportAll:       true,                          // dashboard exports every transaction, not just the visible period
  exportName:      'pennyso-all-transactions',
  resolveAmbiguousDates: true,                    // prompt to resolve year-less / ambiguous import dates
});
