// Budgets left in this browser from when they were kept in localStorage. Nothing adds to
// this list any more; it only empties. The key isn't tied to a user and outlives logging
// out, so the budgets in it may belong to whoever used this browser before.
import type { Budget } from '../../core/types/index.js';
import { STORAGE_KEYS } from '../../core/constants/constants.js';
import * as storage from '../db/local-storage.js';

const KEY = STORAGE_KEYS.BUDGETS;

export function getAll(): Budget[] {
  const saved = storage.read<Budget[]>(KEY);
  return Array.isArray(saved) ? saved : [];
}

export function remove(id: string): void {
  const rest = getAll().filter(b => b.id !== id);
  if (rest.length) storage.write(KEY, rest);
  else storage.remove(KEY);
}

/** Undoes remove(). Returns whether the browser accepted it. */
export function restore(budget: Budget): boolean {
  return storage.write(KEY, [...getAll(), budget]);
}
