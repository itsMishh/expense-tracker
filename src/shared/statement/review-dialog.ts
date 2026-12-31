// The "check before saving" step of a statement import. Reading a PDF is never certain,
// so nothing is saved until the person has seen every row.
//
// Uses <dialog>, which traps focus, closes on Escape and blocks the page behind it
// natively. Styles are in styles/components.css under "Statement review".
import type { NewTransaction } from '../../core/types/index.js';
import { getCategoryOptions } from '../utils/category.utils.js';
import { format } from '../utils/currency.utils.js';
import { formatDateDisplay } from '../utils/date.utils.js';
import { merchantKey } from './categorize.js';
import type { Match } from './duplicates.js';
import type { StatementRow } from './statement-parser.js';

export interface ReviewRow extends StatementRow {
  category: string;
  match: Match;
}

export interface ReviewInput {
  fileName: string;
  rows: ReviewRow[];
  /** Dated lines that couldn't be read, shown so nothing goes missing unnoticed. */
  unread: string[];
  /** Purchase totals the statement prints, to check the rows against. */
  printedTotals: number[];
  /** Saves one transaction and resolves to its id; a rejection keeps the row on screen. */
  save: (tx: NewTransaction) => Promise<string>;
}

interface LiveRow {
  data: ReviewRow;
  tr: HTMLTableRowElement;
  check: HTMLInputElement;
  description: HTMLInputElement;
  category: HTMLInputElement;
  categoryEdited: boolean;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
}

const plural = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`;

/** Compares what was read against the totals printed on the statement, if it prints any. */
function totalsNote(input: ReviewInput): string {
  if (!input.printedTotals.length) return '';
  const found = input.rows.filter(r => r.kind === 'charge').reduce((sum, r) => sum + Math.round(r.amount * 100), 0);
  if (input.printedTotals.some(t => Math.round(t * 100) === found)) {
    return `Purchases add up to ${format(found / 100)}, the same as the total on your statement.`;
  }
  return `Purchases here add up to ${format(found / 100)}, but the statement shows ${format(input.printedTotals[0])}. `
    + 'Fees and interest can explain a difference; otherwise check for a missing row.';
}

/** Resolves to the ids saved, once everything ticked is saved or the person cancels. */
export function reviewStatement(input: ReviewInput): Promise<string[]> {
  return new Promise((resolve) => {
    const saved: string[] = [];
    let saving = false;

    const dialog = make('dialog', 'statement');
    dialog.setAttribute('aria-labelledby', 'statement-title');

    // Card payments stay on the list so the whole statement is visible, but can't be added.
    const canAdd = (row: ReviewRow): boolean => row.kind !== 'payment';
    const title = make('h2', 'statement__title', `${plural(input.rows.length, 'transaction')} found`);
    title.id = 'statement-title';
    const head = make('div', 'statement__head');
    head.append(title, make('p', 'statement__note', `${input.fileName} was read on this device and not uploaded. Untick anything you don't want.`));
    const totals = totalsNote(input);
    if (totals) head.append(make('p', 'statement__note', totals));

    const options = make('datalist');
    options.id = 'statement-categories';
    for (const cat of getCategoryOptions('expense')) {
      const opt = make('option');
      opt.value = cat;
      options.append(opt);
    }

    const table = make('table', 'statement__table');
    const thead = make('thead');
    const headRow = make('tr');
    const all = make('input');
    all.type = 'checkbox';
    all.setAttribute('aria-label', 'Select all');
    const allCell = make('th');
    allCell.append(all);
    headRow.append(allCell, ...['Date', 'Description', 'Category', 'Amount'].map((label) => {
      const th = make('th', label === 'Amount' ? 'statement__amount' : '', label);
      th.scope = 'col';
      return th;
    }));
    thead.append(headRow);
    const tbody = make('tbody');
    table.append(thead, tbody);

    const live: LiveRow[] = input.rows.map((data) => {
      const tr = make('tr', 'statement__row');
      const check = make('input');
      check.type = 'checkbox';
      // Refunds start unticked: they save as income, which should be a deliberate choice.
      check.checked = data.match !== 'same' && data.kind === 'charge';
      check.disabled = !canAdd(data);
      check.setAttribute('aria-label', `Include ${data.description}`);

      const description = make('input', 'entry-input');
      description.type = 'text';
      description.maxLength = 120;
      description.value = data.description;
      description.disabled = !canAdd(data);
      description.setAttribute('aria-label', 'Description');

      const category = make('input', 'entry-select');
      category.type = 'text';
      category.maxLength = 50;
      category.value = canAdd(data) ? data.category : '';
      category.disabled = !canAdd(data);
      category.setAttribute('list', options.id);
      category.setAttribute('aria-label', `Category for ${data.description}`);

      const checkCell = make('td', 'statement__check');
      checkCell.append(check);
      const descCell = make('td', 'statement__desc');
      descCell.append(description);
      const tag = data.kind === 'payment' ? 'Card payment: not added, because the purchases it paid for already count'
        : data.match === 'same' ? 'Already added'
        : data.kind === 'refund' ? 'Refund: saves as income'
        : data.match === 'similar' ? 'You have a similar entry' : '';
      if (tag) descCell.append(make('span', 'statement__tag', tag));
      const catCell = make('td', 'statement__cat');
      catCell.append(category);
      tr.append(checkCell, make('td', 'statement__date', formatDateDisplay(data.date)), descCell, catCell,
        make('td', 'statement__amount', format(data.kind === 'charge' ? data.amount : -data.amount)));
      tbody.append(tr);

      const row: LiveRow = { data, tr, check, description, category, categoryEdited: false };
      check.addEventListener('change', update);
      category.addEventListener('change', () => {
        row.categoryEdited = true;
        // Fixing one coffee fixes them all, except rows already set by hand.
        for (const other of live) {
          if (!other.categoryEdited && other.data.kind === data.kind && merchantKey(other.data.description) === merchantKey(data.description)) {
            other.category.value = category.value;
          }
        }
      });
      return row;
    });

    const error = make('p', 'statement__error');
    error.setAttribute('role', 'alert');
    const summary = make('p', 'statement__summary');
    summary.setAttribute('aria-live', 'polite');
    const cancel = make('button', 'btn', 'Cancel');
    cancel.type = 'button';
    const confirm = make('button', 'btn btn--add', 'Add');
    confirm.type = 'button';
    const foot = make('div', 'statement__foot');
    foot.append(error, summary, cancel, confirm);

    const scroll = make('div', 'statement__scroll');
    scroll.append(table);
    if (input.unread.length) {
      const list = make('ul');
      list.append(...input.unread.map(line => make('li', '', line)));
      const box = make('div', 'statement__unread');
      box.append(make('p', '', `${plural(input.unread.length, 'other dated line')} on the statement, not read as a transaction. If one is a purchase, add it by hand.`), list);
      scroll.append(box);
    }
    dialog.append(head, scroll, options, foot);

    function update(): void {
      const ticked = live.filter(r => r.check.checked);
      const total = ticked.reduce((s, { data }) => s + (data.kind === 'refund' ? -data.amount : data.amount), 0);
      summary.textContent = `${ticked.length} selected, ${format(total)}`;
      confirm.textContent = `Add ${plural(ticked.length, 'transaction')}`;
      confirm.disabled = !ticked.length || saving;
      const available = live.filter(r => canAdd(r.data)).length;
      all.disabled = !available;
      all.checked = available > 0 && ticked.length === available;
      all.indeterminate = ticked.length > 0 && ticked.length < available;
    }

    async function onConfirm(): Promise<void> {
      const ticked = live.filter(r => r.check.checked);
      const unnamed = ticked.find(r => !r.description.value.trim());
      if (unnamed) {
        error.textContent = 'Every selected row needs a description.';
        unnamed.description.focus();
        return;
      }
      saving = true;
      error.textContent = '';
      cancel.disabled = confirm.disabled = true;
      let failed = 0;
      for (const [i, row] of ticked.entries()) {
        confirm.textContent = `Adding ${i + 1} of ${ticked.length}…`;
        try {
          saved.push(await input.save({
            description: row.description.value.trim(),
            amount: row.data.amount,
            type: row.data.kind === 'refund' ? 'income' : 'expense',
            category: (row.category.value.trim() || 'Other') as NewTransaction['category'],
            date: row.data.date,
          }));
          row.tr.remove();
          live.splice(live.indexOf(row), 1);
        } catch (err) {
          console.error('[statement] failed to save row', err);
          failed++;
        }
      }
      saving = false;
      cancel.disabled = false;
      if (!failed) { dialog.close(); return; }
      // Saved rows are gone from the list, so trying again can't add them twice.
      error.textContent = `${plural(failed, 'transaction')} could not be saved. Check your connection and try again.`;
      update();
    }

    all.addEventListener('change', () => {
      for (const row of live) row.check.checked = all.checked && canAdd(row.data);
      update();
    });
    cancel.addEventListener('click', () => dialog.close());
    confirm.addEventListener('click', () => void onConfirm());
    dialog.addEventListener('cancel', (e) => { if (saving) e.preventDefault(); });
    dialog.addEventListener('close', () => { dialog.remove(); resolve(saved); });

    update();
    document.body.append(dialog);
    dialog.showModal();
    confirm.focus();
  });
}
