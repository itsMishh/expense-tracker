# Expense Calculator — Project Log

A complete record of what was built, every decision made, conditions set, and the reasoning behind each one.

---

## Project Identity

| Field | Value |
|---|---|
| Name | Misha's Expense Calculator |
| Version | 0.1.0 |
| Purpose | Personal expense tracking, budgeting, and savings |
| Target User | Single user (personal use), possible future publication |
| Default Currency | CAD, with USD toggle |

---

## Completed Work

### Phase 1 — Project Scaffold

| Item | Status | Files |
|---|---|---|
| Folder structure | ✅ | `src/core/`, `src/data/`, `src/modules/`, `src/shared/`, `src/auth/`, `styles/` |
| TypeScript configuration | ✅ | `tsconfig.json` |
| Package manifest | ✅ | `package.json` |
| Git ignore | ✅ | `.gitignore` |
| Constants (storage keys, categories, currencies, pages) | ✅ | `src/core/constants/constants.ts` |
| Transaction types (Transaction, NewTransaction, TransactionType) | ✅ | `src/core/types/transaction.types.ts` |
| Budget types (Budget, NewBudget, BudgetStatus, BudgetPeriod) | ✅ | `src/core/types/budget.types.ts` |
| User types (User, AuthSession — future auth stubs) | ✅ | `src/core/types/user.types.ts` |
| Types barrel export | ✅ | `src/core/types/index.ts` |
| Feature flags / app config | ✅ | `src/core/config/app.config.ts` |
| Auth service stub | ✅ | `src/auth/auth.service.ts` |
| Auth guard stub | ✅ | `src/auth/auth.guard.ts` |

### Phase 2 — Data Layer + Logic

| Item | Status | Files |
|---|---|---|
| localStorage adapter (read/write/remove/wipe) | ✅ | `src/data/db/local-storage.ts` |
| Transaction repository (add/remove/restore/getAll/getById) | ✅ | `src/data/repositories/transaction.repo.ts` |
| Budget repository (add/remove/getAll/getByCategory) | ✅ | `src/data/repositories/budget.repo.ts` |
| Transaction filters (byDate/byType/byCategory/byDateRange/today/thisWeek/thisMonth/sum) | ✅ | `src/data/filters/transaction.filter.ts` |
| ID generator utility | ✅ | `src/shared/utils/id.utils.ts` |
| Currency formatter (setCurrency/format) | ✅ | `src/shared/utils/currency.utils.ts` |
| Date utilities (todayISO/formatDateDisplay/formatDateShort/getWeekStart/getMonthStart) | ✅ | `src/shared/utils/date.utils.ts` |
| Validation utilities (validate/checkDesc/checkAmount/checkDate) | ✅ | `src/shared/utils/validation.utils.ts` |
| Undo stack (generic class) | ✅ | `src/shared/utils/undo.utils.ts` |
| Dashboard module (full CRUD, undo, currency toggle, rendering) | ✅ | `src/modules/dashboard/dashboard.ts` |
| Shared page module (drives daily/weekly/monthly with one codebase) | ✅ | `src/shared/page.ts` |
| Daily module (6 lines — delegates to page.ts with today filter) | ✅ | `src/modules/daily/daily.ts` |
| Weekly module (6 lines — delegates to page.ts with thisWeek filter) | ✅ | `src/modules/weekly/weekly.ts` |
| Monthly module (6 lines — delegates to page.ts with thisMonth filter) | ✅ | `src/modules/monthly/monthly.ts` |
| Budget module (stub — TODO) | 🔲 | `src/modules/budget/budget.ts` |

### Phase 3 — HTML Pages

| Page | Status | File |
|---|---|---|
| Dashboard (index) | ✅ | `index.html` |
| Daily | ✅ | `daily.html` |
| Weekly | ✅ | `weekly.html` |
| Monthly | ✅ | `monthly.html` |
| Budget | ✅ | `budget.html` |

### Phase 4 — CSS

| Item | Status |
|---|---|
| `styles/globals.css` | 🔲 Not started |
| `styles/layout.css` | 🔲 Not started |
| `styles/components.css` | 🔲 Not started |
| `styles/utilities.css` | 🔲 Not started |

### Code Review + Fixes

| Item | Status |
|---|---|
| Timezone bug in todayISO() and all filter functions | ✅ Fixed |
| Missing .js extensions on all ES module imports | ✅ Fixed |
| Multi-tab localStorage sync | ✅ Fixed |
| Category type duplication removed (single source of truth) | ✅ Fixed |
| generateId() duplication removed (shared utility) | ✅ Fixed |
| DOM queries moved inside DOMContentLoaded | ✅ Fixed |
| Dead code removed (UpdateTransaction type, CURRENCY_LOCALE/CODE, unused canUndo import) | ✅ Fixed |
| Excessive comments pruned across all files | ✅ Done |

---

## Decisions Made

### 1. TypeScript from the start
- **Decision:** Use TypeScript for all logic, compile to JS.
- **Why:** Catches type errors early, self-documenting code, easier refactoring as the project grows.
- **Who decided:** User requested explicitly.

### 2. ES Modules (no bundler)
- **Decision:** Compile to native ES2020 modules. Browser loads them directly via `<script type="module">`.
- **Why:** No build tooling complexity for V1. The user wanted simplicity and control.
- **Trade-off:** Required adding `.js` extensions to every import path manually. TypeScript compiles `import './foo.js'` correctly — it resolves `.js` back to `.ts` during compilation, then outputs `.js` in the compiled output, which is what the browser needs.
- **Who decided:** User chose "esmodules yes" when presented with CommonJS vs ES Modules.

### 3. Separate files per page
- **Decision:** Each HTML page has its own TypeScript module entry point.
- **Why:** User explicitly requested "separate files per page" for clarity and maintainability.
- **Implementation:** `dashboard.ts`, `daily.ts`, `weekly.ts`, `monthly.ts`, `budget.ts` — each loaded by its own HTML page.

### 4. V1 uses localStorage
- **Decision:** All data persisted in `localStorage` via a thin adapter (`local-storage.ts`).
- **Why:** User said "v1 local storage is okay". The adapter pattern means swapping to IndexedDB or a REST API later requires changing only one file.
- **Trade-off:** ~5MB storage limit, no encryption, data lost if browser storage is cleared.

### 5. Two transaction types: Expense and Income
- **Decision:** Only two types. Savings is an income transaction tagged with `Category = 'Savings'`.
- **Why:** Keeps the data model minimal. No separate savings table, no extra complexity.
- **Who decided:** User confirmed when asked "how should savings work?"

### 6. Categories are optional
- **Decision:** Category is an optional field in addition to description, amount, type, and date.
- **Why:** User said "Optional, in addition to description, amount, type, date."
- **Default:** Falls back to `'Other'` if not selected.

### 7. Dashboard shows current month totals
- **Decision:** The dashboard cards (Balance, Income, Expenses) show the current calendar month.
- **Why:** User confirmed "Current month totals" when asked what the dashboard should display.

### 8. Currency: Default CAD, toggle to USD
- **Decision:** Default is CAD. A toggle button switches between CAD and USD. Choice is persisted in localStorage.
- **Why:** User is in Canada (Sheridan College). USD added as a secondary option.
- **Implementation:** `Intl.NumberFormat` with locale-aware formatting. The formatter is standalone — no app-specific imports, reusable in any project.

### 9. Excel-style inline data entry
- **Decision:** New transactions are entered in an inline row at the bottom of the table (in `<tfoot>`), not in a separate form or modal.
- **Why:** User explicitly requested "Excel style layout while entering data like entering data into a table."
- **Implementation:** Input fields sit inside table cells. Press Enter or click ＋ to add.

### 10. Undo last entry
- **Decision:** A generic `UndoStack<T>` class supports undoing both creation and deletion.
- **Why:** User explicitly requested "undo last entry."
- **Implementation:** Stack-based (LIFO). Limit of 10 actions. Delete pushes `{ kind: 'delete', tx }`, create pushes `{ kind: 'create', id }`. Undo pops the last action and reverses it.

### 11. Accessibility enforced
- **Decision:** All pages use semantic HTML, ARIA attributes, skip links, screen-reader-only labels, and proper focus management.
- **Why:** User explicitly said "Enforce Accessibility."
- **Details:** Every input has a `<label>` (sr-only where visual label is redundant), all interactive elements have `aria-label`, live regions use `aria-live="polite"`, delete buttons announce the item name.

### 12. Modern CSS: Flexbox, Grid, and Tables
- **Decision:** Layout uses CSS Grid and Flexbox. Data is presented in `<table>` elements.
- **Why:** User said "use of flex box, grid and tables a lot."
- **Status:** CSS not yet written — HTML structure is ready for it.

### 13. Shared page module (no code duplication)
- **Decision:** Daily, Weekly, and Monthly pages share a single `page.ts` module. Each page module is 6 lines — it calls `init()` with a filter function and labels.
- **Why:** User wanted "centralized global modular code" and "reusable clean code." Duplicating 200 lines of identical logic across 3 pages would violate both principles.
- **Implementation:** `page.ts` exports `init(config: PageConfig)`. Each page passes its own filter: `filter.today()`, `filter.thisWeek()`, `filter.thisMonth()`.

### 14. Category type derived from array (single source of truth)
- **Decision:** `CATEGORIES` is a `const` array. The `Category` type is derived as `typeof CATEGORIES[number]`.
- **Why:** Adding a new category means editing one line. The type updates automatically. No sync issues between runtime values and compile-time types.

### 15. Repository pattern (decoupled from storage)
- **Decision:** Data access goes through repository modules (`transaction.repo.ts`, `budget.repo.ts`) that call the storage adapter. No other code touches `localStorage` directly.
- **Why:** User plans to add auth and a database later. The repo pattern means swapping the storage backend is a one-file change.

### 16. Future auth infrastructure
- **Decision:** Auth service, auth guard, user types, and an `AUTH_SESSION` storage key are stubbed out but not active.
- **Why:** User said "set up the project in a way, there will be auth and authentication in the future." Stubs are in place so the architecture doesn't need restructuring when auth is added.
- **Current behavior:** `isAuthenticated()` always returns `true`. `requireAuth()` is a no-op.

---

## Conditions and Constraints

| Condition | Source | Enforcement |
|---|---|---|
| No bundler in V1 | User decision | ES Modules loaded natively by browser |
| CSS written by tool, not by hand | User: "css entirely generated slowly or after html is done" | CSS phase not yet started |
| No business decisions made by AI | User: "do not make business decisions, ask for confirmations" | Every UX/data choice was confirmed by user |
| Performance optimized | User: "performance centric" | DOM queries cached, `textContent` used over `innerHTML`, no unnecessary re-renders |
| Lightweight, no bloat | User: "no code bloating, no file bloating" | Shared page module, short function names, pruned comments, no unused code |
| Security-conscious | User: "as secure as possible" | CSP headers in all HTML, `autocomplete="off"` on sensitive inputs, future auth stubs ready |
| Humanistic coding style | User: "style of coding, humanistic" | Readable variable names, clean structure, code reads like prose |

---

## Bugs Found and Fixed

### 1. Timezone Bug (Critical)
- **Where:** `date.utils.ts` → `todayISO()`, `getWeekStart()` and `transaction.filter.ts` → `today()`, `thisWeek()`, `thisMonth()`
- **Bug:** Used `new Date().toISOString().slice(0, 10)` which returns the UTC date. At 9 PM EDT (UTC-4), this returns tomorrow's date.
- **Fix:** Replaced with local date construction: `d.getFullYear()-${d.getMonth()+1}-${d.getDate()}`.
- **Locations fixed:** 5 separate call sites across 2 files.

### 2. Missing .js Extensions (Infrastructure)
- **Where:** Every `import` statement across 11 TypeScript files.
- **Bug:** Browsers loading ES modules over HTTP require explicit `.js` file extensions. TypeScript's `tsc` does not add them automatically.
- **Fix:** Added `.js` to every relative import path. TypeScript resolves `'./foo.js'` to `./foo.ts` during compilation, then outputs `./foo.js` — exactly what the browser needs.

### 3. Multi-Tab Storage Desync (Functional)
- **Where:** `dashboard.ts` and `page.ts` (shared module).
- **Bug:** If the app is open in two browser tabs, changes in Tab A are not reflected in Tab B because nothing listens for external `localStorage` changes.
- **Fix:** Added `window.addEventListener('storage', ...)` that refreshes the UI and re-reads currency when another tab modifies `TRANSACTIONS` or `CURRENCY` keys.

### 4. Category Type Duplication
- **Where:** Was defined separately in both `transaction.types.ts` and `constants.ts`.
- **Fix:** Now derived from the `CATEGORIES` array in `constants.ts` using `typeof CATEGORIES[number]`. Re-exported via the types barrel. One source of truth.

### 5. generateId() Duplication
- **Where:** Was copy-pasted in both `transaction.repo.ts` and `budget.repo.ts`.
- **Fix:** Extracted to `src/shared/utils/id.utils.ts`. Both repos import from there.

### 6. DOM Queries at Module Load
- **Where:** `dashboard.ts` originally queried DOM elements at the module's top level, before `DOMContentLoaded` fired.
- **Bug:** Elements would be `null` because the DOM wasn't ready yet.
- **Fix:** All DOM queries moved inside the `DOMContentLoaded` callback.

### 7. Dead Code
- **Removed:** `UpdateTransaction` type (never used), `CURRENCY_LOCALE`/`CURRENCY_CODE` constants (duplicated by `CURRENCIES` array), `canUndo` import (imported but never called).

---

## Finding Investigated and Dismissed

### Overlapping Undo Toast
- **Claim:** Deleting a second item while the first undo toast is active "strands" the first deleted item.
- **Investigation:** The `UndoStack` is a standard LIFO array. Delete A pushes `{delete, A}`. Delete B pushes `{delete, B}`. Stack is `[A, B]`. First undo pops B (restores B). Second undo pops A (restores A). Both items are fully recoverable.
- **Verdict:** Not a bug. The stack correctly handles multiple sequential deletes.

---

## Architecture Diagram

```
index.html ──── dist/modules/dashboard/dashboard.js
daily.html ──── dist/modules/daily/daily.js ──┐
weekly.html ─── dist/modules/weekly/weekly.js ─┤── shared/page.js (shared logic)
monthly.html ── dist/modules/monthly/monthly.js┘
budget.html ─── dist/modules/budget/budget.js (stub)

All modules import from:
├── data/repositories/   (CRUD via storage adapter)
├── data/filters/        (pure filter functions)
├── data/db/             (localStorage adapter)
├── shared/utils/        (currency, date, id, undo, validation)
├── core/constants/      (storage keys, categories, currencies)
└── core/types/          (Transaction, Budget, Category, etc.)
```

---

## File Count Summary

| Layer | Files | Purpose |
|---|---|---|
| HTML pages | 5 | Dashboard, Daily, Weekly, Monthly, Budget |
| CSS files | 4 | globals, layout, components, utilities (empty — Phase 4) |
| TypeScript source | 23 | All application logic |
| Compiled JS output | 23 | `dist/` folder, browser-ready ES modules |
| Config | 3 | `tsconfig.json`, `package.json`, `.gitignore` |

---

## Next Steps

1. **CSS** — `globals.css`, `layout.css`, `components.css`, `utilities.css`
2. **Budget module logic** — envelope CRUD, spending pulse, breakdown table
3. **Testing** — open in browser, verify all 5 pages work end-to-end
