// Budget data shapes.
import type { BudgetPeriod } from '../constants/db.constants.js';

export type { BudgetPeriod };

export interface Budget {
  id:        string;
  category:  string;
  limit:     number;       // Spending cap for this period
  period:    BudgetPeriod;
  createdAt: string;
}

export type NewBudget = Omit<Budget, 'id' | 'createdAt'>;
