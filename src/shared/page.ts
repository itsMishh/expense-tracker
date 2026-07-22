import * as repo     from '../data/repositories/transaction.repo.js';
import * as filter   from '../data/filters/transaction.filter.js';
import * as currency from '../shared/utils/currency.utils.js';
import { read, write } from '../data/db/local-storage.js';
import { UndoStack } from '../shared/utils/undo.utils.js';
import { todayISO, formatDateShort } from '../shared/utils/date.utils.js';
import { validate } from '../shared/utils/validation.utils.js';
import { STORAGE_KEYS, CURRENCIES, DEFAULT_CURRENCY, EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '../core/constants/constants.js';
import type { Transaction } from '../core/types/index.js';
import { initContactForm } from './utils/contact.utils.js';
import { initNavbar } from './utils/nav.utils.js';
import { initTheme } from './utils/theme.utils.js';

type Action =
  | { kind: 'create'; id: string }
  | { kind: 'delete'; tx: Transaction }
  | { kind: 'update'; oldTx: Transaction };

const ICONS = {
  edit: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>`,
  delete: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>`,
  save: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`,
  cancel: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`
};

export interface PageConfig {
  getTransactions: (all: Transaction[]) => Transaction[];
  countLabel: string;
  periodLabel: string;
}

function q<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id) as T | null;
  if (!el) throw new Error(`[page] Missing element: #${id}`);
  return el;
}

export function init(config: PageConfig): void {
  const runInit = () => {
    const el = {
      balance:   q('overview-balance'),
      income:    q('overview-income'),
      expenses:  q('overview-expenses'),
      period:    q('current-period'),
      txBody:    q('transaction-body'),
      count:     q('transaction-count'),
      empty:     q('empty-state'),
      undoToast: q('undo-toast'),
      errorRow:  q('entry-error-row'),
      errorMsg:  q('entry-error-msg'),
    };

    const input = {
      desc:     q<HTMLInputElement>('input-desc'),
      amount:   q<HTMLInputElement>('input-amount'),
      type:     q<HTMLSelectElement>('input-type'),
      category: q<HTMLSelectElement>('input-category'),
      date:     q<HTMLInputElement>('input-date'),
    };

    const btn = {
      add:      q('btn-add'),
      undo:     q('btn-undo'),
      currency: q('btn-currency-toggle'),
    };

    let activeCurrency = read<string>(STORAGE_KEYS.CURRENCY) ?? DEFAULT_CURRENCY;

    function applyCurrency(code: string): void {
      const match = CURRENCIES.find(c => c.code === code) ?? CURRENCIES[0];
      currency.setCurrency(match.code, match.locale);
      btn.currency.textContent = match.code;
      btn.currency.setAttribute('aria-label', `Currency: ${match.code}. Click to toggle.`);
    }

    const history = new UndoStack<Action>(10);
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

    function refresh(): void {
      const txs = config.getTransactions(repo.getAll());
      renderCards(txs);
      renderRows(txs);
      el.count.textContent = `${txs.length} ${config.countLabel}`;
      el.empty.classList.toggle('empty-state--hidden', txs.length > 0);
      el.empty.setAttribute('aria-hidden', txs.length > 0 ? 'true' : 'false');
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

        // Description Input
        const tdDesc = document.createElement('td');
        tdDesc.className = 'col-desc';
        tdDesc.setAttribute('data-label', 'Description');
        const inputDesc = document.createElement('input');
        inputDesc.type = 'text';
        inputDesc.className = 'entry-input';
        inputDesc.value = tx.description;
        tdDesc.appendChild(inputDesc);

        // Amount Input
        const tdAmount = document.createElement('td');
        tdAmount.className = 'col-amount';
        tdAmount.setAttribute('data-label', 'Amount');
        const inputAmount = document.createElement('input');
        inputAmount.type = 'number';
        inputAmount.className = 'entry-input entry-input--amount';
        inputAmount.step = '0.01';
        inputAmount.value = String(tx.amount);
        tdAmount.appendChild(inputAmount);

        // Type Input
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

        // Category Input
        const tdCategory = document.createElement('td');
        tdCategory.className = 'col-category';
        tdCategory.setAttribute('data-label', 'Category');
        const selectCategory = document.createElement('select');
        selectCategory.className = 'entry-select';
        
        function populateCategories(typeValue: string): void {
          selectCategory.innerHTML = '';
          const cats = typeValue === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
          for (const cat of cats) {
            const opt = document.createElement('option');
            opt.value = cat;
            opt.textContent = cat;
            selectCategory.appendChild(opt);
          }
        }
        
        selectType.addEventListener('change', () => {
          populateCategories(selectType.value);
        });
        populateCategories(tx.type);
        selectCategory.value = tx.category;
        tdCategory.appendChild(selectCategory);

        // Date Input
        const tdDate = document.createElement('td');
        tdDate.className = 'col-date';
        tdDate.setAttribute('data-label', 'Date');
        const inputDate = document.createElement('input');
        inputDate.type = 'date';
        inputDate.className = 'entry-input';
        inputDate.value = tx.date;
        tdDate.appendChild(inputDate);

        // Action Buttons
        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'btn btn--save';
        saveBtn.setAttribute('aria-label', 'Save changes');
        saveBtn.innerHTML = ICONS.save;
        saveBtn.addEventListener('click', () => {
          const newDesc = inputDesc.value.trim();
          const newAmount = inputAmount.value.trim();
          const newType = selectType.value as Transaction['type'];
          const newCat = selectCategory.value;
          const newDate = inputDate.value;

          const err = validate({ desc: newDesc, amount: newAmount, date: newDate });
          if (err) { showError(err); return; }
          hideError();

          const oldTx = { ...tx };
          const updated = repo.update(tx.id, {
            description: newDesc,
            amount: parseFloat(newAmount),
            type: newType,
            category: newCat as Transaction['category'],
            date: newDate,
          });

          if (updated) {
            history.push({ kind: 'update', oldTx });
            showToast('Transaction updated.');
            refresh();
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

        [inputDesc, inputAmount, selectType, selectCategory, inputDate].forEach(inp => {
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

    function onAdd(): void {
      hideError();
      const desc   = input.desc.value.trim();
      const amount = input.amount.value.trim();
      const type   = input.type.value as Transaction['type'];
      const cat    = input.category.value || 'Other';
      const date   = input.date.value;

      const err = validate({ desc, amount, date });
      if (err) { showError(err); input.desc.focus(); return; }

      const tx = repo.add({
        description: desc,
        amount: parseFloat(amount),
        type,
        category: cat as Transaction['category'],
        date,
      });
      history.push({ kind: 'create', id: tx.id });

      input.desc.value = '';
      input.amount.value = '';
      input.category.value = '';
      input.desc.focus();
      refresh();
    }

    function onDelete(id: string): void {
      const tx = repo.remove(id);
      if (!tx) return;
      history.push({ kind: 'delete', tx });
      refresh();
      showToast();
    }

    function onUndo(): void {
      const action = history.pop();
      if (!action) return;
      if (action.kind === 'delete') repo.restore(action.tx);
      else if (action.kind === 'update') repo.update(action.oldTx.id, action.oldTx);
      else repo.remove(action.id);
      hideToast();
      refresh();
    }

    function onCurrencyToggle(): void {
      activeCurrency = activeCurrency === 'CAD' ? 'USD' : 'CAD';
      write(STORAGE_KEYS.CURRENCY, activeCurrency);
      applyCurrency(activeCurrency);
      refresh();
    }

    btn.add.addEventListener('click', onAdd);
    btn.undo.addEventListener('click', onUndo);
    btn.currency.addEventListener('click', onCurrencyToggle);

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
    initContactForm(showToast);
    initNavbar();
    initTheme();

    window.addEventListener('storage', (e) => {
      if (e.key === STORAGE_KEYS.TRANSACTIONS || e.key === STORAGE_KEYS.CURRENCY) {
        if (e.key === STORAGE_KEYS.CURRENCY) {
          activeCurrency = read<string>(STORAGE_KEYS.CURRENCY) ?? DEFAULT_CURRENCY;
          applyCurrency(activeCurrency);
        }
        refresh();
      }
    });

    function syncCategoryDropdown(): void {
      const type = input.type.value;
      const categories = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
      const currentVal = input.category.value;
      const placeholderText = input.category.options[0]?.text || '— none —';
      input.category.innerHTML = '';
      
      const placeholderOpt = document.createElement('option');
      placeholderOpt.value = '';
      placeholderOpt.textContent = placeholderText;
      input.category.appendChild(placeholderOpt);
      
      for (const cat of categories) {
        if (cat === 'Other') continue;
        const opt = document.createElement('option');
        opt.value = cat;
        opt.textContent = cat;
        input.category.appendChild(opt);
      }
      
      const otherOpt = document.createElement('option');
      otherOpt.value = 'Other';
      otherOpt.textContent = 'Other';
      input.category.appendChild(otherOpt);
      
      if (Array.from(input.category.options).some(opt => opt.value === currentVal)) {
        input.category.value = currentVal;
      } else {
        input.category.value = '';
      }
    }

    input.type.addEventListener('change', syncCategoryDropdown);

    input.date.value = todayISO();
    el.period.textContent = config.periodLabel;
    applyCurrency(activeCurrency);
    syncCategoryDropdown();
    refresh();
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', runInit);
  } else {
    runInit();
  }
}
