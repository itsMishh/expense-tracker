import * as budgetRepo from '../../data/repositories/budget.repo.js';
import * as localBudgets from '../../data/repositories/local-budgets.js';
import * as txRepo     from '../../data/repositories/transaction.repo.js';
import * as filter     from '../../data/filters/transaction.filter.js';
import * as currency   from '../../shared/utils/currency.utils.js';
import { read, write } from '../../data/db/local-storage.js';
import { STORAGE_KEYS, CURRENCIES, DEFAULT_CURRENCY, BUDGET_THRESHOLDS } from '../../core/constants/constants.js';
import type { Budget, BudgetPeriod, Transaction } from '../../core/types/index.js';
import { initContactForm } from '../../shared/utils/contact.utils.js';
import { showToast } from '../../shared/utils/toast.utils.js';
import { initNavbar } from '../../shared/utils/nav.utils.js';
import { initTheme } from '../../shared/utils/theme.utils.js';
import { requireAuth } from '../../auth/auth.guard.js';
import { exportRowsToExcel } from '../../shared/utils/export.utils.js';
import { ICONS } from '../../shared/utils/icons.utils.js';
import { cell, iconButton, reason } from '../../shared/utils/row.utils.js';
import { formatDateShort, monthRange, weekRange } from '../../shared/utils/date.utils.js';
import { periodName, readLimit } from './budget-fields.js';
import { initOldBudgets } from './old-budgets.js';

function q<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id) as T | null;
  if (!el) throw new Error(`[budget] Missing element: #${id}`);
  return el;
}

/** A summary card: the main figure, the period it's for, and a line for weekly envelopes. */
function summaryCard(id: string) {
  return { value: q(id), period: q(`${id}-period`), weekly: q(`${id}-weekly`) };
}

const rangeOf = (period: BudgetPeriod) => (period === 'weekly' ? weekRange() : monthRange());

const runInit = () => {
  if (!requireAuth()) return;

  const el = {
    total:          summaryCard('budget-total'),
    spent:          summaryCard('budget-spent'),
    remaining:      summaryCard('budget-remaining'),
    period:         q('current-period'),
    budgetBody:     q('budget-body'),
    breakdownBody:  q('breakdown-body'),
    count:          q('envelope-count'),
    empty:          q('empty-state'),
    failed:         q('budget-failed'),
    breakdownEmpty: q('breakdown-empty'),
    breakdownTable: q('breakdown-table'),
    breakdownFailed: q('breakdown-failed'),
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
    add:      q<HTMLButtonElement>('btn-add-budget'),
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

  // Both null until their first load succeeds, so a failed load never looks like
  // "no envelopes" or "nothing spent".
  let budgets: Budget[] | null = null;
  // Every expense, not just this month's, because each envelope has its own period.
  let expenses: Transaction[] | null = null;
  let spendingFailed = false;
  let loadSeq = 0;
  /** Rows being edited, by budget id. Kept across redraws, so another change can't discard them. */
  const editing = new Map<string, HTMLTableRowElement>();

  const renderOldBudgets = initOldBudgets({ budgets: () => budgets, reload: loadBudgets });

  /** What was spent on an envelope in its own period: this week or this month. */
  function spentOn(b: Budget, expenses: Transaction[]): number {
    const { from, to } = rangeOf(b.period);
    return filter.sum(filter.byCategory(filter.byDateRange(expenses, from, to), b.category));
  }

  function render(): void {
    renderOldBudgets();
    if (budgets) {
      renderSummary(budgets);
      renderEnvelopes(budgets);
    }
    renderBreakdown();
  }

  /** Rejects if it fails, and then leaves what's on the page alone. */
  async function loadBudgets(): Promise<void> {
    const seq = ++loadSeq;
    const all = await budgetRepo.getAll();
    if (seq !== loadSeq) return; // a newer load already started; drop this stale response
    budgets = all;
    el.failed.hidden = true;
    render();
  }

  async function refresh(): Promise<void> {
    try {
      await loadBudgets();
    } catch (err) {
      console.error('[budget] failed to load budgets', err);
      el.failed.hidden = budgets !== null;
      showToast('Could not load your envelopes. Check your connection and try again.', { variant: 'error' });
    }
  }

  async function loadSpending(): Promise<void> {
    try {
      expenses = filter.byType(await txRepo.getAll(), 'expense');
    } catch (err) {
      console.error('[budget] failed to load transactions', err);
      spendingFailed = true;
      showToast('Could not load your spending. Check your connection and try again.', { variant: 'error' });
    }
    render();
  }

  /**
   * Weekly and monthly envelopes cover different dates, so their totals are never added
   * together. With both kinds, the card shows the month and has a line for the week.
   */
  function renderCard(card: ReturnType<typeof summaryCard>, budgets: Budget[], amountOf: (b: Budget) => number): void {
    const weekly  = budgets.filter(b => b.period === 'weekly');
    const monthly = budgets.filter(b => b.period !== 'weekly');
    const total = (list: Budget[]) => list.reduce((sum, b) => sum + amountOf(b), 0);

    const onlyWeekly = weekly.length > 0 && monthly.length === 0;
    const main = total(onlyWeekly ? weekly : monthly);
    card.value.textContent = currency.format(main);
    card.value.classList.toggle('value--negative', main < 0);
    card.period.textContent = onlyWeekly ? 'This week' : 'This month';

    card.weekly.hidden = onlyWeekly || weekly.length === 0;
    card.weekly.textContent = `${currency.format(total(weekly))} this week`;
    card.weekly.classList.toggle('value--negative', total(weekly) < 0);
  }

  function renderSummary(budgets: Budget[]): void {
    renderCard(el.total, budgets, b => b.limit);

    if (!expenses) {
      if (spendingFailed) el.statusMsg.textContent = 'Your spending could not be loaded';
      return;
    }

    const spent = new Map(budgets.map(b => [b, spentOn(b, expenses!)]));
    renderCard(el.spent, budgets, b => spent.get(b)!);
    renderCard(el.remaining, budgets, b => b.limit - spent.get(b)!);
    // The fullest envelope decides the message.
    const maxPercent = Math.max(0, ...budgets.map(b => (spent.get(b)! / b.limit) * 100));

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
    el.count.textContent = `${budgets.length} envelope${budgets.length === 1 ? '' : 's'}`;
    el.empty.classList.toggle('empty-state--hidden', budgets.length > 0);
    el.empty.setAttribute('aria-hidden', budgets.length > 0 ? 'true' : 'false');
    el.budgetBody.replaceChildren(...budgets.map(b => editing.get(b.id) ?? buildEnvelopeRow(b)));
  }

  function buildEnvelopeRow(b: Budget): HTMLTableRowElement {
    const { from, to } = rangeOf(b.period);
    const dates = document.createElement('span');
    dates.className = 'budget__dates';
    dates.textContent = `${formatDateShort(from)} – ${formatDateShort(to)}`;
    const period = document.createElement('div');
    period.append(periodName(b.period), dates);

    const tr = document.createElement('tr');
    tr.className = 'tx-row';
    tr.dataset['id'] = b.id;
    tr.append(
      cell('col-category', 'Category', b.category),
      cell('col-period', 'Period', period),
      cell('col-limit', 'Limit', currency.format(b.limit)),
      ...spendingCells(b),
      cell('col-actions', '',
        iconButton('btn--edit', `Edit ${b.category} envelope`, ICONS.edit, () => edit(tr, b)),
        iconButton('btn--delete', `Delete ${b.category} envelope`, ICONS.delete, () => void onDelete(b))),
    );
    return tr;
  }

  /** Spent, remaining and the bar, or dashes while the spending isn't known. */
  function spendingCells(b: Budget): HTMLTableCellElement[] {
    if (!expenses) {
      return [
        cell('col-spent', 'Spent', '—'),
        cell('col-remaining', 'Remaining', '—'),
        cell('col-pulse', 'Spending pulse', '—'),
      ];
    }
    const spent = spentOn(b, expenses);
    const remaining = b.limit - spent;
    const used = (spent / b.limit) * 100;
    const percent = Math.min(100, Math.round(used)); // the bar can't be wider than its track
    // Decided on the exact figure, so 99.6% isn't rounded up to "over".
    const level = used >= BUDGET_THRESHOLDS.DANGER ? 'over' : used >= BUDGET_THRESHOLDS.WARNING ? 'warning' : 'ok';

    const bar = document.createElement('div');
    bar.className = 'pulse-bar';
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-valuenow', percent.toString());
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', '100');
    bar.setAttribute('aria-label', `${b.category} envelope uses ${percent}%`);
    const fill = document.createElement('div');
    fill.className = `pulse-bar__fill pulse-bar__fill--${level}`;
    fill.style.width = `${percent}%`;
    bar.appendChild(fill);

    const over = remaining < 0 ? ' value--negative' : '';
    return [
      cell(`col-spent${over}`, 'Spent', currency.format(spent)),
      cell(`col-remaining${over}`, 'Remaining', currency.format(remaining)),
      cell('col-pulse', 'Spending pulse', bar),
    ];
  }

  function edit(tr: HTMLTableRowElement, b: Budget): void {
    // Copied from the entry row, so the choices and limits can't differ between them.
    const period = input.period.cloneNode(true) as HTMLSelectElement;
    period.removeAttribute('id');
    period.setAttribute('aria-label', 'Period');
    period.value = b.period;
    const limit = input.limit.cloneNode() as HTMLInputElement;
    limit.removeAttribute('id');
    limit.setAttribute('aria-label', 'Limit');
    limit.value = b.limit.toFixed(2);

    const cancel = (): void => { hideError(); editing.delete(b.id); render(); };
    const save = async (): Promise<void> => {
      if (saveBtn.disabled) return;
      const value = readLimit(limit.value);
      if (typeof value === 'string') { showError(value); return; }
      hideError();
      saveBtn.disabled = true;
      try {
        await budgetRepo.update(b.id, { limit: value, period: period.value as Budget['period'] });
      } catch (err) {
        console.error('[budget] failed to update', err);
        showError(`Could not save: ${reason(err)}.`);
        saveBtn.disabled = false;
        return;
      }
      editing.delete(b.id);
      await refresh();
    };
    const saveBtn = iconButton('btn--save', 'Save changes', ICONS.save, () => void save());

    for (const field of [period, limit]) {
      field.addEventListener('keydown', (e: Event) => {
        const { key } = e as KeyboardEvent;
        if (key === 'Enter') { e.preventDefault(); void save(); }
        if (key === 'Escape') { e.preventDefault(); cancel(); }
      });
    }
    editing.set(b.id, tr);
    tr.replaceChildren(
      cell('col-category', 'Category', b.category),
      cell('col-period', 'Period', period),
      cell('col-limit', 'Limit', limit),
      ...spendingCells(b),
      cell('col-actions', '', saveBtn, iconButton('btn--cancel', 'Cancel editing', ICONS.cancel, cancel)),
    );
    limit.focus();
    limit.select();
  }

  async function onDelete(b: Budget): Promise<void> {
    const { category, period, limit } = b;
    try {
      await budgetRepo.remove(b.id);
    } catch (err) {
      console.error('[budget] failed to delete', err);
      showToast(`Could not delete ${category}. Check your connection and try again.`, { variant: 'error' });
      return;
    }
    await refresh();
    const undo = async (): Promise<void> => {
      try {
        await budgetRepo.add({ category, period, limit });
      } catch (err) {
        console.error('[budget] failed to undo', err);
        showToast(`Could not bring back ${category}: ${reason(err)}.`, { variant: 'error' });
        return;
      }
      await refresh();
    };
    showToast(`${category} envelope deleted.`, { action: { label: 'Undo', onClick: () => void undo() } });
  }

  function renderBreakdown(): void {
    const monthExpenses = expenses && filter.thisMonth(expenses);
    const totalMonthSpend = monthExpenses ? filter.sum(monthExpenses) : 0;
    el.breakdownTable.classList.toggle('d-none', totalMonthSpend === 0);
    el.breakdownFailed.classList.toggle('empty-state--hidden', !spendingFailed);
    const empty = monthExpenses !== null && totalMonthSpend === 0;
    el.breakdownEmpty.classList.toggle('empty-state--hidden', !empty);
    el.breakdownEmpty.setAttribute('aria-hidden', String(!empty));
    el.breakdownBody.textContent = '';
    if (!monthExpenses || totalMonthSpend === 0) return;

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

      tr.className = 'tx-row';
      tr.append(
        cell('col-category', 'Category', cat),
        cell('col-amount', 'Spent this month', currency.format(spent)),
        cell('col-amount', '% of total spending', `${pct}%`),
      );
      el.breakdownBody.appendChild(tr);
    }
  }

  async function onAdd(): Promise<void> {
    if (btn.add.disabled) return;
    hideError();
    const category = input.category.value;

    if (!category) {
      showError('Please select a category.');
      input.category.focus();
      return;
    }
    // The server checks this too; here it can name the category without a round trip.
    if (budgets?.some(b => b.category === category)) {
      showError(`An envelope already exists for ${category}.`);
      input.category.focus();
      return;
    }
    const limit = readLimit(input.limit.value);
    if (typeof limit === 'string') {
      showError(limit);
      input.limit.focus();
      return;
    }

    btn.add.disabled = true; // a second Enter while saving would send it twice
    try {
      await budgetRepo.add({ category, period: input.period.value as Budget['period'], limit });
    } catch (err) {
      console.error('[budget] failed to add', err);
      showError(`Could not save: ${reason(err)}.`);
      // It may have been added on another device, so show what's there now.
      loadBudgets().catch(() => { /* the error above already says it */ });
      return;
    } finally {
      btn.add.disabled = false;
    }
    input.category.value = '';
    input.limit.value = '';
    input.category.focus();
    await refresh();
  }

  // Wire events
  btn.add.addEventListener('click', () => void onAdd());
  btn.currency.addEventListener('click', () => {
    activeCurrency = activeCurrency === 'CAD' ? 'USD' : 'CAD';
    write(STORAGE_KEYS.CURRENCY, activeCurrency);
    applyCurrency(activeCurrency);
    render(); // formatting-only change — re-render cached data, no refetch
  });

  btn.export.addEventListener('click', async () => {
    let all: Budget[];
    let expenses: Transaction[];
    try {
      const [latest, transactions] = await Promise.all([budgetRepo.getAll(), txRepo.getAll()]);
      all = latest;
      expenses = filter.byType(transactions, 'expense');
    } catch (err) {
      console.error('[budget] failed to export', err);
      showToast('Could not export. Check your connection and try again.', { variant: 'error' });
      return;
    }
    const rows = all.map(b => {
      const spent = spentOn(b, expenses);
      const { from, to } = rangeOf(b.period);
      return {
        Category:  b.category,
        Period:    b.period,
        From:      new Date(`${from}T00:00:00`),
        To:        new Date(`${to}T00:00:00`),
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
        void onAdd();
      }
    });
  });

  // Budgets and transactions come from the API. Only the currency, and old budgets still
  // waiting to be moved, are in localStorage and sync across tabs this way.
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEYS.CURRENCY) {
      activeCurrency = read<string>(STORAGE_KEYS.CURRENCY) ?? DEFAULT_CURRENCY;
      applyCurrency(activeCurrency);
      render(); // formatting-only change — re-render cached data, no refetch
    } else if (localBudgets.isLocalBudgetsKey(e.key)) {
      renderOldBudgets();
    }
  });

  budgetRepo.onChangeInAnotherTab(() => {
    loadBudgets().catch((err) => console.error('[budget] failed to load a change from another tab', err));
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
  void loadSpending();
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', runInit);
} else {
  runInit();
}
