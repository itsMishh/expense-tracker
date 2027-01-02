import * as repo     from '../data/repositories/transaction.repo.js';
import * as accountRepo from '../data/repositories/account.repo.js';
import * as billRepo from '../data/repositories/bill.repo.js';
import * as filter   from '../data/filters/transaction.filter.js';
import * as currency from '../shared/utils/currency.utils.js';
import { read, write } from '../data/db/local-storage.js';
import { todayISO, formatDateShort } from '../shared/utils/date.utils.js';
import { validate } from '../shared/utils/validation.utils.js';
import { STORAGE_KEYS, CURRENCIES, DEFAULT_CURRENCY, EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '../core/constants/constants.js';
import { isTransactionType } from '../core/constants/db.constants.js';
import type { Account, Bill, Transaction } from '../core/types/index.js';
import { initContactForm } from './utils/contact.utils.js';
import { netWorth } from './utils/net-worth.utils.js';
import { billsSummaryLine } from './utils/bills.utils.js';
import { showToast } from './utils/toast.utils.js';
import { initNavbar } from './utils/nav.utils.js';
import { initTheme } from './utils/theme.utils.js';
import { exportTransactionsToExcel } from './utils/export.utils.js';
import { getCategoryOptions, rememberCategory } from './utils/category.utils.js';
import { requireAuth } from '../auth/auth.guard.js';
import { parseTransactionsFile, resolveAmbiguousImportRows } from './utils/import.utils.js';
import { importStatement, isPdf } from './statement/import-statement.js';
import { ICONS } from './utils/icons.utils.js';
import { applyPeriodFilter, periodLabel, periodCountLabel, initPeriodTabs, DEFAULT_PERIOD } from './utils/period.utils.js';
import type { Period } from './utils/period.utils.js';

// An action a toast's "Undo" button can revert. Bound to the specific toast that
// offered it (by value), so overlapping toasts each undo their own action — never
// whatever happens to be on top of a shared stack.
type Undoable =
  | { kind: 'delete'; tx: Transaction }
  | { kind: 'update'; oldTx: Transaction };

export interface PageConfig {
  /** Export every transaction instead of just the visible period (dashboard does this). */
  exportAll?: boolean;
  /** Override the Excel filename (no extension). */
  exportName?: string;
  /** Prompt to resolve ambiguous import dates (year-less / MDY-vs-DMY) instead of skipping them. */
  resolveAmbiguousDates?: boolean;
}

function q<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id) as T | null;
  if (!el) throw new Error(`[page] Missing element: #${id}`);
  return el;
}

export function init(config: PageConfig): void {
  const runInit = () => {
    if (!requireAuth()) return;

    const el = {
      balance:   q('overview-balance'),
      income:    q('overview-income'),
      expenses:  q('overview-expenses'),
      period:    q('current-period'),
      txBody:    q('transaction-body'),
      count:     q('transaction-count'),
      empty:     q('empty-state'),
      errorRow:  q('entry-error-row'),
      errorMsg:  q('entry-error-msg'),
      subIncome:   q('card-sub-income'),
      subExpenses: q('card-sub-expenses'),
    };

    const input = {
      desc:     q<HTMLInputElement>('input-desc'),
      amount:   q<HTMLInputElement>('input-amount'),
      type:     q<HTMLSelectElement>('input-type'),
      category: q<HTMLInputElement>('input-category'),
      date:     q<HTMLInputElement>('input-date'),
    };
    const categoryOptions = q<HTMLDataListElement>('input-category-options');

    const btn = {
      add:      q<HTMLButtonElement>('btn-add'),
      currency: q('btn-currency-toggle'),
      export:   q('btn-export'),
      import:   q('btn-import'),
    };
    const importInput = q<HTMLInputElement>('input-import');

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

    let cachedAll: Transaction[] = [];
    /** null while loading, or if loading failed. */
    let cachedAccounts: Account[] | null = null;
    /** null while loading, or if loading failed. */
    let cachedBills: Bill[] | null = null;
    let refreshSeq = 0;
    let activePeriod: Period = DEFAULT_PERIOD;

    function render(): void {
      const txs = applyPeriodFilter(cachedAll, activePeriod);
      renderCards(txs);
      renderRows(txs);
      renderNetWorth(); // follows the currency toggle
      renderBills();
      const label = periodCountLabel(activePeriod);
      el.period.textContent      = periodLabel(activePeriod);
      el.count.textContent       = `${txs.length} ${label}`;
      el.subIncome.textContent   = label.charAt(0).toUpperCase() + label.slice(1);
      el.subExpenses.textContent = el.subIncome.textContent;
      el.empty.classList.toggle('empty-state--hidden', txs.length > 0);
      el.empty.setAttribute('aria-hidden', txs.length > 0 ? 'true' : 'false');
    }

    function renderNetWorth(): void {
      if (!cachedAccounts) return;
      const { have, owe, net } = netWorth(cachedAccounts);
      const parts = cachedAccounts.length
        ? [`Net worth ${currency.format(net)}`, `You have ${currency.format(have)}`, `You owe ${currency.format(owe)}`]
        : ['Net worth', 'Add your accounts and debts to see it'];
      renderLine('net-worth', parts);
    }

    function renderBills(): void {
      if (cachedBills) renderLine('bills-line', billsSummaryLine(cachedBills, todayISO()));
    }

    function renderLine(id: string, parts: string[]): void {
      q(id).replaceChildren(...parts.map((text) => {
        const span = document.createElement('span');
        span.textContent = text;
        return span;
      }));
    }

    async function loadNetWorth(): Promise<void> {
      try {
        cachedAccounts = await accountRepo.getAll();
        renderNetWorth();
      } catch (err) {
        console.error('[page] failed to load accounts', err);
        q('net-worth').textContent = 'Net worth could not be loaded. Open Accounts to try again.';
      }
    }

    async function loadBills(): Promise<void> {
      try {
        cachedBills = await billRepo.getAll();
        renderBills();
      } catch (err) {
        console.error('[page] failed to load bills', err);
        q('bills-line').textContent = 'Bills could not be loaded. Open Bills to try again.';
      }
    }

    async function refresh(): Promise<void> {
      const seq = ++refreshSeq;
      let all: Transaction[];
      try {
        all = await repo.getAll();
      } catch (err) {
        console.error('[page] failed to load transactions', err);
        showToast('Could not load transactions — check your connection and try again.', { variant: 'error' });
        return;
      }
      if (seq !== refreshSeq) return; // a newer refresh() already landed; drop this stale response
      cachedAll = all;
      render();
    }

    function renderCards(txs: Transaction[]): void {
      const income   = filter.sum(filter.byType(txs, 'income'));
      const expenses = filter.sum(filter.byType(txs, 'expense'));
      const balance  = income - expenses;
      el.income.textContent   = currency.format(income);
      el.expenses.textContent = currency.format(expenses);
      el.balance.textContent  = currency.format(balance);
      el.balance.classList.toggle('value--negative', balance < 0);
    }

    function renderRows(txs: Transaction[]): void {
      el.txBody.textContent = '';
      for (const tx of txs) el.txBody.appendChild(buildRow(tx));
    }

    function buildRow(tx: Transaction): HTMLTableRowElement {
      const tr = document.createElement('tr');
      tr.className = `tx-row tx-row--${tx.type}`;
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

        const badge = document.createElement('span');
        badge.className = `badge badge--${tx.type}`;
        badge.textContent = tx.type === 'expense' ? 'Expense' : 'Income';
        const tdType = document.createElement('td');
        tdType.className = 'col-type';
        tdType.setAttribute('data-label', 'Type');
        tdType.appendChild(badge);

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
          tdType,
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

        const tdType = document.createElement('td');
        tdType.className = 'col-type';
        tdType.setAttribute('data-label', 'Type');
        const selectType = document.createElement('select');
        selectType.className = 'entry-select';
        const optExpense = document.createElement('option');
        optExpense.value = 'expense';
        optExpense.textContent = 'Expense';
        const optIncome = document.createElement('option');
        optIncome.value = 'income';
        optIncome.textContent = 'Income';
        selectType.appendChild(optExpense);
        selectType.appendChild(optIncome);
        selectType.value = tx.type;
        tdType.appendChild(selectType);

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

        function populateCategories(typeValue: string): void {
          rowCategoryList.innerHTML = '';
          const cats = getCategoryOptions(typeValue === 'income' ? 'income' : 'expense');
          for (const cat of cats) {
            const opt = document.createElement('option');
            opt.value = cat;
            rowCategoryList.appendChild(opt);
          }
        }

        selectType.addEventListener('change', () => {
          populateCategories(selectType.value);
        });
        populateCategories(tx.type);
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
          // transactions.type is a CHECK-constrained column — check the value rather
          // than asserting it, so a stale <option> can't reach the database.
          if (!isTransactionType(selectType.value)) { showError('Type must be income or expense.'); return; }
          const newType = selectType.value;
          hideError();

          const oldTx = { ...tx };
          const updated = await repo.update(tx.id, {
            description: newDesc,
            amount: parseFloat(newAmount),
            type: newType,
            category: newCat,
            date: newDate,
          });

          if (updated) {
            rememberCategory(newCat);
            await refresh();
            showToast('Transaction updated.', { action: { label: 'Undo', onClick: () => void revert({ kind: 'update', oldTx }) } });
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

        [inputDesc, inputAmount, selectType, inputCategory, inputDate].forEach(inp => {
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

        tr.append(tdDesc, tdAmount, tdType, tdCategory, tdDate, tdActions);
      }

      renderReadOnly();
      return tr;
    }

    async function onAdd(): Promise<void> {
      if (btn.add.disabled) return;
      hideError();
      const desc   = input.desc.value.trim();
      const amount = input.amount.value.trim();
      const cat    = input.category.value.trim() || 'Other';
      const date   = input.date.value;

      const err = validate({ desc, amount, date });
      if (err) { showError(err); input.desc.focus(); return; }
      if (!isTransactionType(input.type.value)) { showError('Type must be income or expense.'); return; }
      const type = input.type.value;

      btn.add.disabled = true; // a second Enter while saving would add it twice
      try {
        await repo.add({
          description: desc,
          amount: parseFloat(amount),
          type,
          category: cat,
          date,
        });
      } catch (e) {
        console.error('[page] failed to add transaction', e);
        showError('Could not save — check your connection and try again.');
        return;
      } finally {
        btn.add.disabled = false;
      }
      rememberCategory(cat);

      input.desc.value = '';
      input.amount.value = '';
      input.category.value = '';
      input.desc.focus();
      await refresh();
    }

    async function onDelete(id: string): Promise<void> {
      const tx = await repo.remove(id);
      if (!tx) {
        showToast('Could not delete — check your connection and try again.', { variant: 'error' });
        return;
      }
      await refresh();
      showToast('Transaction deleted.', { action: { label: 'Undo', onClick: () => void revert({ kind: 'delete', tx }) } });
    }

    // Reverts one specific action (the one its toast was created for), not "the last thing".
    async function revert(action: Undoable): Promise<void> {
      let ok: unknown;
      if (action.kind === 'delete') {
        ok = await repo.restore(action.tx);
      } else {
        // id/createdAt are server-owned and not part of the update payload.
        const { id: _id, createdAt: _createdAt, ...data } = action.oldTx;
        ok = await repo.update(action.oldTx.id, data);
      }
      if (!ok) {
        showToast('Could not undo — check your connection and try again.', { variant: 'error' });
        return;
      }
      await refresh();
    }

    function onCurrencyToggle(): void {
      activeCurrency = activeCurrency === 'CAD' ? 'USD' : 'CAD';
      write(STORAGE_KEYS.CURRENCY, activeCurrency);
      applyCurrency(activeCurrency);
      render(); // formatting-only change — re-render cached data, no refetch
    }

    async function onExport(): Promise<void> {
      try {
        const all = await repo.getAll();
        const txs = config.exportAll ? all : applyPeriodFilter(all, activePeriod);
        exportTransactionsToExcel(txs, config.exportName ?? 'pennyso-transactions');
      } catch (err) {
        console.error('[page] export failed', err);
        showToast('Could not export — check your connection and try again.', { variant: 'error' });
      }
    }

    async function onImportFile(): Promise<void> {
      const file = importInput.files?.[0];
      if (!file) return;

      try {
        if (isPdf(file)) { await importStatement(file, refresh); return; }
        const first = await parseTransactionsFile(file);
        const { valid, errors } = config.resolveAmbiguousDates
          ? await resolveAmbiguousImportRows(file, first)
          : first;

        // One bad row must not abandon the rest — count what actually landed.
        let imported = 0;
        const failed: string[] = [];
        for (const tx of valid) {
          try {
            await repo.add(tx);
            rememberCategory(tx.category);
            imported++;
          } catch (e) {
            console.error('[import] failed to save row', tx, e);
            failed.push(tx.description);
          }
        }
        await refresh();

        const skipped = errors.length + failed.length;
        if (skipped) {
          console.warn('[import] skipped rows:', errors, 'failed to save:', failed);
          showToast(`Imported ${imported}, skipped ${skipped} row(s) — see console for details.`);
        } else {
          showToast(`Imported ${imported} transaction${imported === 1 ? '' : 's'}.`, { variant: 'success' });
        }
      } catch (err) {
        console.error('[page] import failed', err);
        showToast('Could not read that file — make sure it is a valid spreadsheet or statement.', { variant: 'error' });
      } finally {
        // Always clear, or re-picking the same file fires no change event and Import looks dead.
        importInput.value = '';
      }
    }

    btn.add.addEventListener('click', onAdd);
    btn.currency.addEventListener('click', onCurrencyToggle);
    btn.export.addEventListener('click', onExport);
    btn.import.addEventListener('click', () => importInput.click());
    importInput.addEventListener('change', onImportFile);

    [input.desc, input.amount, input.type, input.category, input.date].forEach(inp =>
      inp.addEventListener('keydown', (e: Event) => {
        if ((e as KeyboardEvent).key === 'Enter') { e.preventDefault(); onAdd(); }
      })
    );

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

    window.addEventListener('storage', (e) => {
      if (e.key === STORAGE_KEYS.TRANSACTIONS || e.key === STORAGE_KEYS.CURRENCY) {
        if (e.key === STORAGE_KEYS.CURRENCY) {
          activeCurrency = read<string>(STORAGE_KEYS.CURRENCY) ?? DEFAULT_CURRENCY;
          applyCurrency(activeCurrency);
        }
        void refresh();
      }
    });

    function syncCategoryDropdown(): void {
      const type = input.type.value === 'income' ? 'income' : 'expense';
      const currentVal = input.category.value;
      const categories = getCategoryOptions(type);

      categoryOptions.innerHTML = '';
      for (const cat of categories) {
        const opt = document.createElement('option');
        opt.value = cat;
        categoryOptions.appendChild(opt);
      }

      // Only reset the typed value if it belonged to the *other* type's built-in list.
      const otherTypeCategories = type === 'income' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
      if ((otherTypeCategories as readonly string[]).includes(currentVal)) {
        input.category.value = '';
      }
    }

    input.type.addEventListener('change', syncCategoryDropdown);

    input.date.value = todayISO();
    applyCurrency(activeCurrency);
    syncCategoryDropdown();

    // After applyCurrency: this paints the starting tab and runs the first render.
    initPeriodTabs(activePeriod, (period) => {
      activePeriod = period;
      render(); // switching the period filter only needs to re-slice cached data
    });

    void refresh();
    void loadNetWorth();
    void loadBills();
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', runInit);
  } else {
    runInit();
  }
}
