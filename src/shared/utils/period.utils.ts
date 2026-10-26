// Period filtering shared by every transaction page (Dashboard, Expenses, Earnings).
//
// All three screens offer the same All/Daily/Weekly/Monthly tab strip over the same
// cached rows, so the slicing rule, the human-readable label and the tab wiring live
// here rather than once per page controller.
import * as filter from '../../data/filters/transaction.filter.js';
import type { Transaction } from '../../core/types/index.js';

export type Period = 'all' | 'daily' | 'weekly' | 'monthly';

/** The period a page starts on before the user touches the tabs. */
export const DEFAULT_PERIOD: Period = 'monthly';

export function applyPeriodFilter(all: Transaction[], period: Period): Transaction[] {
  if (period === 'daily')   return filter.today(all);
  if (period === 'weekly')  return filter.thisWeek(all);
  if (period === 'monthly') return filter.thisMonth(all);
  return all;
}

export function periodLabel(period: Period): string {
  const now = new Date();
  const dateStr = now.toLocaleDateString('en-CA', { month: 'long', day: 'numeric' });
  if (period === 'daily')   return `Today, ${dateStr}`;
  if (period === 'weekly')  return `This week`;
  if (period === 'monthly') return now.toLocaleDateString('en-CA', { month: 'long', year: 'numeric' });
  return 'All time';
}

/** Short form for row counts, e.g. "3 expenses today". Pairs with periodLabel(). */
export function periodCountLabel(period: Period): string {
  if (period === 'daily')   return 'today';
  if (period === 'weekly')  return 'this week';
  if (period === 'monthly') return 'this month';
  return 'in total';
}

/**
 * Wires the `.filter-tab` buttons to `onChange` and paints the starting tab.
 * Returns nothing: the caller owns the active-period state so it can re-render.
 *
 * `onChange` also fires once for `initial`, so the period-derived labels (subtitle,
 * row count, card captions) are painted immediately rather than staying blank until
 * the first data load lands — which, if that load fails, is forever.
 * Call this *after* the page has applied its currency, since the initial render
 * formats amounts.
 */
export function initPeriodTabs(initial: Period, onChange: (period: Period) => void): void {
  const tabs = document.querySelectorAll<HTMLButtonElement>('.filter-tab');

  const paint = (period: Period): void => {
    tabs.forEach(tab => {
      const isActive = tab.dataset['filter'] === period;
      tab.classList.toggle('filter-tab--active', isActive);
      tab.setAttribute('aria-pressed', String(isActive));
    });
  };

  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const period = tab.dataset['filter'] as Period;
      paint(period);
      onChange(period);
    });
  });

  paint(initial);
  onChange(initial);
}
