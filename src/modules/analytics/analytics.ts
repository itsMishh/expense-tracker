import * as repo     from '../../data/repositories/transaction.repo.js';
import * as filter   from '../../data/filters/transaction.filter.js';
import * as currency from '../../shared/utils/currency.utils.js';
import { read, write } from '../../data/db/local-storage.js';
import { STORAGE_KEYS, CURRENCIES, DEFAULT_CURRENCY } from '../../core/constants/constants.js';
import type { Transaction } from '../../core/types/index.js';
import { initContactForm } from '../../shared/utils/contact.utils.js';
import { initNavbar } from '../../shared/utils/nav.utils.js';
import { initTheme } from '../../shared/utils/theme.utils.js';
import { requireAuth } from '../../auth/auth.guard.js';
import { exportRowsToExcel } from '../../shared/utils/export.utils.js';

type Period = 'all' | 'daily' | 'weekly' | 'monthly';

function q<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id) as T | null;
  if (!el) throw new Error(`[analytics] Missing element: #${id}`);
  return el;
}

function applyPeriodFilter(all: Transaction[], period: Period): Transaction[] {
  if (period === 'daily')   return filter.today(all);
  if (period === 'weekly')  return filter.thisWeek(all);
  if (period === 'monthly') return filter.thisMonth(all);
  return all;
}

function periodLabel(period: Period): string {
  const now = new Date();
  const dateStr = now.toLocaleDateString('en-CA', { month: 'long', day: 'numeric' });
  if (period === 'daily')   return `Today, ${dateStr}`;
  if (period === 'weekly')  return `This week`;
  if (period === 'monthly') return now.toLocaleDateString('en-CA', { month: 'long', year: 'numeric' });
  return 'All time';
}

const runInit = () => {
  if (!requireAuth()) return;

  const el = {
    savings:      q('overview-savings'),
    savingsRate:  q('overview-savings-rate'),
    income:       q('overview-income'),
    expenses:     q('overview-expenses'),
    period:       q('current-period'),
    breakdown:    q('breakdown-body'),
    breakdownCount: q('breakdown-count'),
    empty:        q('empty-state'),
    tableWrapper: q('breakdown-table').closest('.table-wrapper') as HTMLElement,
  };

  const btn = {
    currency: q('btn-currency-toggle'),
    export:   q('btn-export'),
  };

  let activePeriod: Period = 'monthly';
  let lastBreakdown: Array<{ name: string; value: number; percent: number }> = [];
  let activeCurrency = read<string>(STORAGE_KEYS.CURRENCY) ?? DEFAULT_CURRENCY;

  function applyCurrency(code: string): void {
    const match = CURRENCIES.find(c => c.code === code) ?? CURRENCIES[0];
    currency.setCurrency(match.code, match.locale);
    btn.currency.textContent = match.code;
  }

  function showToast(): void {
    const undoToast = document.getElementById('undo-toast') as HTMLElement | null;
    if (undoToast) {
      undoToast.classList.remove('toast--hidden');
      undoToast.removeAttribute('aria-hidden');
      setTimeout(() => {
        undoToast.classList.add('toast--hidden');
        undoToast.setAttribute('aria-hidden', 'true');
      }, 5000);
    }
  }

  let cachedAll: Transaction[] = [];
  let refreshSeq = 0;

  function render(): void {
    const periodTransactions = applyPeriodFilter(cachedAll, activePeriod);

    const incomeTxs   = filter.byType(periodTransactions, 'income');
    const expenseTxs  = filter.byType(periodTransactions, 'expense');

    const totalIncome   = filter.sum(incomeTxs);
    const totalExpenses = filter.sum(expenseTxs);
    const netSavings    = totalIncome - totalExpenses;
    const savingsRate   = totalIncome > 0 && netSavings > 0 ? (netSavings / totalIncome) * 100 : 0;

    el.income.textContent       = currency.format(totalIncome);
    el.expenses.textContent     = currency.format(totalExpenses);
    el.savings.textContent      = currency.format(netSavings);
    el.savings.classList.toggle('value--negative', netSavings < 0);
    el.savingsRate.textContent  = `${savingsRate.toFixed(1)}%`;
    el.period.textContent       = periodLabel(activePeriod);

    // Compute Category distribution
    const categorySums: Record<string, number> = {};
    for (const tx of expenseTxs) {
      const cat = tx.category ?? 'Other';
      categorySums[cat] = (categorySums[cat] ?? 0) + tx.amount;
    }

    const sortedBreakdown = Object.entries(categorySums)
      .map(([name, value]) => ({
        name,
        value,
        percent: totalExpenses > 0 ? (value / totalExpenses) * 100 : 0,
      }))
      .sort((a, b) => b.value - a.value);

    el.breakdownCount.textContent = `${sortedBreakdown.length} categor${sortedBreakdown.length !== 1 ? 'ies' : 'y'}`;

    lastBreakdown = sortedBreakdown;
    renderBreakdown(sortedBreakdown);

    const hasData = expenseTxs.length > 0;
    el.empty.classList.toggle('empty-state--hidden', hasData);
    el.empty.setAttribute('aria-hidden', hasData ? 'true' : 'false');
    el.tableWrapper.style.display = hasData ? 'block' : 'none';
  }

  async function refresh(): Promise<void> {
    const seq = ++refreshSeq;
    let all: Transaction[];
    try {
      all = await repo.getAll();
    } catch (err) {
      console.error('[analytics] failed to load transactions', err);
      // No dedicated error banner on this page — repurpose the empty-state block.
      const emptyText = el.empty.querySelector('.empty-state__text');
      if (emptyText) emptyText.textContent = 'Could not load data — check your connection and try again.';
      el.empty.classList.remove('empty-state--hidden');
      el.empty.setAttribute('aria-hidden', 'false');
      el.tableWrapper.style.display = 'none';
      return;
    }
    if (seq !== refreshSeq) return; // a newer refresh() already landed; drop this stale response
    cachedAll = all;
    render();
  }

  function renderBreakdown(items: Array<{ name: string; value: number; percent: number }>): void {
    el.breakdown.textContent = '';
    
    for (const item of items) {
      const tr = document.createElement('tr');
      tr.className = 'tx-row';

      const tdName = document.createElement('td');
      tdName.className = 'col-desc';
      tdName.setAttribute('data-label', 'Category');
      tdName.textContent = item.name;

      const tdAmount = document.createElement('td');
      tdAmount.className = 'col-amount';
      tdAmount.setAttribute('data-label', 'Total Spent');
      tdAmount.textContent = currency.format(item.value);

      const tdPercent = document.createElement('td');
      tdPercent.className = 'col-category';
      tdPercent.setAttribute('data-label', 'Percentage');
      tdPercent.textContent = `${item.percent.toFixed(1)}%`;

      const tdBar = document.createElement('td');
      tdBar.className = 'col-date';
      tdBar.setAttribute('data-label', 'Visual Ratio');
      tdBar.style.display = 'table-cell';
      
      const pulseBar = document.createElement('div');
      pulseBar.className = 'pulse-bar';
      
      const barFill = document.createElement('div');
      barFill.className = 'pulse-bar__fill pulse-bar__fill--warning';
      barFill.style.width = `${item.percent}%`;
      
      pulseBar.appendChild(barFill);
      tdBar.appendChild(pulseBar);

      tr.append(tdName, tdAmount, tdPercent, tdBar);
      el.breakdown.appendChild(tr);
    }
  }

  function onCurrencyToggle(): void {
    activeCurrency = activeCurrency === 'CAD' ? 'USD' : 'CAD';
    write(STORAGE_KEYS.CURRENCY, activeCurrency);
    applyCurrency(activeCurrency);
    render();
  }

  function setActiveTab(period: Period): void {
    activePeriod = period;
    document.querySelectorAll<HTMLButtonElement>('.filter-tab').forEach(tab => {
      const isActive = tab.dataset['filter'] === period;
      tab.classList.toggle('filter-tab--active', isActive);
      tab.setAttribute('aria-pressed', String(isActive));
    });
    render();
  }

  document.querySelectorAll<HTMLButtonElement>('.filter-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      setActiveTab(tab.dataset['filter'] as Period);
    });
  });

  function onExport(): void {
    const rows = lastBreakdown.map(item => ({
      Category:   item.name,
      'Total Spent': item.value,
      Percentage: `${item.percent.toFixed(1)}%`,
    }));
    exportRowsToExcel(rows, 'Category Breakdown', 'mishamath-analytics-breakdown');
  }

  btn.currency.addEventListener('click', onCurrencyToggle);
  btn.export.addEventListener('click', onExport);

  initContactForm(showToast);
  initNavbar();
  initTheme();

  // Transactions now live on the backend (not localStorage), so there's no local key to
  // listen for there anymore — only currency formatting still syncs across tabs this way.
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEYS.CURRENCY) {
      activeCurrency = read<string>(STORAGE_KEYS.CURRENCY) ?? DEFAULT_CURRENCY;
      applyCurrency(activeCurrency);
      render();
    }
  });

  applyCurrency(activeCurrency);
  setActiveTab('monthly');
  void refresh();
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', runInit);
} else {
  runInit();
}
