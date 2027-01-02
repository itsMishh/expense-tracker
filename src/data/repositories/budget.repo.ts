// Budget envelopes, stored by the API. Every call rejects on failure, like account.repo.ts.
import type { Budget, NewBudget } from '../../core/types/index.js';
import { apiGet, apiPost, apiPut, apiDelete } from '../db/api-client.js';

// Lets other open tabs know there's something new to load.
const channel = new BroadcastChannel('pennyso-budgets');

async function announced<T>(change: Promise<T>): Promise<T> {
  const result = await change;
  channel.postMessage('changed');
  return result;
}

export const getAll = (): Promise<Budget[]> => apiGet('/budgets');
export const add    = (data: NewBudget): Promise<Budget> => announced(apiPost('/budgets', data));
export const update = (id: string, data: Partial<NewBudget>): Promise<Budget> => announced(apiPut(`/budgets/${id}`, data));
export const remove = (id: string): Promise<Budget> => announced(apiDelete(`/budgets/${id}`));

/** Calls back when another tab of this browser saved a change. */
export function onChangeInAnotherTab(callback: () => void): void {
  channel.addEventListener('message', callback);
}
