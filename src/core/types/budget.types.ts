// Budget data shapes.

export type BudgetPeriod = 'monthly' | 'weekly';

export interface Budget {
  id:        string;
  category:  string;
  limit:     number;       // Spending cap for this period
  period:    BudgetPeriod;
  createdAt: string;
}

export type NewBudget = Omit<Budget, 'id' | 'createdAt'>;

/** Computed at runtime — not stored, derived from Budget + Transactions. */
export interface BudgetStatus {
  budget:      Budget;
  spent:       number;
  remaining:   number;
  percentUsed: number;                   // 0–100
  status:      'ok' | 'warning' | 'over';
}
