# Mishamath — Expense Tracker & Budget Manager

A premium personal finance and envelope budgeting application built from scratch with native browser ES Modules, TypeScript, Vanilla CSS, and a Spring Boot + PostgreSQL backend.

> **Note**: Transactions are stored in a self-hosted PostgreSQL database behind a JWT-authenticated Spring Boot API — not a third-party cloud service. Budgets, theme, and currency preference still live in browser `localStorage`. Nothing is sent to any third party except contact-form messages, routed via Formspree.

---

## 🎨 Design Philosophy & Themes

The application implements **Option 2 (The Minimalist Editorial)** from our design system:
*   **Worksheet Aesthetic**: Warm Sand low-contrast background (`#f5f4f0`), pure white cards, crisp stone-toned grid separators, and clean *Outfit* sans-serif typography.
*   **Dual-Theme Switcher**: Fully responsive, persistent light/dark mode switch built using custom CSS properties and a local storage preferences listener.
*   **Zero Loading Flash (FOUC Prevention)**: Deploys a parser-blocking theme script inside `<head>` to synchronously set the theme class before rendering the body, completely eliminating white-to-black flashes on page loads.

---

## 🚀 Key Features

*   **Spreadsheet Data Entry**: Log transactions quickly via worksheet tables. Expenses and earnings are typed contextually.
*   **Accounts & Auth**: Email/password signup and login, JWT-authenticated API, per-user data isolation.
*   **Excel Export & Import**: Export any page's transactions to a real `.xlsx` file; re-import that same file format to bulk-add transactions back, with per-row validation errors.
*   **Custom Categories**: Type a new category on the fly (combobox) — it's remembered for future entries alongside the built-in list.
*   **Multi-Tab State Sync**: Automatically synchronizes currency choice and budget data across multiple active browser windows via storage listeners.
*   **Envelope Budgeting**: Set category spending caps with dynamic warning gauges changing color dynamically: green (safe), orange (warning at 75%), and red (over budget at 100%).
*   **Analytics Dashboard**: Instantly tracks overall net savings, savings rate percentages, and displays category distributions sorted descending with visual ratio indicators.
*   **100% Mobile Responsive**: 
    *   **Stacked Mobile Tables**: Converts wide data grids into touch-friendly stacked vertical block cards under `600px`.
    *   **Hamburger Navigation**: Collapses horizontal tabs into a slide-down absolute drawer menu under `768px` with touch-friendly toggles and outside click detection.
*   **Secure Contact Routing**: Captures messages on a visual contact card and posts them asynchronously to Formspree via AJAX, preventing page reload.
*   **Accessible Outlines**: High-contrast outline focus states, visible tab indexes, and skip-to-content links.

---

## 🛠️ Tech Stack & Architecture

**Frontend**
*   **Structure**: Semantic HTML5 (WCAG 2.1 AA compliant)
*   **Style**: Vanilla CSS (Variables, Grid, Flexbox, Media Queries)
*   **Logic**: TypeScript (Targeting ES2020 modules, no bundler)
*   **Data**: `fetch`-based API client, JWT attached from `localStorage`
*   **Security**: Content Security Policy (CSP) header tags on all templates

**Backend**
*   **Framework**: Spring Boot 3.3.4 (Java 21)
*   **Database**: PostgreSQL — two databases on one server: `mishamath` (transactions) and `customer_master` (users), each with its own Flyway migration path
*   **Auth**: JWT (stateless), passwords hashed with BCrypt

### Folder Architecture
```
expense-calculator/
├── index.html                 # Main Dashboard
├── daily.html / weekly.html   # Period-filtered views
├── budget.html                # Budget envelope limits (localStorage)
├── expenses.html / earnings.html
├── analytics.html
├── login.html / signup.html
├── documentation/             # Project documentation, architecture & roadmaps
│   ├── DESIGN.md
│   ├── IMPLEMENTATION_PLAN.md
│   ├── PROJECT_LOG.md
│   ├── README.md
│   ├── ROADMAP.md
│   └── docs.md
├── src/
│   ├── core/                  # Core types, constants, page configurations
│   ├── data/                  # api-client.ts, repositories, filters
│   ├── auth/                  # auth.service.ts, auth.guard.ts
│   ├── modules/                # Entry files matching each page template
│   └── shared/                 # Common utilities (theme, nav, currency, undo, export, import)
├── styles/                    # globals.css, layout.css, components.css
├── vendor/                    # Locally vendored SheetJS build (CSP-compliant Excel export/import)
├── dist/                      # Compiled browser JS (ES Modules)
└── backend/                   # Spring Boot REST API
    ├── src/main/java/com/mishamath/backend/
    │   ├── auth/               # Signup/login, JWT, user entity
    │   ├── config/             # Datasource, security, JPA config
    │   └── transaction/        # Transaction CRUD
    └── src/main/resources/db/migration/  # Flyway SQL, one folder per datasource
```

---

## 📦 How to Setup & Run

### 1. Backend — Spring Boot API
Requires PostgreSQL running locally with two databases: `mishamath` and `customer_master` (see `PROJECT_LOG.md` Decision #28 for why they're separate). Configure connection details in `backend/src/main/resources/application.yml`, then:
```bash
cd backend
mvn spring-boot:run
```
The API listens on `http://localhost:8080`. Flyway runs migrations automatically on startup for both datasources.

### 2. Frontend — Compile TypeScript
Install dependencies and launch the TypeScript compiler (re-compiles automatically on save):
```bash
npm install
npx tsc --watch
```

### 3. Launch Local HTTP Server
Because the application runs on native browser ES Modules, loading HTML files directly via the file protocol (`file:///path/to/index.html`) will trigger browser CORS restrictions. **You must run the application over a local HTTP server**:

*   **VS Code**: Use the **Live Server** extension and open `index.html`.
*   **Python**: Run this command in the project root folder:
    ```bash
    python -m http.server 5500
    ```
    Then navigate to `http://localhost:5500`.
*   **Node.js**: Use the standard `http-server` package:
    ```bash
    npx http-server -p 5500
    ```
    Then navigate to `http://localhost:5500`.

Sign up for an account at `/signup.html` before using any of the transaction pages — they redirect to `/login.html` if you're not authenticated.
