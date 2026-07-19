export const STORAGE_KEYS = {
  TRANSACTIONS: 'ec_transactions',
  BUDGETS:      'ec_budgets',
  CURRENCY:     'ec_currency',
  AUTH_SESSION: 'ec_auth_session',
} as const;

export const CATEGORIES = [
  'Food', 'Transport', 'Housing', 'Health',
  'Entertainment', 'Education', 'Clothing',
  'Utilities', 'Savings', 'Other',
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
  DAILY:     'daily.html',
  WEEKLY:    'weekly.html',
  MONTHLY:   'monthly.html',
  BUDGET:    'budget.html',
} as const;
