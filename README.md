# Misha's Expense Tracker & Budget Manager

A premium, private-first personal finance and envelope budgeting application built from scratch with native browser ES Modules, TypeScript, and Vanilla CSS.

> **Note**: This application is entirely client-side. Your financial data is sandboxed in your browser's local storage and never leaves your device.

---

## 🎨 Design Philosophy & Themes

The application implements **Option 2 (The Minimalist Editorial)** from our design system:
*   **Worksheet Aesthetic**: Warm Sand low-contrast background (`#f5f4f0`), pure white cards, crisp stone-toned grid separators, and clean *Outfit* sans-serif typography.
*   **Dual-Theme Switcher**: Fully responsive, persistent light/dark mode switch built using custom CSS properties and a local storage preferences listener.
*   **Zero Loading Flash (FOUC Prevention)**: Deploys a parser-blocking theme script inside `<head>` to synchronously set the theme class before rendering the body, completely eliminating white-to-black flashes on page loads.

---

## 🚀 Key Features

*   **Spreadsheet Data Entry**: Log transactions quickly via worksheet tables. Expenses and earnings are typed contextually.
*   **Multi-Tab State Sync**: Automatically synchronizes data and currency choices across multiple active browser windows via storage listeners.
*   **Envelope Budgeting**: Set category spending caps with dynamic warning gauges changing color dynamically: green (safe), orange (warning at 75%), and red (over budget at 100%).
*   **Analytics Dashboard**: Instantly tracks overall net savings, savings rate percentages, and displays category distributions sorted descending with visual ratio indicators.
*   **100% Mobile Responsive**: 
    *   **Stacked Mobile Tables**: Converts wide data grids into touch-friendly stacked vertical block cards under `600px`.
    *   **Hamburger Navigation**: Collapses horizontal tabs into a slide-down absolute drawer menu under `768px` with touch-friendly toggles and outside click detection.
*   **Secure Contact Routing**: Captures messages on a visual contact card and posts them asynchronously to Formspree (`itsmisha101@gmail.com`) via AJAX, preventing page reload.
*   **Accessible Outlines**: High-contrast outline focus states, visible tab indexes, and skip-to-content links.

---

## 🛠️ Tech Stack & Architecture

*   **Structure**: Semantic HTML5 (WCAG 2.1 AA compliant)
*   **Style**: Vanilla CSS (Variables, Grid, Flexbox, Media Queries)
*   **Logic**: TypeScript (Targeting ES2020 modules)
*   **Database**: Sandboxed Local Storage repository wrapper
*   **Security**: Content Security Policy (CSP) header tags on all templates

### Folder Architecture
```
expense-calculator/
├── index.html               # Main Dashboard
├── daily.html / weekly.html # Period-filtered views
├── budget.html              # Budget envelope limits
├── expenses.html            # Expense log with inline input
├── earnings.html            # Earning log with inline input
├── analytics.html           # Metric statistics & summaries
├── src/
│   ├── core/                # Core types, page configurations
│   ├── data/                # Database adapters, repositories, filters
│   ├── modules/             # Entry files matching each page template
│   └── shared/              # Common utilities (theme, nav, currency, undo)
├── styles/                  # globals.css, layout.css, components.css
└── dist/                    # Compiled browser JS (ES Modules)
```

---

## 📦 How to Setup & Run

### 1. Compile TypeScript
Install dependencies and launch the TypeScript compiler (re-compiles automatically on save):
```bash
# Install dependencies
npm install

# Start compiler
npx tsc --watch
```

### 2. Launch Local HTTP Server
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
