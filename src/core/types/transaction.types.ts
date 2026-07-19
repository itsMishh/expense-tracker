import type { Category } from '../constants/constants.js';

export type TransactionType = 'expense' | 'income';

export interface Transaction {
  id:          string;
  description: string;
  amount:      number;
  type:        TransactionType;
  category:    Category;
  date:        string;
  createdAt:   string;
}

export type NewTransaction = Omit<Transaction, 'id' | 'createdAt'>;
