// Budgets left in this browser from before they were stored by the API. Nothing adds to
// them any more. They can be under two keys:
//   - `ec_budgets:<email>`, this account's own. It may still hold someone else's, because
//     budgets used to be copied into it from the next one.
//   - `ec_budgets`, from before there was a key per account. Nothing says whose they are.
// So both are shown, and added only when asked. A budget leaves both keys once someone adds it to
// their account or removes it, and until then it stays put for its owner to find.
import type { Budget } from '../../core/types/index.js';
import { STORAGE_KEYS } from '../../core/constants/constants.js';
import * as storage from '../db/local-storage.js';
import { scopedKey } from '../db/scoped-storage.js';

function keys(): string[] {
  const own = scopedKey(STORAGE_KEYS.BUDGETS);
  return own ? [own, STORAGE_KEYS.BUDGETS] : [];
}

function read(key: string): Budget[] {
  const saved = storage.read<Budget[]>(key);
  return Array.isArray(saved) ? saved : [];
}

/** For matching `storage` events from another tab. */
export const isLocalBudgetsKey = (key: string | null): boolean => key !== null && keys().includes(key);

export function getAll(): Budget[] {
  // By id, so a budget that was copied from one key to the other is listed once.
  const byId = new Map(keys().flatMap(read).map(b => [b.id, b]));
  return [...byId.values()];
}

/** Returns a function that puts it back where it was, and says whether the browser let it. */
export function remove(id: string): () => boolean {
  const removed: [key: string, budget: Budget][] = [];
  for (const key of keys()) {
    const saved = read(key);
    const budget = saved.find(b => b.id === id);
    if (!budget) continue;
    removed.push([key, budget]);
    const rest = saved.filter(b => b.id !== id);
    if (rest.length) storage.write(key, rest);
    else storage.remove(key);
  }
  return () => removed.map(([key, budget]) => storage.write(key, [...read(key), budget])).every(Boolean);
}
