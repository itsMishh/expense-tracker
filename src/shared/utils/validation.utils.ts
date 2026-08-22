import { isRealDate } from './date.utils.js';

function checkDesc(v: string): string | null {
  if (!v.trim())         return 'Description cannot be empty.';
  if (v.length > 120)    return 'Description must be 120 characters or fewer.';
  return null;
}

function checkAmount(v: string): string | null {
  const n = parseFloat(v);
  if (isNaN(n))          return 'Amount must be a valid number.';
  if (n <= 0)            return 'Amount must be greater than zero.';
  if (n > 1_000_000)     return 'Amount must be under $1,000,000.';
  return null;
}

function checkDate(v: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return 'Date must be in YYYY-MM-DD format.';
  if (!isRealDate(v))                  return 'Date is not a real calendar date.';
  return null;
}

interface EntryFields { desc: string; amount: string; date: string; }

export function validate(fields: EntryFields): string | null {
  return checkDesc(fields.desc)
    ?? checkAmount(fields.amount)
    ?? checkDate(fields.date);
}

export { checkDesc, checkAmount, checkDate };
