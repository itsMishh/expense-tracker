import type { Budget, NewBudget } from '../../core/types/index.js';
import { STORAGE_KEYS } from '../../core/constants/constants.js';
import { generateId } from '../../shared/utils/id.utils.js';
import { read, write } from '../db/local-storage.js';

const KEY = STORAGE_KEYS.BUDGETS;

function load(): Budget[] {
  return read<Budget[]>(KEY) ?? [];
}

function save(data: Budget[]): boolean {
  return write(KEY, data);
}

export function getAll(): Budget[] {
  return load();
}

export function getByCategory(category: string): Budget | null {
  return load().find(b => b.category === category) ?? null;
}

export function add(data: NewBudget): Budget {
  const budget: Budget = {
    ...data,
    id:        generateId('bgt'),
    createdAt: new Date().toISOString(),
  };
  const all = load();
  all.push(budget);
  save(all);
  return budget;
}

export function remove(id: string): boolean {
  const all = load();
  const idx = all.findIndex(b => b.id === id);
  if (idx === -1) return false;
  all.splice(idx, 1);
  return save(all);
}
