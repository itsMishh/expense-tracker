// Fixed monthly bills, stored by the API. Every call rejects on failure, like account.repo.ts.
import type { Bill, NewBill } from '../../core/types/index.js';
import { apiGet, apiPost, apiPut, apiDelete } from '../db/api-client.js';

export const getAll = (): Promise<Bill[]> => apiGet('/bills');
/** paidMonths is for undoing a delete; a new bill starts with nothing ticked. */
export const add    = (data: NewBill & Partial<Pick<Bill, 'paidMonths'>>): Promise<Bill> => apiPost('/bills', data);
export const update = (id: string, data: Partial<NewBill>): Promise<Bill> => apiPut(`/bills/${id}`, data);
export const remove = (id: string): Promise<Bill> => apiDelete(`/bills/${id}`);

export function setPaid(id: string, month: string, paid: boolean): Promise<Bill> {
  const path = `/bills/${id}/payments/${month}`;
  return paid ? apiPut(path, {}) : apiDelete(path);
}
