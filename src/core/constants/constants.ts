export const STORAGE_KEYS = {
  TRANSACTIONS:      'ec_transactions',
  // Only for moving old budgets into an account. See data/repositories/local-budgets.ts.
  BUDGETS:           'ec_budgets',
  CURRENCY:          'ec_currency',
  AUTH_SESSION:      'ec_auth_session',
  CUSTOM_CATEGORIES: 'ec_custom_categories',
} as const;

export const EXPENSE_CATEGORIES = [
  'Food', 'Transport', 'Housing', 'Health',
  'Entertainment', 'Education', 'Clothing',
  'Utilities', 'Savings', 'Debt', 'Other',
] as const;

export const INCOME_CATEGORIES = [
  'Salary', 'Freelance', 'Investments', 'Gifts',
  'Other',
] as const;

// Suggestion lists for the category picker, not a closed set — users can type
// their own (see category.utils.ts). Transaction.category is plain text.
export const CATEGORIES = [
  'Food', 'Transport', 'Housing', 'Health',
  'Entertainment', 'Education', 'Clothing',
  'Utilities', 'Savings', 'Debt',
  'Salary', 'Freelance', 'Investments', 'Gifts',
  'Other',
] as const;

/** Suggestions only: any other type can be typed in. */
export const ACCOUNT_TYPES = {
  asset: [
    'Chequing', 'Savings', 'Cash', 'TFSA', 'RRSP', 'FHSA', 'RESP', 'Investments',
    'Crypto', 'Property', 'Vehicle', 'Other',
  ],
  debt: [
    'Credit card', 'Mortgage', 'Auto loan', 'Student loan', 'Line of credit',
    'Personal loan', 'Taxes owed', 'Other',
  ],
} as const;

export const BUDGET_THRESHOLDS = {
  WARNING: 75,
  DANGER:  100,
} as const;

export const CURRENCIES = [
  { code: 'CAD', locale: 'en-CA' },
  { code: 'USD', locale: 'en-US' },
] as const;

export const DEFAULT_CURRENCY = 'CAD';

// Single source of truth for the backend origin. If this changes, also update
// scripts/sync-csp.js (the CSP connect-src can't read a JS constant — it's
// static markup — so that script re-derives the meta tag from the same value)
// and rerun `npm run sync-csp`.
export const API_ORIGIN = 'http://localhost:8080';

export const PAGES = {
  DASHBOARD: 'index.html',
  EXPENSES:  'expenses.html',
  EARNINGS:  'earnings.html',
  ACCOUNTS:  'accounts.html',
  BILLS:     'bills.html',
  BUDGET:    'budget.html',
  ANALYTICS: 'analytics.html',
  LOGIN:     'login.html',
  SIGNUP:    'signup.html',
} as const;
