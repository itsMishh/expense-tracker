// The "Saved only in this browser" list on the budget page. Nothing moves until the user
// asks, because the list may hold someone else's budgets (see local-budgets.ts).
import * as budgetRepo from '../../data/repositories/budget.repo.js';
import * as localBudgets from '../../data/repositories/local-budgets.js';
import * as currency from '../../shared/utils/currency.utils.js';
import type { Budget } from '../../core/types/index.js';
import { ICONS } from '../../shared/utils/icons.utils.js';
import { cell, iconButton, reason } from '../../shared/utils/row.utils.js';
import { showToast } from '../../shared/utils/toast.utils.js';
import { periodName, roundToCents } from './budget-fields.js';

interface Account {
  /** The account's envelopes, or null while they aren't loaded. */
  budgets: () => Budget[] | null;
  /** Loads them again and redraws the page, this list included. Rejects if that fails. */
  reload: () => Promise<void>;
}

/** Returns a function that redraws the list. */
export function initOldBudgets(account: Account): () => void {
  const section = document.getElementById('old-budgets')!;
  const body = document.getElementById('old-budgets-body')!;
  const errorMsg = document.getElementById('old-budgets-error')!;
  const addAllBtn = document.getElementById('old-budgets-add') as HTMLButtonElement;
  let busy = false;

  const inAccount = (old: Budget): Budget | undefined =>
    account.budgets()?.find(b => b.category === old.category);

  function isSame(old: Budget, saved: Budget): boolean {
    return saved.period === old.period && saved.limit === roundToCents(old.limit);
  }

  function showError(msg: string): void {
    errorMsg.textContent = msg;
    errorMsg.hidden = !msg;
  }

  function render(): void {
    const old = localBudgets.getAll();
    section.hidden = old.length === 0;
    addAllBtn.hidden = old.every(inAccount);
    addAllBtn.disabled = busy;
    body.replaceChildren(...old.map(buildRow));
  }

  function buildRow(old: Budget): HTMLTableRowElement {
    const saved = inAccount(old);
    const status = !saved ? 'Not in your account'
      : isSame(old, saved) ? 'Already in your account'
      : `Your account already has ${old.category} at ${currency.format(saved.limit)} ${saved.period}`;

    const actions: HTMLElement[] = [];
    if (!saved) {
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'btn btn--sm';
      addBtn.textContent = 'Add';
      addBtn.disabled = busy;
      addBtn.setAttribute('aria-label', `Add ${old.category} to my account`);
      addBtn.addEventListener('click', () => void move([old]));
      actions.push(addBtn);
    }
    const removeBtn = iconButton('btn--delete', `Remove ${old.category} from this browser`, ICONS.delete, () => onRemove(old));
    removeBtn.disabled = busy;
    actions.push(removeBtn);

    const tr = document.createElement('tr');
    tr.className = 'tx-row';
    tr.append(
      cell('col-category', 'Category', old.category),
      cell('col-period', 'Period', periodName(old.period)),
      cell('col-limit', 'Limit', currency.format(old.limit)),
      cell('budget__status', 'Status', status),
      cell('col-actions', '', ...actions),
    );
    return tr;
  }

  /**
   * Copies budgets to the account, then clears the ones its own list shows were saved. So a
   * reply that got lost can't drop a budget, and trying again can't add it twice.
   */
  async function move(picked: Budget[]): Promise<void> {
    if (busy) return;
    busy = true;
    showError('');
    render();
    let failure: unknown = null;
    try {
      await account.reload();
      for (const old of picked.filter(b => !inAccount(b))) {
        try {
          await budgetRepo.add({ category: old.category, period: old.period, limit: roundToCents(old.limit) });
        } catch (err) {
          console.error('[budget] failed to add an old budget', err);
          failure = err;
        }
      }
      await account.reload();
    } catch (err) {
      console.error('[budget] failed to check the account', err);
      busy = false;
      render();
      showError('Could not reach your account, so these are still only confirmed in this browser. Check your connection and try again. Nothing will be added twice.');
      return;
    }

    const moved = picked.filter(old => {
      const saved = inAccount(old);
      return saved !== undefined && isSame(old, saved);
    });
    for (const old of moved) localBudgets.remove(old.id);
    busy = false;
    render();
    if (moved.length) {
      showToast(`${moved.length} budget${moved.length === 1 ? '' : 's'} added to your account.`, { variant: 'success' });
    }
    if (failure && picked.some(old => !inAccount(old))) {
      showError(`Some could not be saved and are still listed here: ${reason(failure)}.`);
    }
  }

  function onRemove(old: Budget): void {
    const putBack = localBudgets.remove(old.id);
    render();
    showToast(`${old.category} removed from this browser.`, {
      action: {
        label: 'Undo',
        onClick: () => {
          if (!putBack()) showToast(`Could not bring back ${old.category}.`, { variant: 'error' });
          render();
        },
      },
    });
  }

  addAllBtn.addEventListener('click', () => void move(localBudgets.getAll()));
  return render;
}
