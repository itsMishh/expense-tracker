// Accounts page: everything you have, everything you owe, and the difference.
// The two tables are the same component; only the kind and wording differ.
import * as repo from '../../data/repositories/account.repo.js';
import * as currency from '../../shared/utils/currency.utils.js';
import { read, write } from '../../data/db/local-storage.js';
import { requireAuth } from '../../auth/auth.guard.js';
import { ACCOUNT_TYPES, CURRENCIES, DEFAULT_CURRENCY, STORAGE_KEYS } from '../../core/constants/constants.js';
import type { Account, AccountKind, NewAccount } from '../../core/types/index.js';
import { initContactForm } from '../../shared/utils/contact.utils.js';
import { ICONS } from '../../shared/utils/icons.utils.js';
import { initNavbar } from '../../shared/utils/nav.utils.js';
import { netWorth } from '../../shared/utils/net-worth.utils.js';
import { initTheme } from '../../shared/utils/theme.utils.js';
import { showToast } from '../../shared/utils/toast.utils.js';

const MAX_BALANCE = 999_999_999_999.99;

interface Fields {
  name: HTMLInputElement;
  type: HTMLInputElement;
  balance: HTMLInputElement;
}

const inputs = (f: Fields): HTMLInputElement[] => [f.name, f.type, f.balance];

function q<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id) as T | null;
  if (!el) throw new Error(`[accounts] Missing element: #${id}`);
  return el;
}

function reason(err: unknown): string {
  // fetch() rejects with a TypeError when it can't reach the server at all.
  return err instanceof Error && !(err instanceof TypeError) ? err.message : 'check your connection and try again';
}

/** Reads a row of inputs, or returns what's wrong with them. */
function readFields(fields: Fields, kind: AccountKind): NewAccount | string {
  const name = fields.name.value.trim();
  const balance = Number(fields.balance.value);
  if (!name) return 'Give it a name.';
  if (!fields.balance.value.trim() || !Number.isFinite(balance)) return 'Enter the balance as a number.';
  if (Math.abs(balance) > MAX_BALANCE) return 'That balance is too large.';
  return { name, kind, type: fields.type.value.trim() || 'Other', balance: Math.round(balance * 100) / 100 };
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

  // null until the first load succeeds, so a failed load never looks like "you have nothing".
  let accounts: Account[] | null = null;
  let refreshSeq = 0;

  const renderAssets = initTable('asset', 'assets', 'account');
  const renderDebts = initTable('debt', 'debts', 'debt');

  function render(): void {
    if (!accounts) return;
    const { have, owe, net } = netWorth(accounts);
    const netEl = q('overview-net');
    netEl.textContent = currency.format(net);
    netEl.classList.toggle('value--negative', net < 0);
    q('overview-have').textContent = currency.format(have);
    q('overview-owe').textContent = currency.format(owe);
    renderAssets(accounts, have);
    renderDebts(accounts, owe);
  }

  async function refresh(): Promise<void> {
    const seq = ++refreshSeq;
    try {
      const all = await repo.getAll();
      if (seq !== refreshSeq) return; // a newer refresh() already landed
      accounts = all;
      render();
    } catch (err) {
      console.error('[accounts] failed to load', err);
      showToast('Could not load your accounts. Check your connection and try again.', { variant: 'error' });
    }
  }

  /** Wires one table and returns the function that redraws it. */
  function initTable(kind: AccountKind, prefix: string, noun: string): (all: Account[], total: number) => void {
    const body = q(`${prefix}-body`);
    const count = q(`${prefix}-count`);
    const empty = q(`${prefix}-empty`);
    const errorRow = q(`${prefix}-error-row`);
    const errorMsg = q(`${prefix}-error`);
    const addBtn = q<HTMLButtonElement>(`${prefix}-add`);
    const entry: Fields = { name: q(`${prefix}-name`), type: q(`${prefix}-type`), balance: q(`${prefix}-balance`) };
    const balanceLabel = kind === 'asset' ? 'Balance' : 'Owed';

    q(`${prefix}-types`).append(...ACCOUNT_TYPES[kind].map((type) => {
      const opt = document.createElement('option');
      opt.value = type;
      return opt;
    }));

    function showError(msg: string): void {
      errorMsg.textContent = msg;
      errorRow.classList.toggle('entry-error-row--hidden', !msg);
      errorRow.setAttribute('aria-hidden', String(!msg));
    }

    async function onAdd(): Promise<void> {
      if (addBtn.disabled) return;
      const data = readFields(entry, kind);
      if (typeof data === 'string') { showError(data); return; }
      showError('');
      addBtn.disabled = true; // a second Enter while saving would add it twice
      try {
        await repo.add(data);
      } catch (err) {
        console.error('[accounts] failed to add', err);
        showError(`Could not save: ${reason(err)}.`);
        return;
      } finally {
        addBtn.disabled = false;
      }
      for (const field of inputs(entry)) field.value = '';
      entry.name.focus();
      await refresh();
    }

    async function onDelete(account: Account): Promise<void> {
      const { name, type, balance } = account;
      try {
        await repo.remove(account.id);
      } catch (err) {
        console.error('[accounts] failed to delete', err);
        showToast(`Could not delete ${name}. Check your connection and try again.`, { variant: 'error' });
        return;
      }
      await refresh();
      const undo = async (): Promise<void> => {
        try {
          await repo.add({ name, kind, type, balance });
          await refresh();
        } catch (err) {
          console.error('[accounts] failed to undo', err);
          showToast(`Could not bring back ${name}. Check your connection and add it again.`, { variant: 'error' });
        }
      };
      showToast(`${name} deleted.`, { action: { label: 'Undo', onClick: () => void undo() } });
    }

    function buildRow(account: Account): HTMLTableRowElement {
      const tr = document.createElement('tr');
      tr.className = `tx-row tx-row--${kind === 'asset' ? 'income' : 'expense'}`;

      function view(): void {
        const updated = new Date(account.balanceAt)
          .toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' });
        tr.replaceChildren(
          cell('col-desc', 'Name', account.name),
          cell('col-category', 'Type', account.type),
          cell('col-amount', balanceLabel, currency.format(account.balance)),
          cell('col-date', 'Updated', updated),
          cell('col-actions', '',
            iconButton('btn--edit', `Edit: ${account.name}`, ICONS.edit, edit),
            iconButton('btn--delete', `Delete: ${account.name}`, ICONS.delete, () => void onDelete(account))),
        );
      }

      function edit(): void {
        // Copied from the entry row, so limits and suggestions can't differ between them.
        const copy = (source: HTMLInputElement, label: string, value: string): HTMLInputElement => {
          const field = source.cloneNode() as HTMLInputElement;
          field.removeAttribute('id');
          field.setAttribute('aria-label', label);
          field.value = value;
          return field;
        };
        const fields: Fields = {
          name: copy(entry.name, 'Name', account.name),
          type: copy(entry.type, 'Type', account.type),
          balance: copy(entry.balance, balanceLabel, account.balance.toFixed(2)),
        };

        const cancel = (): void => { showError(''); view(); };
        const save = async (): Promise<void> => {
          if (saveBtn.disabled) return;
          const data = readFields(fields, kind);
          if (typeof data === 'string') { showError(data); return; }
          showError('');
          saveBtn.disabled = true;
          try {
            await repo.update(account.id, data);
          } catch (err) {
            console.error('[accounts] failed to update', err);
            showError(`Could not save: ${reason(err)}.`);
            saveBtn.disabled = false;
            return;
          }
          await refresh();
        };
        const saveBtn = iconButton('btn--save', 'Save changes', ICONS.save, () => void save());

        for (const field of inputs(fields)) {
          field.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); void save(); }
            if (e.key === 'Escape') { e.preventDefault(); cancel(); }
          });
        }
        tr.replaceChildren(
          cell('col-desc', 'Name', fields.name),
          cell('col-category', 'Type', fields.type),
          cell('col-amount', balanceLabel, fields.balance),
          cell('col-date', 'Updated', 'Today, once saved'),
          cell('col-actions', '', saveBtn, iconButton('btn--cancel', 'Cancel editing', ICONS.cancel, cancel)),
        );
        // Updating the balance is what people come back to do.
        fields.balance.focus();
        fields.balance.select();
      }

      view();
      return tr;
    }

    addBtn.addEventListener('click', () => void onAdd());
    for (const field of inputs(entry)) {
      field.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); void onAdd(); }
      });
    }

    return (all, total) => {
      const mine = all.filter(a => a.kind === kind);
      body.replaceChildren(...mine.map(buildRow));
      count.textContent = `${mine.length} ${noun}${mine.length === 1 ? '' : 's'}, ${currency.format(total)}`;
      empty.hidden = mine.length > 0;
    };
  }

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
}

// Loaded with type="module", so the document is already parsed by the time this runs.
init();
