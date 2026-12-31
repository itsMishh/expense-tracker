// Accounts and debts, stored by the API. Unlike transaction.repo.ts, every call rejects
// on failure, so a caller can show the reason the server gave.
import type { Account, NewAccount } from '../../core/types/index.js';
import { apiGet, apiPost, apiPut, apiDelete } from '../db/api-client.js';

export const getAll = (): Promise<Account[]> => apiGet('/accounts');
export const add    = (data: NewAccount): Promise<Account> => apiPost('/accounts', data);
export const update = (id: string, data: Partial<NewAccount>): Promise<Account> => apiPut(`/accounts/${id}`, data);
export const remove = (id: string): Promise<Account> => apiDelete(`/accounts/${id}`);
