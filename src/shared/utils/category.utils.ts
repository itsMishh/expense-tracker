// Custom category support — lets users type a category that isn't in the
// built-in list. Anything new gets remembered in localStorage so it shows
// up as a suggestion (via <datalist>) everywhere else too.
import { readScoped, writeScoped } from '../../data/db/scoped-storage.js';
import { STORAGE_KEYS, EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '../../core/constants/constants.js';

// Per-account, like budgets: a category someone typed is their own data, and
// should not show up as a suggestion for the next person on this browser.
function getCustomCategories(): string[] {
  return readScoped<string[]>(STORAGE_KEYS.CUSTOM_CATEGORIES) ?? [];
}

const ALL_KNOWN = new Set<string>([...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES]);

/** Remembers a typed category if it isn't already a built-in or previously-saved one. */
export function rememberCategory(cat: string): void {
  const trimmed = cat.trim();
  if (!trimmed || ALL_KNOWN.has(trimmed)) return;

  const custom = getCustomCategories();
  if (custom.includes(trimmed)) return;

  custom.push(trimmed);
  writeScoped(STORAGE_KEYS.CUSTOM_CATEGORIES, custom);
}

/** Full suggestion list for a datalist: built-in categories for the given type, plus any custom ones. */
export function getCategoryOptions(type: 'expense' | 'income'): string[] {
  const base = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  return [...base, ...getCustomCategories()];
}
