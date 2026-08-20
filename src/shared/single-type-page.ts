// Shared controller for the single-type transaction pages (Expenses, Earnings).
//
// Both pages are the same screen — a period-filtered (All/Daily/Weekly/Monthly),
// single transaction-type table with inline add/edit/delete, undo, currency toggle,
// and Excel import/export — differing only in a handful of values captured by
// SingleTypePageConfig. Each page is a ~15-line config module that calls init() here,
// mirroring how daily/weekly/monthly delegate to page.ts.
//
// This is deliberately NOT page.ts: that controller drives the mixed-type pages
// (dashboard/daily/weekly/monthly), which show a Type column + type selector and
// balance/income/expense cards. These pages have no Type column and their own
// overview cards, so a separate archetype keeps both UIs exactly as they are.

import * as repo     from '../data/repositories/transaction.repo.js';
import * as filter   from '../data/filters/transaction.filter.js';
import * as currency from './utils/currency.utils.js';
import { read, write } from '../data/db/local-storage.js';
import { todayISO, formatDateShort } from './utils/date.utils.js';
import { validate } from './utils/validation.utils.js';
import { STORAGE_KEYS, CURRENCIES, DEFAULT_CURRENCY } from '../core/constants/constants.js';
import type { Transaction } from '../core/types/index.js';
import { initContactForm } from './utils/contact.utils.js';
import { showToast } from './utils/toast.utils.js';
import { initNavbar } from './utils/nav.utils.js';
import { initTheme } from './utils/theme.utils.js';
import { requireAuth } from '../auth/auth.guard.js';
import { exportTransactionsToExcel } from './utils/export.utils.js';
import { getCategoryOptions, rememberCategory } from './utils/category.utils.js';
import { parseTransactionsFile, resolveAmbiguousImportRows } from './utils/import.utils.js';
import { ICONS } from './utils/icons.utils.js';

type Period = 'all' | 'daily' | 'weekly' | 'monthly';

// An action a toast's "Undo" button can revert. Bound to the specific toast that
// offered it (by value), so overlapping toasts each undo their own action — never
// whatever happens to be on top of a shared stack.
type Undoable =
  | { kind: 'delete'; tx: Transaction }
  | { kind: 'update'; oldTx: Transaction };

export interface SingleTypePageConfig {
  /** The only transaction type this page shows/creates ('expense' or 'income'). */
  txType: Transaction['type'];
  /** Singular noun for counts and toasts, e.g. 'expense' or 'earning' (pluralized with +'s'). */
  noun: string;
  /** Excel export filename (no extension), e.g. 'mishamath-expenses'. */
  exportName: string;
  /** Tag used in console messages and missing-element errors, e.g. 'expenses'. */
  logTag: string;
  /** Element id of the second overview card (e.g. 'overview-top-category', 'overview-avg'). */
  secondaryCardId: string;
  /** Computes the second overview card's text from the currently filtered rows. */
  computeSecondary: (filtered: Transaction[]) => string;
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

export function initSingleTypePage(config: SingleTypePageConfig): void {
  const q = <T extends HTMLElement>(id: string): T => {
    const el = document.getElementById(id) as T | null;
    if (!el) throw new Error(`[${config.logTag}] Missing element: #${id}`);
    return el;
  };

  const runInit = () => {
    if (!requireAuth()) return;

    const el = {
      total:      q('overview-total'),
      secondary:  q(config.secondaryCardId),
      count:      q('overview-count'),
      cardPeriod: q('card-period-label'),
      cardCount:  q('card-count-label'),
      period:     q('current-period'),
      txBody:     q('transaction-body'),
      txCount:    q('transaction-count'),
      empty:      q('empty-state'),
      errorRow:   q('entry-error-row'),
      errorMsg:   q('entry-error-msg'),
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

    let cached: Transaction[] = [];
    let refreshSeq = 0;

    function render(): void {
      const filtered = applyPeriodFilter(cached, activePeriod);

      el.total.textContent      = currency.format(filter.sum(filtered));
      el.secondary.textContent  = config.computeSecondary(filtered);
      el.count.textContent      = String(filtered.length);
      el.cardPeriod.textContent = periodLabel(activePeriod);
      el.cardCount.textContent  = periodLabel(activePeriod);
      el.period.textContent     = periodLabel(activePeriod);
      el.txCount.textContent    = `${filtered.length} ${config.noun}${filtered.length !== 1 ? 's' : ''}`;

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
        console.error(`[${config.logTag}] failed to load transactions`, err);
        showToast('Could not load transactions — check your connection and try again.', { variant: 'error' });
        return;
      }
      if (seq !== refreshSeq) return; // a newer refresh() already landed; drop this stale response
      cached = filter.byType(all, config.txType);
      render();
    }

    function renderRows(txs: Transaction[]): void {
      el.txBody.textContent = '';
      for (const tx of txs) el.txBody.appendChild(buildRow(tx));
    }

    function buildRow(tx: Transaction): HTMLTableRowElement {
      const tr = document.createElement('tr');
      tr.className = `tx-row tx-row--${config.txType}`;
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
        for (const cat of getCategoryOptions(config.txType)) {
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
      const cat    = input.category.value.trim() || 'Other';
      const date   = input.date.value;

      const err = validate({ desc, amount, date });
      if (err) { showError(err); input.desc.focus(); return; }

      try {
        await repo.add({ description: desc, amount: parseFloat(amount), type: config.txType, category: cat as Transaction['category'], date });
      } catch (e) {
        console.error(`[${config.logTag}] failed to add transaction`, e);
        showError('Could not save — check your connection and try again.');
        return;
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
        const typed = filter.byType(await repo.getAll(), config.txType);
        const filtered = applyPeriodFilter(typed, activePeriod);
        exportTransactionsToExcel(filtered, config.exportName);
      } catch (err) {
        console.error(`[${config.logTag}] export failed`, err);
        showToast('Could not export — check your connection and try again.', { variant: 'error' });
      }
    }

    async function onImportFile(): Promise<void> {
      const file = importInput.files?.[0];
      if (!file) return;

      try {
        // Forced to config.txType — this page is single-type regardless of what the file's Type column says.
        const first = await parseTransactionsFile(file, config.txType);
        const { valid, errors } = await resolveAmbiguousImportRows(file, first, config.txType);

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
          showToast(`Imported ${imported} ${config.noun}${imported === 1 ? '' : 's'}.`, { variant: 'success' });
        }
      } catch (err) {
        console.error(`[${config.logTag}] import failed`, err);
        showToast('Could not read that file — make sure it is a valid .xlsx spreadsheet.', { variant: 'error' });
      } finally {
        // Always clear, or re-picking the same file fires no change event and Import looks dead.
        importInput.value = '';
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
    btn.currency.addEventListener('click', onCurrencyToggle);
    btn.export.addEventListener('click', onExport);
    btn.import.addEventListener('click', () => importInput.click());
    importInput.addEventListener('change', onImportFile);

    [input.desc, input.amount, input.category, input.date].forEach(inp =>
      inp.addEventListener('keydown', (e: Event) => {
        if ((e as KeyboardEvent).key === 'Enter') { e.preventDefault(); onAdd(); }
      })
    );

    initContactForm();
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

    for (const cat of getCategoryOptions(config.txType)) {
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
}
