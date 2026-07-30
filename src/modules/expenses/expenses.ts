import * as repo     from '../../data/repositories/transaction.repo.js';
import * as filter   from '../../data/filters/transaction.filter.js';
import * as currency from '../../shared/utils/currency.utils.js';
import { read, write } from '../../data/db/local-storage.js';
import { UndoStack }   from '../../shared/utils/undo.utils.js';
import { todayISO, formatDateShort } from '../../shared/utils/date.utils.js';
import { validate } from '../../shared/utils/validation.utils.js';
import { STORAGE_KEYS, CURRENCIES, DEFAULT_CURRENCY, EXPENSE_CATEGORIES } from '../../core/constants/constants.js';
import type { Transaction } from '../../core/types/index.js';
import { initContactForm } from '../../shared/utils/contact.utils.js';
import { initNavbar } from '../../shared/utils/nav.utils.js';
import { initTheme } from '../../shared/utils/theme.utils.js';
import { requireAuth } from '../../auth/auth.guard.js';
import { exportTransactionsToExcel } from '../../shared/utils/export.utils.js';
import { getCategoryOptions, rememberCategory } from '../../shared/utils/category.utils.js';
import { parseTransactionsFile, promptYearForAmbiguousDates } from '../../shared/utils/import.utils.js';
import { ICONS } from '../../shared/utils/icons.utils.js';

type Period = 'all' | 'daily' | 'weekly' | 'monthly';
type Action =
  | { kind: 'create'; id: string }
  | { kind: 'delete'; tx: Transaction }
  | { kind: 'update'; oldTx: Transaction };

const history = new UndoStack<Action>(10);

function q<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id) as T | null;
  if (!el) throw new Error(`[expenses] Missing element: #${id}`);
  return el;
}

function topCategory(txs: Transaction[]): string {
  const counts: Record<string, number> = {};
  for (const tx of txs) {
    const cat = tx.category ?? 'Other';
    counts[cat] = (counts[cat] ?? 0) + tx.amount;
  }
  const entries = Object.entries(counts);
  if (!entries.length) return '—';
  return entries.sort((a, b) => b[1] - a[1])[0][0];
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
    total:       q('overview-total'),
    topCat:      q('overview-top-category'),
    count:       q('overview-count'),
    cardPeriod:  q('card-period-label'),
    cardCount:   q('card-count-label'),
    period:      q('current-period'),
    txBody:      q('transaction-body'),
    txCount:     q('transaction-count'),
    empty:       q('empty-state'),
    undoToast:   q('undo-toast'),
    errorRow:    q('entry-error-row'),
    errorMsg:    q('entry-error-msg'),
  };

  const input = {
    desc:     q<HTMLInputElement>('input-desc'),
    amount:   q<HTMLInputElement>('input-amount'),
    category: q<HTMLInputElement>('input-category'),
    date:     q<HTMLInputElement>('input-date'),
  };
  const categoryOptions = q<HTMLDataListElement>('input-category-options');

  const btn = {
    add:      q('btn-add'),
    undo:     q('btn-undo'),
    currency: q('btn-currency-toggle'),
    export:   q('btn-export'),
    import:   q('btn-import'),
  };
  const importInput = q<HTMLInputElement>('input-import');

  let activePeriod: Period = 'monthly';
  let activeCurrency = read<string>(STORAGE_KEYS.CURRENCY) ?? DEFAULT_CURRENCY;

  function applyCurrency(code: string): void {
    const match = CURRENCIES.find(c => c.code === code) ?? CURRENCIES[0];
    currency.setCurrency(match.code, match.locale);
    btn.currency.textContent = match.code;
  }

  let toastTimer: ReturnType<typeof setTimeout> | null = null;

  function showToast(msg = 'Transaction deleted.'): void {
    const msgEl = el.undoToast.querySelector('.toast__message');
    if (msgEl) msgEl.textContent = msg;
    if (toastTimer) clearTimeout(toastTimer);
    el.undoToast.classList.remove('toast--hidden');
    el.undoToast.removeAttribute('aria-hidden');
    toastTimer = setTimeout(hideToast, 5000);
  }

  function hideToast(): void {
    el.undoToast.classList.add('toast--hidden');
    el.undoToast.setAttribute('aria-hidden', 'true');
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

  let cachedExpenses: Transaction[] = [];
  let refreshSeq = 0;

  function render(): void {
    const filtered = applyPeriodFilter(cachedExpenses, activePeriod);

    const total = filter.sum(filtered);
    el.total.textContent       = currency.format(total);
    el.topCat.textContent      = topCategory(filtered);
    el.count.textContent       = String(filtered.length);
    el.cardPeriod.textContent  = periodLabel(activePeriod);
    el.cardCount.textContent   = periodLabel(activePeriod);
    el.period.textContent      = periodLabel(activePeriod);
    el.txCount.textContent     = `${filtered.length} expense${filtered.length !== 1 ? 's' : ''}`;

    renderRows(filtered);
    el.empty.classList.toggle('empty-state--hidden', filtered.length > 0);
    el.empty.setAttribute('aria-hidden', filtered.length > 0 ? 'true' : 'false');
  }

  async function refresh(): Promise<void> {
    const seq = ++refreshSeq;
    let all: Transaction[];
    try {
      all = await repo.getAll();
    } catch (err) {
      console.error('[expenses] failed to load transactions', err);
      showToast('Could not load transactions — check your connection and try again.');
      return;
    }
    if (seq !== refreshSeq) return; // a newer refresh() already landed; drop this stale response
    cachedExpenses = filter.byType(all, 'expense');
    render();
  }

  function renderRows(txs: Transaction[]): void {
    el.txBody.textContent = '';
    for (const tx of txs) el.txBody.appendChild(buildRow(tx));
  }

  function buildRow(tx: Transaction): HTMLTableRowElement {
    const tr = document.createElement('tr');
    tr.className = 'tx-row tx-row--expense';
    tr.dataset['id'] = tx.id;

    function renderReadOnly(): void {
      tr.innerHTML = '';

      const cell = (cls: string, text: string, label: string): HTMLTableCellElement => {
        const td = document.createElement('td');
        td.className = cls;
        td.textContent = text;
        td.setAttribute('data-label', label);
        return td;
      };

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn--edit';
      editBtn.setAttribute('aria-label', `Edit: ${tx.description}`);
      editBtn.innerHTML = ICONS.edit;
      editBtn.addEventListener('click', () => renderEditMode());

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn--delete';
      delBtn.setAttribute('aria-label', `Delete: ${tx.description}`);
      delBtn.innerHTML = ICONS.delete;
      delBtn.addEventListener('click', () => onDelete(tx.id));

      const tdActions = document.createElement('td');
      tdActions.className = 'col-actions';
      tdActions.appendChild(editBtn);
      tdActions.appendChild(delBtn);

      tr.append(
        cell('col-desc',     tx.description, 'Description'),
        cell('col-amount',   currency.format(tx.amount), 'Amount'),
        cell('col-category', tx.category ?? '—', 'Category'),
        cell('col-date',     formatDateShort(tx.date), 'Date'),
        tdActions,
      );
    }

    function renderEditMode(): void {
      tr.innerHTML = '';

      // Render inline input controls for row editing
      const tdDesc = document.createElement('td');
      tdDesc.className = 'col-desc';
      tdDesc.setAttribute('data-label', 'Description');
      const inputDesc = document.createElement('input');
      inputDesc.type = 'text';
      inputDesc.className = 'entry-input';
      inputDesc.value = tx.description;
      tdDesc.appendChild(inputDesc);

      const tdAmount = document.createElement('td');
      tdAmount.className = 'col-amount';
      tdAmount.setAttribute('data-label', 'Amount');
      const inputAmount = document.createElement('input');
      inputAmount.type = 'number';
      inputAmount.className = 'entry-input entry-input--amount';
      inputAmount.step = '0.01';
      inputAmount.value = String(tx.amount);
      tdAmount.appendChild(inputAmount);

      const tdCategory = document.createElement('td');
      tdCategory.className = 'col-category';
      tdCategory.setAttribute('data-label', 'Category');
      const inputCategory = document.createElement('input');
      inputCategory.type = 'text';
      inputCategory.className = 'entry-select';
      inputCategory.autocomplete = 'off';
      const rowCategoryListId = `edit-category-options-${tx.id}`;
      inputCategory.setAttribute('list', rowCategoryListId);
      const rowCategoryList = document.createElement('datalist');
      rowCategoryList.id = rowCategoryListId;
      for (const cat of getCategoryOptions('expense')) {
        const opt = document.createElement('option');
        opt.value = cat;
        rowCategoryList.appendChild(opt);
      }
      inputCategory.value = tx.category;
      tdCategory.appendChild(inputCategory);
      tdCategory.appendChild(rowCategoryList);

      const tdDate = document.createElement('td');
      tdDate.className = 'col-date';
      tdDate.setAttribute('data-label', 'Date');
      const inputDate = document.createElement('input');
      inputDate.type = 'date';
      inputDate.className = 'entry-input';
      inputDate.value = tx.date;
      tdDate.appendChild(inputDate);

      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'btn btn--save';
      saveBtn.setAttribute('aria-label', 'Save changes');
      saveBtn.innerHTML = ICONS.save;
      saveBtn.addEventListener('click', async () => {
        const newDesc = inputDesc.value.trim();
        const newAmount = inputAmount.value.trim();
        const newCat = inputCategory.value.trim();
        const newDate = inputDate.value;

        const err = validate({ desc: newDesc, amount: newAmount, date: newDate });
        if (err) { showError(err); return; }
        hideError();

        const oldTx = { ...tx };
        const updated = await repo.update(tx.id, {
          description: newDesc,
          amount: parseFloat(newAmount),
          category: newCat as Transaction['category'],
          date: newDate,
        });

        if (updated) {
          rememberCategory(newCat);
          history.push({ kind: 'update', oldTx });
          showToast('Transaction updated.');
          await refresh();
        } else {
          showError('Could not save changes — check your connection and try again.');
        }
      });

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn btn--cancel';
      cancelBtn.setAttribute('aria-label', 'Cancel editing');
      cancelBtn.innerHTML = ICONS.cancel;
      cancelBtn.addEventListener('click', () => {
        hideError();
        renderReadOnly();
      });

      const tdActions = document.createElement('td');
      tdActions.className = 'col-actions';
      tdActions.appendChild(saveBtn);
      tdActions.appendChild(cancelBtn);

      [inputDesc, inputAmount, inputCategory, inputDate].forEach(inp => {
        inp.addEventListener('keydown', (e: Event) => {
          const ke = e as KeyboardEvent;
          if (ke.key === 'Enter') {
            e.preventDefault();
            saveBtn.click();
          } else if (ke.key === 'Escape') {
            e.preventDefault();
            cancelBtn.click();
          }
        });
      });

      tr.append(tdDesc, tdAmount, tdCategory, tdDate, tdActions);
    }

    renderReadOnly();
    return tr;
  }

  async function onAdd(): Promise<void> {
    hideError();
    const desc   = input.desc.value.trim();
    const amount = input.amount.value.trim();
    const type   = 'expense';
    const cat    = input.category.value.trim() || 'Other';
    const date   = input.date.value;

    const err = validate({ desc, amount, date });
    if (err) { showError(err); input.desc.focus(); return; }

    let tx: Transaction;
    try {
      tx = await repo.add({ description: desc, amount: parseFloat(amount), type, category: cat as Transaction['category'], date });
    } catch (e) {
      console.error('[expenses] failed to add transaction', e);
      showError('Could not save — check your connection and try again.');
      return;
    }
    rememberCategory(cat);
    history.push({ kind: 'create', id: tx.id });

    input.desc.value = '';
    input.amount.value = '';
    input.category.value = '';
    input.desc.focus();
    await refresh();
  }

  async function onDelete(id: string): Promise<void> {
    const tx = await repo.remove(id);
    if (!tx) {
      showToast('Could not delete — check your connection and try again.');
      return;
    }
    history.push({ kind: 'delete', tx });
    await refresh();
    showToast();
  }

  async function onUndo(): Promise<void> {
    const action = history.pop();
    if (!action) return;
    let ok: unknown;
    if (action.kind === 'delete') ok = await repo.restore(action.tx);
    else if (action.kind === 'update') {
      const { id: _id, createdAt: _createdAt, ...data } = action.oldTx;
      ok = await repo.update(action.oldTx.id, data);
    } else ok = await repo.remove(action.id);
    if (!ok) {
      showToast('Could not undo — check your connection and try again.');
      return;
    }
    hideToast();
    await refresh();
  }

  function onCurrencyToggle(): void {
    activeCurrency = activeCurrency === 'CAD' ? 'USD' : 'CAD';
    write(STORAGE_KEYS.CURRENCY, activeCurrency);
    applyCurrency(activeCurrency);
    render(); // formatting-only change — re-render cached data, no refetch
  }

  async function onExport(): Promise<void> {
    const expenses = filter.byType(await repo.getAll(), 'expense');
    const filtered = applyPeriodFilter(expenses, activePeriod);
    exportTransactionsToExcel(filtered, 'mishamath-expenses');
  }

  async function onImportFile(): Promise<void> {
    const file = importInput.files?.[0];
    if (!file) return;

    // Forced to 'expense' — this page is expense-only regardless of what the file's Type column says.
    let { valid, errors, ambiguousDates } = await parseTransactionsFile(file, 'expense');
    if (ambiguousDates.length) {
      const year = promptYearForAmbiguousDates(ambiguousDates.length);
      if (year != null) {
        ({ valid, errors } = await parseTransactionsFile(file, 'expense', year));
      } else {
        errors = [...errors, ...ambiguousDates];
      }
    }

    for (const tx of valid) {
      await repo.add(tx);
      rememberCategory(tx.category);
    }
    importInput.value = '';
    await refresh();

    if (errors.length) {
      console.warn('[import] skipped rows:', errors);
      showToast(`Imported ${valid.length}, skipped ${errors.length} row(s) — see console for details.`);
    } else {
      showToast(`Imported ${valid.length} expense${valid.length === 1 ? '' : 's'}.`);
    }
  }

  function setActiveTab(period: Period): void {
    activePeriod = period;
    document.querySelectorAll<HTMLButtonElement>('.filter-tab').forEach(tab => {
      const isActive = tab.dataset['filter'] === period;
      tab.classList.toggle('filter-tab--active', isActive);
      tab.setAttribute('aria-pressed', String(isActive));
    });
    render(); // switching the period filter only needs to re-slice cached data
  }

  document.querySelectorAll<HTMLButtonElement>('.filter-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      setActiveTab(tab.dataset['filter'] as Period);
    });
  });

  btn.add.addEventListener('click', onAdd);
  btn.undo.addEventListener('click', onUndo);
  btn.currency.addEventListener('click', onCurrencyToggle);
  btn.export.addEventListener('click', onExport);
  btn.import.addEventListener('click', () => importInput.click());
  importInput.addEventListener('change', onImportFile);

  [input.desc, input.amount, input.category, input.date].forEach(inp =>
    inp.addEventListener('keydown', (e: Event) => {
      if ((e as KeyboardEvent).key === 'Enter') { e.preventDefault(); onAdd(); }
    })
  );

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

  for (const cat of getCategoryOptions('expense')) {
    const opt = document.createElement('option');
    opt.value = cat;
    categoryOptions.appendChild(opt);
  }

  input.date.value = todayISO();
  applyCurrency(activeCurrency);
  setActiveTab('monthly');
  void refresh();
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', runInit);
} else {
  runInit();
}
