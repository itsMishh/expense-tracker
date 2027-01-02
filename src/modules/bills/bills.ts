// Bills page: what you pay every month, what's due next, and what's left after it.
import * as repo from '../../data/repositories/bill.repo.js';
import * as transactionRepo from '../../data/repositories/transaction.repo.js';
import * as filter from '../../data/filters/transaction.filter.js';
import * as currency from '../../shared/utils/currency.utils.js';
import { read, write } from '../../data/db/local-storage.js';
import { requireAuth } from '../../auth/auth.guard.js';
import { CURRENCIES, DEFAULT_CURRENCY, STORAGE_KEYS } from '../../core/constants/constants.js';
import type { Bill, NewBill, Transaction } from '../../core/types/index.js';
import { billsMonth, monthName, statusText } from '../../shared/utils/bills.utils.js';
import type { BillStatus } from '../../shared/utils/bills.utils.js';
import { initContactForm } from '../../shared/utils/contact.utils.js';
import { todayISO } from '../../shared/utils/date.utils.js';
import { ICONS } from '../../shared/utils/icons.utils.js';
import { initNavbar } from '../../shared/utils/nav.utils.js';
import { initTheme } from '../../shared/utils/theme.utils.js';
import { showToast } from '../../shared/utils/toast.utils.js';

const MAX_AMOUNT = 999_999_999.99;

interface Fields {
  name: HTMLInputElement;
  day: HTMLInputElement;
  amount: HTMLInputElement;
}

const inputs = (f: Fields): HTMLInputElement[] => [f.name, f.day, f.amount];

function q<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id) as T | null;
  if (!el) throw new Error(`[bills] Missing element: #${id}`);
  return el;
}

function reason(err: unknown): string {
  // fetch() rejects with a TypeError when it can't reach the server at all.
  return err instanceof Error && !(err instanceof TypeError) ? err.message : 'check your connection and try again';
}

/** Reads a row of inputs, or returns what's wrong with them. */
function readFields(fields: Fields): NewBill | string {
  const name = fields.name.value.trim();
  const dayOfMonth = Number(fields.day.value);
  const amount = Math.round(Number(fields.amount.value) * 100) / 100;
  if (!name) return 'Give it a name.';
  if (!Number.isInteger(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 31) {
    return 'Enter the day it\'s usually due, from 1 to 31.';
  }
  if (!(amount > 0)) return 'Enter an amount above zero.';
  if (amount > MAX_AMOUNT) return 'That amount is too large.';
  return { name, amount, dayOfMonth };
}

function iconButton(cls: string, label: string, icon: string, onClick: () => void): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `btn ${cls}`;
  btn.setAttribute('aria-label', label);
  btn.innerHTML = icon;
  btn.addEventListener('click', onClick);
  return btn;
}

function cell(cls: string, label: string, ...content: (string | HTMLElement)[]): HTMLTableCellElement {
  const td = document.createElement('td');
  td.className = cls;
  if (label) td.setAttribute('data-label', label);
  td.append(...content);
  return td;
}

function init(): void {
  if (!requireAuth()) return;

  // null until the first load succeeds, so a failed load never looks like "you have no bills".
  let bills: Bill[] | null = null;
  let transactions: Transaction[] | null = null;
  let incomeFailed = false;
  let refreshSeq = 0;
  let renderedOn = '';
  /** Rows being edited, by bill id. Kept across redraws, so ticking a bill can't discard them. */
  const editing = new Map<string, HTMLTableRowElement>();

  const body = q('bills-body');
  const errorRow = q('bills-error-row');
  const errorMsg = q('bills-error');
  const addBtn = q<HTMLButtonElement>('bills-add');
  const entry: Fields = { name: q('bills-name'), day: q('bills-day'), amount: q('bills-amount') };

  function showError(msg: string): void {
    errorMsg.textContent = msg;
    errorRow.classList.toggle('entry-error-row--hidden', !msg);
    errorRow.setAttribute('aria-hidden', String(!msg));
  }

  function render(): void {
    if (!bills) return;
    renderedOn = todayISO();
    const { month, lastMonth, statuses, total, unpaid } = billsMonth(bills, renderedOn);
    const name = monthName(month);

    q('overview-total').textContent = currency.format(total);
    q('overview-unpaid-label').textContent = `Still to pay in ${name}`;
    q('overview-unpaid').textContent = currency.format(unpaid);
    q('overview-unpaid-sub').textContent =
      `${currency.format(total)} all bills − ${currency.format(total - unpaid)} ticked as paid`;
    renderLeft(name, total);

    q('bills-paid-heading').textContent = `Paid in ${name}`;
    q('bills-count').textContent = `${bills.length} bill${bills.length === 1 ? '' : 's'}, ${currency.format(total)} per month`;
    q('bills-empty').hidden = bills.length > 0;
    body.replaceChildren(...statuses.map(s => editing.get(s.bill.id) ?? buildRow(s, month, lastMonth)));
  }

  function renderLeft(name: string, total: number): void {
    const value = q('overview-left');
    const sub = q('overview-left-sub');
    const income = transactions && filter.sum(filter.byType(filter.thisMonth(transactions), 'income'));
    const left = income ? Math.round((income - total) * 100) / 100 : null;

    value.textContent = left === null ? '—' : currency.format(left);
    value.classList.toggle('value--negative', left !== null && left < 0);
    if (income) {
      sub.textContent = `${currency.format(income)} income in ${name} − ${currency.format(total)} all bills. Other spending not included`;
    } else if (income === 0) {
      sub.textContent = `Income − all bills. No income added for ${name} yet`;
    } else if (incomeFailed) {
      sub.textContent = 'Your income could not be loaded';
    }
  }

  async function refresh(): Promise<void> {
    const seq = ++refreshSeq;
    try {
      const all = await repo.getAll();
      if (seq !== refreshSeq) return; // a newer refresh() already landed
      bills = all;
      q('bills-failed').hidden = true;
      render();
    } catch (err) {
      console.error('[bills] failed to load', err);
      q('bills-failed').hidden = bills !== null;
      showToast('Could not load your bills. Check your connection and try again.', { variant: 'error' });
    }
  }

  async function loadIncome(): Promise<void> {
    try {
      transactions = await transactionRepo.getAll();
    } catch (err) {
      console.error('[bills] failed to load income', err);
      incomeFailed = true;
    }
    render();
  }

  async function onAdd(): Promise<void> {
    if (addBtn.disabled) return;
    const data = readFields(entry);
    if (typeof data === 'string') { showError(data); return; }
    showError('');
    addBtn.disabled = true; // a second Enter while saving would add it twice
    try {
      await repo.add(data);
    } catch (err) {
      console.error('[bills] failed to add', err);
      showError(`Could not save: ${reason(err)}.`);
      return;
    } finally {
      addBtn.disabled = false;
    }
    for (const field of inputs(entry)) field.value = '';
    entry.name.focus();
    await refresh();
  }

  async function onDelete(bill: Bill): Promise<void> {
    const { name, amount, dayOfMonth } = bill;
    let paidMonths: string[];
    try {
      ({ paidMonths } = await repo.remove(bill.id));
    } catch (err) {
      console.error('[bills] failed to delete', err);
      showToast(`Could not delete ${name}. Check your connection and try again.`, { variant: 'error' });
      return;
    }
    await refresh();
    const undo = async (): Promise<void> => {
      try {
        await repo.add({ name, amount, dayOfMonth, paidMonths });
        await refresh();
      } catch (err) {
        console.error('[bills] failed to undo', err);
        showToast(`Could not bring back ${name}. Check your connection and add it again.`, { variant: 'error' });
      }
    };
    showToast(`${name} deleted.`, { action: { label: 'Undo', onClick: () => void undo() } });
  }

  /** Returns whether it was saved. */
  async function setPaid(bill: Bill, month: string, paid: boolean): Promise<boolean> {
    try {
      await repo.setPaid(bill.id, month, paid);
    } catch (err) {
      console.error('[bills] failed to change paid', err);
      showToast(`Could not save that for ${bill.name}. Check your connection and try again.`, { variant: 'error' });
      return false;
    }
    await refresh();
    // The row was redrawn, maybe in another place, so keep the keyboard on the same bill.
    document.getElementById(`paid-${bill.id}`)?.focus();
    return true;
  }

  function paidCheckbox({ bill, paid }: BillStatus, month: string): HTMLLabelElement {
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.id = `paid-${bill.id}`;
    box.checked = paid;
    box.setAttribute('aria-label', `${bill.name} paid for ${monthName(month)}`);
    box.addEventListener('change', () => {
      box.disabled = true;
      void setPaid(bill, month, box.checked).then((saved) => {
        if (!saved) { box.checked = paid; box.disabled = false; }
      });
    });
    const label = document.createElement('label');
    label.className = 'bills__check';
    label.append(box, 'Paid');
    return label;
  }

  /** Without this, a bill nobody ticked would quietly turn into "due in 30 days" on the 1st. */
  function missedNote(bill: Bill, lastMonth: string): HTMLElement {
    const name = monthName(lastMonth);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn--sm';
    btn.textContent = `Tick ${name}`;
    btn.setAttribute('aria-label', `Tick ${bill.name} as paid for ${name}`);
    btn.addEventListener('click', () => {
      btn.disabled = true;
      void setPaid(bill, lastMonth, true).then((saved) => { if (!saved) btn.disabled = false; });
    });
    const note = document.createElement('span');
    note.className = 'bills__missed';
    note.append(`${name} was never ticked.`, btn);
    return note;
  }

  function buildRow(status: BillStatus, month: string, lastMonth: string): HTMLTableRowElement {
    const { bill, paid, days, missed } = status;
    const tr = document.createElement('tr');
    tr.className = `tx-row ${paid ? 'tx-row--paid' : 'tx-row--expense'}`;

    const text = document.createElement('span');
    text.textContent = statusText(status);
    if (!paid && days < 0) text.className = 'bills__status--overdue';
    if (!paid && days === 0) text.className = 'bills__status--today';
    const statusBox = document.createElement('div');
    statusBox.append(text);
    if (missed) statusBox.append(missedNote(bill, lastMonth));

    tr.append(
      cell('bills__name', 'Name', bill.name),
      cell('bills__day', 'Day of month', String(bill.dayOfMonth)),
      cell('bills__status', 'Status', statusBox),
      cell('col-amount', 'Amount', currency.format(bill.amount)),
      cell('bills__paid', monthName(month), paidCheckbox(status, month)),
      cell('col-actions', '',
        iconButton('btn--edit', `Edit: ${bill.name}`, ICONS.edit, () => edit(tr, bill)),
        iconButton('btn--delete', `Delete: ${bill.name}`, ICONS.delete, () => void onDelete(bill))),
    );
    return tr;
  }

  function edit(tr: HTMLTableRowElement, bill: Bill): void {
    // Copied from the entry row, so limits can't differ between them.
    const copy = (source: HTMLInputElement, label: string, value: string): HTMLInputElement => {
      const field = source.cloneNode() as HTMLInputElement;
      field.removeAttribute('id');
      field.setAttribute('aria-label', label);
      field.value = value;
      return field;
    };
    const fields: Fields = {
      name: copy(entry.name, 'Name', bill.name),
      day: copy(entry.day, 'Day of month', String(bill.dayOfMonth)),
      amount: copy(entry.amount, 'Amount', bill.amount.toFixed(2)),
    };

    const cancel = (): void => { showError(''); editing.delete(bill.id); render(); };
    const save = async (): Promise<void> => {
      if (saveBtn.disabled) return;
      const data = readFields(fields);
      if (typeof data === 'string') { showError(data); return; }
      showError('');
      saveBtn.disabled = true;
      try {
        await repo.update(bill.id, data);
      } catch (err) {
        console.error('[bills] failed to update', err);
        showError(`Could not save: ${reason(err)}.`);
        saveBtn.disabled = false;
        return;
      }
      editing.delete(bill.id);
      await refresh();
    };
    const saveBtn = iconButton('btn--save', 'Save changes', ICONS.save, () => void save());

    for (const field of inputs(fields)) {
      field.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); void save(); }
        if (e.key === 'Escape') { e.preventDefault(); cancel(); }
      });
    }
    editing.set(bill.id, tr);
    tr.replaceChildren(
      cell('bills__name', 'Name', fields.name),
      cell('bills__day', 'Day of month', fields.day),
      cell('bills__status', 'Status', 'Editing'),
      cell('col-amount', 'Amount', fields.amount),
      cell('bills__paid', ''),
      cell('col-actions', '', saveBtn, iconButton('btn--cancel', 'Cancel editing', ICONS.cancel, cancel)),
    );
    fields.amount.focus();
    fields.amount.select();
  }

  addBtn.addEventListener('click', () => void onAdd());
  for (const field of inputs(entry)) {
    field.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); void onAdd(); }
    });
  }

  // A tab left open overnight would otherwise keep saying "due today".
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && renderedOn && renderedOn !== todayISO()) render();
  });

  const currencyBtn = q('btn-currency-toggle');
  function applyCurrency(): void {
    const code = read<string>(STORAGE_KEYS.CURRENCY) ?? DEFAULT_CURRENCY;
    const match = CURRENCIES.find(c => c.code === code) ?? CURRENCIES[0];
    currency.setCurrency(match.code, match.locale);
    currencyBtn.textContent = match.code;
    render();
  }
  currencyBtn.addEventListener('click', () => {
    write(STORAGE_KEYS.CURRENCY, currencyBtn.textContent === 'CAD' ? 'USD' : 'CAD');
    applyCurrency();
  });
  window.addEventListener('storage', (e) => { if (e.key === STORAGE_KEYS.CURRENCY) applyCurrency(); });

  initContactForm();
  initNavbar();
  initTheme();
  applyCurrency();
  void refresh();
  void loadIncome();
}

// Loaded with type="module", so the document is already parsed by the time this runs.
init();
