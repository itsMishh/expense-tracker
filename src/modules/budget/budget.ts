import * as budgetRepo from '../../data/repositories/budget.repo.js';
import * as txRepo     from '../../data/repositories/transaction.repo.js';
import * as filter     from '../../data/filters/transaction.filter.js';
import * as currency   from '../../shared/utils/currency.utils.js';
import { read, write } from '../../data/db/local-storage.js';
import { scopedKey } from '../../data/db/scoped-storage.js';
import { STORAGE_KEYS, CURRENCIES, DEFAULT_CURRENCY, BUDGET_THRESHOLDS } from '../../core/constants/constants.js';
import type { Budget, Transaction } from '../../core/types/index.js';
import { initContactForm } from '../../shared/utils/contact.utils.js';
import { showToast } from '../../shared/utils/toast.utils.js';
import { initNavbar } from '../../shared/utils/nav.utils.js';
import { initTheme } from '../../shared/utils/theme.utils.js';
import { requireAuth } from '../../auth/auth.guard.js';
import { exportRowsToExcel } from '../../shared/utils/export.utils.js';

function q<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id) as T | null;
  if (!el) throw new Error(`[budget] Missing element: #${id}`);
  return el;
}

const runInit = () => {
  if (!requireAuth()) return;

  const el = {
    total:          q('budget-total'),
    spent:          q('budget-spent'),
    remaining:      q('budget-remaining'),
    period:         q('current-period'),
    budgetBody:     q('budget-body'),
    breakdownBody:  q('breakdown-body'),
    count:          q('envelope-count'),
    empty:          q('empty-state'),
    breakdownEmpty: q('breakdown-empty'),
    errorRow:       q('entry-error-row'),
    errorMsg:       q('entry-error-msg'),
    statusMsg:      q('budget-status-message'),
  };

  const input = {
    category: q<HTMLSelectElement>('input-category'),
    period:   q<HTMLSelectElement>('input-period'),
    limit:    q<HTMLInputElement>('input-limit'),
  };

  const btn = {
    add:      q('btn-add-budget'),
    currency: q('btn-currency-toggle'),
    export:   q('btn-export'),
  };

  let activeCurrency = read<string>(STORAGE_KEYS.CURRENCY) ?? DEFAULT_CURRENCY;

  function applyCurrency(code: string): void {
    const match = CURRENCIES.find(c => c.code === code) ?? CURRENCIES[0];
    currency.setCurrency(match.code, match.locale);
    btn.currency.textContent = match.code;
    btn.currency.setAttribute('aria-label', `Currency: ${match.code}. Click to toggle.`);
  }

  function showError(msg: string): void {
    el.errorMsg.textContent = msg;
    el.errorRow.classList.remove('entry-error-row--hidden');
    el.errorRow.removeAttribute('aria-hidden');
  }

  function hideError(): void {
    el.errorMsg.textContent = '';
    el.errorRow.classList.add('entry-error-row--hidden');
    el.errorRow.setAttribute('aria-hidden', 'true');
  }

  // Every expense, not just this month's: an envelope is measured over its own
  // period, so the window can't be applied once up front — see spentOn().
  let cachedExpenses: Transaction[] = [];
  let refreshSeq = 0;

  /**
   * Expenses inside the window a budget of this period is measured over.
   * A weekly envelope compared against a whole month of spending reads as
   * roughly four times over budget, which is what it did before this existed.
   */
  function expensesInPeriod(period: Budget['period']): Transaction[] {
    return period === 'weekly'
      ? filter.thisWeek(cachedExpenses)
      : filter.thisMonth(cachedExpenses);
  }

  /** What has been spent against one envelope, over that envelope's own period. */
  function spentOn(b: Budget): number {
    return filter.sum(filter.byCategory(expensesInPeriod(b.period), b.category));
  }

  /** Percentage of an envelope's limit used, uncapped so "over" stays visible. */
  function percentUsed(b: Budget): number {
    return b.limit > 0 ? (spentOn(b) / b.limit) * 100 : 0;
  }

  function render(): void {
    const budgets = budgetRepo.getAll();
    renderSummary(budgets);
    renderEnvelopes(budgets);
    renderBreakdown(filter.thisMonth(cachedExpenses));
  }

  async function refresh(): Promise<void> {
    const seq = ++refreshSeq;
    let transactions: Transaction[];
    try {
      transactions = await txRepo.getAll();
    } catch (err) {
      console.error('[budget] failed to load transactions', err);
      showToast('Could not load transactions — check your connection and try again.', { variant: 'error' });
      return;
    }
    if (seq !== refreshSeq) return; // a newer refresh() already landed; drop this stale response
    cachedExpenses = filter.byType(transactions, 'expense');
    render();
  }

  function renderSummary(budgets: Budget[]): void {
    let totalBudget = 0;
    let totalSpent = 0;

    for (const b of budgets) {
      totalBudget += b.limit;
      totalSpent += spentOn(b);
    }

    const remaining = totalBudget - totalSpent;

    el.total.textContent = currency.format(totalBudget);
    el.spent.textContent = currency.format(totalSpent);
    el.remaining.textContent = currency.format(remaining);
    el.remaining.classList.toggle('value--negative', remaining < 0);

    // Calculate maximum envelope usage ratio for micro-copy message
    let maxPercent = 0;
    for (const b of budgets) {
      const percent = percentUsed(b);
      if (percent > maxPercent) {
        maxPercent = percent;
      }
    }

    if (maxPercent >= BUDGET_THRESHOLDS.DANGER) {
      el.statusMsg.textContent = "Whoops. Your wallet is crying a little bit, but we’ll figure it out together.";
      el.statusMsg.style.color = "var(--color-expense)";
    } else if (maxPercent >= BUDGET_THRESHOLDS.WARNING) {
      el.statusMsg.textContent = "Careful, your wallet is crying a little bit, but we’ll figure it out together.";
      el.statusMsg.style.color = "var(--color-savings)";
    } else {
      el.statusMsg.textContent = "Look at you being a financially responsible adult! Go get a biscuit.";
      el.statusMsg.style.color = "var(--text-secondary)";
    }
  }

  function renderEnvelopes(budgets: Budget[]): void {
    el.budgetBody.textContent = '';
    el.count.textContent = `${budgets.length} envelope${budgets.length === 1 ? '' : 's'}`;
    el.empty.classList.toggle('empty-state--hidden', budgets.length > 0);
    el.empty.setAttribute('aria-hidden', budgets.length > 0 ? 'true' : 'false');

    for (const b of budgets) {
      el.budgetBody.appendChild(buildEnvelopeRow(b));
    }
  }

  function buildEnvelopeRow(b: Budget): HTMLTableRowElement {
    const tr = document.createElement('tr');
    tr.dataset['id'] = b.id;

    const spent = spentOn(b);
    const remaining = b.limit - spent;
    // The bar is capped at 100% because it can't render wider than its track;
    // the status below is decided on the true figure, so 300% still reads "over".
    const percent = Math.min(100, Math.round(percentUsed(b)));

    // Determine pulse indicator status
    let statusClass = 'pulse-bar__fill--ok';
    if (percentUsed(b) >= BUDGET_THRESHOLDS.DANGER) {
      statusClass = 'pulse-bar__fill--over';
    } else if (percentUsed(b) >= BUDGET_THRESHOLDS.WARNING) {
      statusClass = 'pulse-bar__fill--warning';
    }

    const cell = (cls: string, text: string): HTMLTableCellElement => {
      const td = document.createElement('td');
      td.className = cls;
      td.textContent = text;
      return td;
    };

    // Spent column styling
    const tdSpent = document.createElement('td');
    tdSpent.className = 'col-spent';
    tdSpent.textContent = currency.format(spent);
    if (spent > b.limit) {
      tdSpent.classList.add('value--negative');
    }

    // Remaining column styling
    const tdRemaining = document.createElement('td');
    tdRemaining.className = 'col-remaining';
    tdRemaining.textContent = currency.format(remaining);
    if (remaining < 0) {
      tdRemaining.classList.add('value--negative');
    }

    // Pulse Column
    const tdPulse = document.createElement('td');
    tdPulse.className = 'col-pulse';
    
    const wrapper = document.createElement('div');
    wrapper.className = 'pulse-bar';
    wrapper.setAttribute('role', 'progressbar');
    wrapper.setAttribute('aria-valuenow', percent.toString());
    wrapper.setAttribute('aria-valuemin', '0');
    wrapper.setAttribute('aria-valuemax', '100');
    wrapper.setAttribute('aria-label', `${b.category} envelope uses ${percent}%`);

    const fill = document.createElement('div');
    fill.className = `pulse-bar__fill ${statusClass}`;
    fill.style.width = `${percent}%`;

    wrapper.appendChild(fill);
    tdPulse.appendChild(wrapper);

    // Actions Column
    const tdActions = document.createElement('td');
    tdActions.className = 'col-actions';
    
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn--delete';
    delBtn.setAttribute('aria-label', `Delete ${b.category} envelope`);
    delBtn.textContent = '✕';
    delBtn.addEventListener('click', () => {
      budgetRepo.remove(b.id);
      render(); // budgets are still local (localStorage) — no need to refetch transactions
    });

    tdActions.appendChild(delBtn);

    tr.append(
      cell('col-category', b.category),
      cell('col-period', b.period.charAt(0).toUpperCase() + b.period.slice(1)),
      cell('col-limit', currency.format(b.limit)),
      tdSpent,
      tdRemaining,
      tdPulse,
      tdActions,
    );

    return tr;
  }

  function renderBreakdown(monthExpenses: Transaction[]): void {
    el.breakdownBody.textContent = '';
    
    const totalMonthSpend = filter.sum(monthExpenses);
    if (totalMonthSpend === 0) {
      el.breakdownEmpty.classList.remove('empty-state--hidden');
      el.breakdownEmpty.removeAttribute('aria-hidden');
      q('breakdown-table').classList.add('d-none');
      return;
    }

    el.breakdownEmpty.classList.add('empty-state--hidden');
    el.breakdownEmpty.setAttribute('aria-hidden', 'true');
    q('breakdown-table').classList.remove('d-none');

    // Group expenses by category
    const map: Record<string, number> = {};
    for (const tx of monthExpenses) {
      const cat = tx.category || 'Other';
      map[cat] = (map[cat] || 0) + tx.amount;
    }

    // Sort by spending in descending order
    const sorted = Object.entries(map).sort((a, b) => b[1] - a[1]);

    for (const [cat, spent] of sorted) {
      const pct = Math.round((spent / totalMonthSpend) * 100);
      const tr = document.createElement('tr');

      const tdCat = document.createElement('td');
      tdCat.className = 'col-category';
      tdCat.textContent = cat;

      const tdSpent = document.createElement('td');
      tdSpent.className = 'col-amount';
      tdSpent.textContent = currency.format(spent);

      const tdPct = document.createElement('td');
      tdPct.className = 'col-amount';
      tdPct.textContent = `${pct}%`;

      tr.append(tdCat, tdSpent, tdPct);
      el.breakdownBody.appendChild(tr);
    }
  }

  function onAdd(): void {
    hideError();
    const cat = input.category.value;
    const period = input.period.value as Budget['period'];
    const limitRaw = input.limit.value.trim();

    if (!cat) {
      showError('Please select a category.');
      input.category.focus();
      return;
    }

    const existing = budgetRepo.getByCategory(cat);
    if (existing) {
      showError(`An envelope already exists for ${cat}.`);
      input.category.focus();
      return;
    }

    const limit = parseFloat(limitRaw);
    if (isNaN(limit) || limit <= 0) {
      showError('Limit must be a valid number greater than zero.');
      input.limit.focus();
      return;
    }

    if (limit > 1000000) {
      showError('Limit must be under $1,000,000.');
      input.limit.focus();
      return;
    }

    budgetRepo.add({
      category: cat,
      period,
      limit,
    });

    input.category.value = '';
    input.limit.value = '';
    input.category.focus();
    render(); // budgets are still local (localStorage) — no need to refetch transactions
  }

  // Wire events
  btn.add.addEventListener('click', onAdd);
  btn.currency.addEventListener('click', () => {
    activeCurrency = activeCurrency === 'CAD' ? 'USD' : 'CAD';
    write(STORAGE_KEYS.CURRENCY, activeCurrency);
    applyCurrency(activeCurrency);
    render(); // formatting-only change — re-render cached data, no refetch
  });

  btn.export.addEventListener('click', async () => {
    const budgets = budgetRepo.getAll();
    // Refresh the cache first so the exported figures come from spentOn() — the same
    // period-aware calculation the table shows, rather than a second monthly-only one.
    await refresh();
    const rows = budgets.map(b => {
      const spent = spentOn(b);
      return {
        Category:  b.category,
        Period:    b.period,
        Limit:     b.limit,
        Spent:     spent,
        Remaining: b.limit - spent,
      };
    });
    exportRowsToExcel(rows, 'Budget Envelopes', 'pennyso-budget-envelopes');
  });

  [input.category, input.period, input.limit].forEach(inp => {
    inp.addEventListener('keydown', (e: Event) => {
      if ((e as KeyboardEvent).key === 'Enter') {
        e.preventDefault();
        onAdd();
      }
    });
  });

  // Transactions now live on the backend (not localStorage), so there's no local key to
  // listen for there anymore — budgets and currency still live in localStorage and sync
  // across tabs this way.
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEYS.CURRENCY) {
      activeCurrency = read<string>(STORAGE_KEYS.CURRENCY) ?? DEFAULT_CURRENCY;
      applyCurrency(activeCurrency);
      render(); // formatting-only change — re-render cached data, no refetch
    } else if (e.key === scopedKey(STORAGE_KEYS.BUDGETS)) {
      render(); // budgets are local — no transaction refetch needed
    }
  });

  // Dropdown view switcher navigation redirection
  const navSelect = document.getElementById('nav-view-select') as HTMLSelectElement | null;
  if (navSelect) {
    navSelect.addEventListener('change', (e) => {
      const val = (e.target as HTMLSelectElement).value;
      if (val) window.location.href = val;
    });
  }

  // Contact Form Submission Handler
  initContactForm();
  initNavbar();
  initTheme();

  // Init
  el.period.textContent = new Date().toLocaleDateString('en-CA', { month: 'long', year: 'numeric' });
  applyCurrency(activeCurrency);
  void refresh();
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', runInit);
} else {
  runInit();
}
