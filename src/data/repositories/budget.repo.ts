// Budget envelopes, stored by the API. Every call rejects on failure, like account.repo.ts.
import type { Budget, NewBudget } from '../../core/types/index.js';
import { apiGet, apiPost, apiPut, apiDelete } from '../db/api-client.js';

export const getAll = (): Promise<Budget[]> => apiGet('/budgets');
export const add    = (data: NewBudget): Promise<Budget> => apiPost('/budgets', data);
export const update = (id: string, data: Partial<NewBudget>): Promise<Budget> => apiPut(`/budgets/${id}`, data);
export const remove = (id: string): Promise<Budget> => apiDelete(`/budgets/${id}`);
