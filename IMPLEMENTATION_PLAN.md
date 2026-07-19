# Expense Calculator — Implementation Plan

> **Version:** 0.1.0-alpha | Living document. Update as decisions are made.

---

## Architecture Decisions (Locked In)

| # | Decision | Choice |
|---|---|---|
| Language | TypeScript from the start | `tsc --watch` to compile |
| Pages | Multi-page app (MPA) | Separate HTML per page |
| Storage | `localStorage` for V1 | Repository pattern — swappable |
| V1 Feature | Undo last entry | Stack-based, in-memory |
| CSS | Hand-generated after HTML | Vanilla CSS, no framework |
| Accessibility | WCAG 2.1 AA enforced | Semantic HTML + ARIA |
| Layout | Flexbox + Grid + Tables | Excel-style data entry |
| Auth | Stubbed for future | `auth.service.ts` is a no-op in V1 |

---

## Folder Structure

```
expense-calculator/
├── index.html               ← Dashboard
├── daily.html
├── weekly.html
├── monthly.html
├── budget.html
├── src/
│   ├── core/
│   │   ├── types/           ← Interfaces: Transaction, Budget, User
│   │   ├── constants/       ← Storage keys, categories, thresholds
│   │   └── config/          ← Feature flags (auth, encryption, PWA)
│   ├── auth/                ← STUB: auth.service.ts, auth.guard.ts
│   ├── data/
│   │   ├── db/              ← localStorage adapter (swappable)
│   │   ├── repositories/    ← transaction.repo.ts, budget.repo.ts
│   │   └── filters/         ← Filter by date, type, category
│   ├── modules/             ← One .ts file per HTML page
│   └── shared/
│       ├── components/      ← nav, table, toast, overview-card
│       └── utils/           ← currency, date, validation, undo
├── styles/
│   ├── globals.css          ← Variables, reset, fonts
│   ├── layout.css           ← Grid, nav, page structure
│   ├── components.css       ← Table, cards, forms
│   └── utilities.css        ← Helpers
├── dist/                    ← Compiled JS (auto-generated, don't edit)
├── tsconfig.json
├── package.json
└── .gitignore
```

---

## Build Phases

### ✅ Phase 1 — Scaffold (DONE)
- [x] `package.json`, `tsconfig.json`, `.gitignore`
- [x] All `src/` folders and stub files created
- [x] Core types: `transaction.types.ts`, `budget.types.ts`, `user.types.ts`
- [x] Constants: `app.constants.ts`
- [x] Config: `app.config.ts` (feature flags)
- [x] DB adapter: `local-storage.db.ts`
- [x] Repositories: `transaction.repo.ts`, `budget.repo.ts`
- [x] Filters: `transaction.filter.ts`
- [x] Utils: `currency`, `date`, `validation`, `undo`
- [x] Auth stubs: `auth.service.ts`, `auth.guard.ts`
- [x] Module stubs: dashboard, daily, weekly, monthly, budget

### 🔲 Phase 2 — Install TypeScript
- [ ] Run `npm install` in project folder
- [ ] Run `npm run dev` (`tsc --watch`) — verify it compiles

### 🔲 Phase 3 — HTML Pages
- [ ] `index.html` — Dashboard with skip link, nav, overview table
- [ ] `daily.html`
- [ ] `weekly.html`
- [ ] `monthly.html`
- [ ] `budget.html`

### 🔲 Phase 4 — Dashboard Logic (`dashboard.ts`)
- [ ] Render overview cards (balance, income, expenses)
- [ ] Render Excel-style transaction table
- [ ] Wire up inline row entry (Tab → Enter to add)
- [ ] Wire up delete + undo
- [ ] Connect to `transaction.repo.ts` and `filters`

### 🔲 Phase 5 — CSS (after HTML is complete)
- [ ] `styles/globals.css` — CSS variables, reset, Google Fonts
- [ ] `styles/layout.css` — page grid, navbar
- [ ] `styles/components.css` — table, cards, toasts, forms
- [ ] `styles/utilities.css` — spacing, focus rings, color utils
- [ ] Accessibility: focus styles, aria-live, error colors, contrast ratios

### 🔲 Phase 6 — Remaining Pages
- [ ] Daily view with filter
- [ ] Weekly view with filter
- [ ] Monthly view with filter
- [ ] Budget page with spending pulse

---

## Security Rules (Enforced from Day 1)

1. ❌ Never use `innerHTML` with user input — use `textContent` or `createElement`
2. ✅ Validate all inputs before saving (`validation.utils.ts`)
3. ❌ No `eval()` or `Function()` anywhere
4. ❌ No external CDN scripts in V1
5. ✅ Add CSP `<meta>` tag to every HTML page
6. ✅ `localStorage` data is acceptable for personal trusted-device use
7. 🔲 Future: encrypt with Web Crypto API before publishing

---

## Future Roadmap

| Version | Feature |
|---|---|
| V1.0 | Dashboard, localStorage, undo, Excel table |
| V1.5 | Daily / Weekly / Monthly views, categories |
| V2.0 | Budget envelopes, CSV export, search |
| V3.0 | TypeScript strict, Web Crypto encryption, PWA, publish |
| V4.0 | Auth, backend API, IndexedDB or server DB |
