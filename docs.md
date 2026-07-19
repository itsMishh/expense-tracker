# Misha's Expense Calculator — Project Documentation

> **Status:** In Development | **Version:** 0.1.0-alpha | **Author:** Misha
> 
> Personal expense tracking and budgeting tool. Client-side only. Built from scratch with HTML, CSS, and JavaScript/TypeScript.

---

## Table of Contents
1. [Project Overview](#project-overview)
2. [Tech Stack](#tech-stack)
3. [Project Structure](#project-structure)
4. [Core Features (V1)](#core-features-v1)
5. [Planned Features (V2+)](#planned-features-v2)
6. [Security Principles](#security-principles)
7. [Data Model](#data-model)
8. [Development Notes](#development-notes)
9. [Future Vision](#future-vision)

---

## Project Overview

A personal expense tracker and budgeting tool built without any frameworks or backend. Everything runs in the browser. Data is stored locally. No accounts. No servers. No third parties.

**Design Philosophy:**
- Privacy-first: your data never leaves your device (for now)
- Simple enough to use daily, powerful enough to actually help
- Built by hand — every line understood

---

## Tech Stack

| Layer | Technology | Reason |
|---|---|---|
| Structure | HTML5 (semantic) | Readable, accessible foundation |
| Logic | Vanilla JS → TypeScript | Start simple, add types when ready |
| Styling | Vanilla CSS (hand-written) | Full control, no framework dependency |
| Storage | `localStorage` (V1) → `IndexedDB` (V2) | No backend required |
| Build | None (V1) → `tsc` or Vite (V2) | Start with zero setup |

---

## Project Structure

```
expense-calculator/
├── index.html          # Main HTML shell
├── app.js              # Core application logic (→ app.ts later)
├── style.css           # Hand-written styles
└── docs.md             # This file
```

**Planned additions:**
```
expense-calculator/
├── index.html
├── src/
│   ├── app.ts          # Entry point
│   ├── types.ts        # TypeScript interfaces (Transaction, Budget, Category)
│   ├── storage.ts      # localStorage / IndexedDB abstraction layer
│   ├── ui.ts           # DOM manipulation functions
│   └── utils.ts        # Formatters, validators, helpers
├── style.css
└── docs.md
```

---

## Core Features (V1)

- [ ] Add income (amount + description + date)
- [ ] Add expense (amount + description + date + optional category)
- [ ] View transaction history (reverse chronological)
- [ ] Dashboard: Total Balance, Total Income, Total Expenses
- [ ] Data persists on page refresh via `localStorage`
- [ ] Delete a transaction
- [ ] Undo last action

---

## Planned Features (V2+)

### Views
- [ ] Daily view — expenses for today only
- [ ] Weekly view — this week's spending
- [ ] Monthly view — full month breakdown

### Budgeting
- [ ] Set a monthly budget per category (Envelope Method)
- [ ] Visual budget meter: green / yellow / red
- [ ] Alert when approaching budget limit

### Data & Portability
- [ ] Export transactions to CSV
- [ ] Import from CSV (bank export support)
- [ ] Monthly PDF summary

### UX Enhancements
- [ ] Quick-add templates (one-click frequent transactions)
- [ ] Search and filter transaction history
- [ ] Tag / category system

### Security (if published)
- [ ] Encrypt `localStorage` data with Web Crypto API
- [ ] PIN/password lock screen
- [ ] Data wipe option

### Progressive Web App
- [ ] `manifest.json` (installable on phone)
- [ ] Service worker (offline support)

---

## Security Principles

> These rules apply from line 1, even before publishing.

1. **Never use `innerHTML` with user input.** Always use `textContent` or `createElement`.
2. **Validate all inputs** before saving: check types, ranges, and empty strings.
3. **No `eval()` or `Function()`.** Ever.
4. **No third-party CDN scripts** in V1. Every dependency is local and understood.
5. **`localStorage` data is NOT encrypted** — this is acceptable for personal, trusted-device use. Plan encryption before publishing.
6. **Content Security Policy (CSP):** Add a `<meta>` CSP header to `index.html` to block inline script injection.

### CSP Header to Add (V1)
```html
<meta http-equiv="Content-Security-Policy" 
      content="default-src 'self'; script-src 'self'; style-src 'self';">
```

---

## Data Model

### Transaction (V1)
```js
{
  id: string,           // Unique ID (e.g., Date.now().toString())
  description: string,  // User-provided label
  amount: number,       // Always positive. Type determines sign.
  type: "expense" | "savings" | "income",
  date: string,         // ISO 8601 format: "2026-07-18"
  category?: string     // Optional in V1, required in V2
}
```

### Budget (V2)
```js
{
  id: string,
  category: string,     // e.g., "Food", "Transport"
  limit: number,        // Monthly cap
  period: "monthly" | "weekly"
}
```

---

## Development Notes

### Key Decisions Log

| Decision | Choice | Reason |
|---|---|---|
| Framework | None | Learning-focused, full control |
| JS vs TS | JS first | Zero setup, migrate when V1 done |
| Storage | `localStorage` | Simple, no backend |
| Page architecture | SPA (TBD) or MPA (TBD) | To be confirmed |
| CSS | Hand-written | Personal preference, full control |

### Rules for Writing `app.js`

- One function = one job (no 100-line "do everything" functions)
- All DOM reads/writes go through dedicated UI functions
- Storage logic is isolated from display logic
- No inline event handlers in HTML (use `addEventListener` in JS)

---

## Future Vision

This project is intentionally small to start. Here is a realistic roadmap:

```
V1.0 — Core (Now)
  └── Add / view / delete transactions
  └── Balance, income, expense totals
  └── localStorage persistence

V1.5 — Polish
  └── Daily / Weekly / Monthly views
  └── Category tagging
  └── Basic budgeting (single total budget)

V2.0 — Power Features
  └── Envelope budgeting per category
  └── CSV import/export
  └── Search + filter

V3.0 — Publish-Ready
  └── TypeScript migration complete
  └── Web Crypto API encryption
  └── PWA (installable, offline-capable)
  └── Accessibility audit (WCAG 2.1 AA)
```

---

*Last updated: 2026-07-18*
