import type { TransactionType } from '../constants/db.constants.js';

export type { TransactionType };

export interface Transaction {
  id:          string;
  description: string;
  /**
   * Free text, not a closed set. The built-in lists in constants.ts are
   * suggestions for the category picker — users can type their own, and the
   * backend stores whatever it is given (bounded by DB_LIMITS.CATEGORY_MAX).
   * Typing this as the built-in union would be a lie the code then has to cast
   * its way around on every write.
   */
  category:    string;
  amount:      number;
  type:        TransactionType;
  date:        string;
  createdAt:   string;
}

export type NewTransaction = Omit<Transaction, 'id' | 'createdAt'>;
