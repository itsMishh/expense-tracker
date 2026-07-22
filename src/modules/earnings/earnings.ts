import * as repo     from '../../data/repositories/transaction.repo.js';
import * as filter   from '../../data/filters/transaction.filter.js';
import * as currency from '../../shared/utils/currency.utils.js';
import { read, write } from '../../data/db/local-storage.js';
import { UndoStack }   from '../../shared/utils/undo.utils.js';
import { todayISO, formatDateShort } from '../../shared/utils/date.utils.js';
import { validate } from '../../shared/utils/validation.utils.js';
import { STORAGE_KEYS, CURRENCIES, DEFAULT_CURRENCY, INCOME_CATEGORIES } from '../../core/constants/constants.js';
import type { Transaction } from '../../core/types/index.js';
import { initContactForm } from '../../shared/utils/contact.utils.js';
import { initNavbar } from '../../shared/utils/nav.utils.js';
import { initTheme } from '../../shared/utils/theme.utils.js';

type Period = 'all' | 'daily' | 'weekly' | 'monthly';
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

const history = new UndoStack<Action>(10);

function q<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id) as T | null;
  if (!el) throw new Error(`[earnings] Missing element: #${id}`);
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
  const el = {
    total:      q('overview-total'),
    avg:        q('overview-avg'),
    count:      q('overview-count'),
    cardPeriod: q('card-period-label'),
    cardCount:  q('card-count-label'),
    period:     q('current-period'),
    txBody:     q('transaction-body'),
    txCount:    q('transaction-count'),
    empty:      q('empty-state'),
    undoToast:  q('undo-toast'),
    errorRow:   q('entry-error-row'),
    errorMsg:   q('entry-error-msg'),
  };

  const input = {
    desc:     q<HTMLInputElement>('input-desc'),
    amount:   q<HTMLInputElement>('input-amount'),
    category: q<HTMLSelectElement>('input-category'),
    date:     q<HTMLInputElement>('input-date'),
  };

  const btn = {
    add:      q('btn-add'),
    undo:     q('btn-undo'),
    currency: q('btn-currency-toggle'),
  };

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

  function refresh(): void {
    const income   = filter.byType(repo.getAll(), 'income');
    const filtered = applyPeriodFilter(income, activePeriod);

    const total = filter.sum(filtered);
    const avg   = filtered.length ? total / filtered.length : 0;

    el.total.textContent      = currency.format(total);
    el.avg.textContent        = currency.format(avg);
    el.count.textContent      = String(filtered.length);
    el.cardPeriod.textContent = periodLabel(activePeriod);
    el.cardCount.textContent  = periodLabel(activePeriod);
    el.period.textContent     = periodLabel(activePeriod);
    el.txCount.textContent    = `${filtered.length} earning${filtered.length !== 1 ? 's' : ''}`;

    renderRows(filtered);
    el.empty.classList.toggle('empty-state--hidden', filtered.length > 0);
    el.empty.setAttribute('aria-hidden', filtered.length > 0 ? 'true' : 'false');
  }

  function renderRows(txs: Transaction[]): void {
    el.txBody.textContent = '';
    for (const tx of txs) el.txBody.appendChild(buildRow(tx));
  }

  function buildRow(tx: Transaction): HTMLTableRowElement {
    const tr = document.createElement('tr');
    tr.className = 'tx-row tx-row--income';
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

      // Category Input
      const tdCategory = document.createElement('td');
      tdCategory.className = 'col-category';
      tdCategory.setAttribute('data-label', 'Category');
      const selectCategory = document.createElement('select');
      selectCategory.className = 'entry-select';
      
      const placeholderOpt = document.createElement('option');
      placeholderOpt.value = '';
      placeholderOpt.textContent = '— none —';
      selectCategory.appendChild(placeholderOpt);
      
      for (const cat of INCOME_CATEGORIES) {
        if (cat === 'Other') continue;
        const opt = document.createElement('option');
        opt.value = cat;
        opt.textContent = cat;
        selectCategory.appendChild(opt);
      }
      
      const otherOpt = document.createElement('option');
      otherOpt.value = 'Other';
      otherOpt.textContent = 'Other';
      selectCategory.appendChild(otherOpt);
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
        const newCat = selectCategory.value;
        const newDate = inputDate.value;

        const err = validate({ desc: newDesc, amount: newAmount, date: newDate });
        if (err) { showError(err); return; }
        hideError();

        const oldTx = { ...tx };
        const updated = repo.update(tx.id, {
          description: newDesc,
          amount: parseFloat(newAmount),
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

      [inputDesc, inputAmount, selectCategory, inputDate].forEach(inp => {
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

  function onAdd(): void {
    hideError();
    const desc   = input.desc.value.trim();
    const amount = input.amount.value.trim();
    const type   = 'income';
    const cat    = input.category.value || 'Other';
    const date   = input.date.value;

    const err = validate({ desc, amount, date });
    if (err) { showError(err); input.desc.focus(); return; }

    const tx = repo.add({ description: desc, amount: parseFloat(amount), type, category: cat as Transaction['category'], date });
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

  function setActiveTab(period: Period): void {
    activePeriod = period;
    document.querySelectorAll<HTMLButtonElement>('.filter-tab').forEach(tab => {
      const isActive = tab.dataset['filter'] === period;
      tab.classList.toggle('filter-tab--active', isActive);
      tab.setAttribute('aria-pressed', String(isActive));
    });
    refresh();
  }

  document.querySelectorAll<HTMLButtonElement>('.filter-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      setActiveTab(tab.dataset['filter'] as Period);
    });
  });

  btn.add.addEventListener('click', onAdd);
  btn.undo.addEventListener('click', onUndo);
  btn.currency.addEventListener('click', onCurrencyToggle);

  [input.desc, input.amount, input.category, input.date].forEach(inp =>
    inp.addEventListener('keydown', (e: Event) => {
      if ((e as KeyboardEvent).key === 'Enter') { e.preventDefault(); onAdd(); }
    })
  );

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

  // Populate category options for income
  const placeholderText = input.category.options[0]?.text || '— none —';
  input.category.innerHTML = '';
  
  const placeholderOpt = document.createElement('option');
  placeholderOpt.value = '';
  placeholderOpt.textContent = placeholderText;
  input.category.appendChild(placeholderOpt);
  
  for (const cat of INCOME_CATEGORIES) {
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

  input.date.value = todayISO();
  applyCurrency(activeCurrency);
  setActiveTab('monthly');
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', runInit);
} else {
  runInit();
}
