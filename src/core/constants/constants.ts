export const STORAGE_KEYS = {
  TRANSACTIONS: 'ec_transactions',
  BUDGETS:      'ec_budgets',
  CURRENCY:     'ec_currency',
  AUTH_SESSION: 'ec_auth_session',
} as const;

export const EXPENSE_CATEGORIES = [
  'Food', 'Transport', 'Housing', 'Health',
  'Entertainment', 'Education', 'Clothing',
  'Utilities', 'Savings', 'Other',
] as const;

export const INCOME_CATEGORIES = [
  'Salary', 'Freelance', 'Investments', 'Gifts',
  'Other',
] as const;

export const CATEGORIES = [
  'Food', 'Transport', 'Housing', 'Health',
  'Entertainment', 'Education', 'Clothing',
  'Utilities', 'Savings',
  'Salary', 'Freelance', 'Investments', 'Gifts',
  'Other',
] as const;

export type Category = typeof CATEGORIES[number];

export const BUDGET_THRESHOLDS = {
  WARNING: 75,
  DANGER:  100,
} as const;

export const CURRENCIES = [
  { code: 'CAD', locale: 'en-CA' },
  { code: 'USD', locale: 'en-US' },
] as const;

export const DEFAULT_CURRENCY = 'CAD';

export const PAGES = {
  DASHBOARD: 'index.html',
  EXPENSES:  'expenses.html',
  EARNINGS:  'earnings.html',
  BUDGET:    'budget.html',
  ANALYTICS: 'analytics.html',
} as const;
