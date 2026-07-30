// Transaction repository — Phase 2: backed by the Spring Boot API instead of localStorage.
// Every function is now async (network round-trip), which is why callers throughout the
// app (page.ts, dashboard.ts, expenses.ts, earnings.ts, analytics.ts, budget.ts) await it.
import type { Transaction, NewTransaction } from '../../core/types/index.js';
import { apiGet, apiPost, apiPut, apiDelete } from '../db/api-client.js';

export async function getAll(): Promise<Transaction[]> {
  return apiGet<Transaction[]>('/transactions');
}

export async function add(data: NewTransaction): Promise<Transaction> {
  return apiPost<Transaction>('/transactions', data);
}

export async function remove(id: string): Promise<Transaction | null> {
  try {
    return await apiDelete<Transaction>(`/transactions/${id}`);
  } catch {
    return null;
  }
}

/**
 * Used by undo-after-delete. The backend assigns a new id to the re-created
 * row (the old one is gone for good), which is fine — the UI just re-fetches
 * and re-renders after this resolves.
 */
export async function restore(tx: Transaction): Promise<boolean> {
  try {
    const { id: _id, createdAt: _createdAt, ...data } = tx;
    await apiPost<Transaction>('/transactions', data);
    return true;
  } catch {
    return false;
  }
}

export async function update(id: string, data: Partial<NewTransaction>): Promise<Transaction | null> {
  try {
    return await apiPut<Transaction>(`/transactions/${id}`, data);
  } catch {
    return null;
  }
}
