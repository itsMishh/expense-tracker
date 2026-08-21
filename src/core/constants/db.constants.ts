// The values the database constrains, mirrored for the browser side.
//
// `transactions.type` is a CHECK-constrained column and `description`/`category`
// are bounded VARCHARs, so a value the schema doesn't recognize isn't a validation
// failure — it reaches Postgres and fails there, surfacing to the user as a 500.
// Everything the frontend puts into one of those columns comes from here.
//
// The authority for these values is the schema itself; the backend mirrors it in
// `backend/src/main/java/com/pennyso/backend/db/DbConstants.java`. When a migration
// widens a CHECK constraint or a column, update the migration, DbConstants.java, and
// this file in the same commit — nothing cross-checks the three automatically.

/** transactions.type — CHECK (type IN (...)), main/V1__init.sql. */
export const TRANSACTION_TYPES = ['expense', 'income'] as const;

/**
 * Budget periods are not a database column yet — budgets still live in
 * localStorage — but `period` decides how a budget's spend is measured, which is
 * the same kind of discriminator, and it moves server-side with the rest of the
 * budget model. It lives here so there is one list to extend when it does.
 */
export const BUDGET_PERIODS = ['monthly', 'weekly'] as const;

/**
 * Column widths, so over-long input is caught before the request is sent.
 *
 * These are ceilings, not the app's own rules: the manual entry form is stricter
 * on purpose (see validation.utils.ts). They exist for the paths that don't go
 * through that form — spreadsheet import above all, where the text comes from a
 * file nobody validated.
 */
export const DB_LIMITS = {
  /** transactions.description VARCHAR(255) */
  DESCRIPTION_MAX: 255,
  /** transactions.category VARCHAR(50) */
  CATEGORY_MAX: 50,
  /** transactions.amount NUMERIC(12,2) — 10 digits left of the decimal point */
  AMOUNT_MAX: 999_999_999.99,
} as const;

export type TransactionType = typeof TRANSACTION_TYPES[number];
export type BudgetPeriod = typeof BUDGET_PERIODS[number];

export function isTransactionType(value: string): value is TransactionType {
  return (TRANSACTION_TYPES as readonly string[]).includes(value);
}
