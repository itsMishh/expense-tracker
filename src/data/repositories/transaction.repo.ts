import type { Transaction, NewTransaction } from '../../core/types/index.js';
import { STORAGE_KEYS } from '../../core/constants/constants.js';
import { generateId } from '../../shared/utils/id.utils.js';
import { read, write } from '../db/local-storage.js';

const KEY = STORAGE_KEYS.TRANSACTIONS;

function load(): Transaction[] {
  return read<Transaction[]>(KEY) ?? [];
}

function save(data: Transaction[]): boolean {
  return write(KEY, data);
}

export function getAll(): Transaction[] {
  return load().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getById(id: string): Transaction | null {
  return load().find(t => t.id === id) ?? null;
}

export function add(data: NewTransaction): Transaction {
  const tx: Transaction = {
    ...data,
    id:        generateId('txn'),
    createdAt: new Date().toISOString(),
  };
  const all = load();
  all.push(tx);
  save(all);
  return tx;
}

export function remove(id: string): Transaction | null {
  const all = load();
  const idx = all.findIndex(t => t.id === id);
  if (idx === -1) return null;
  const [removed] = all.splice(idx, 1);
  save(all);
  return removed;
}

export function restore(tx: Transaction): boolean {
  const all = load();
  all.push(tx);
  return save(all);
}

export function update(id: string, data: Partial<NewTransaction>): Transaction | null {
  const all = load();
  const idx = all.findIndex(t => t.id === id);
  if (idx === -1) return null;
  const updated = { ...all[idx], ...data } as Transaction;
  all[idx] = updated;
  save(all);
  return updated;
}

