# pennySO

[![CI](https://github.com/itsMishh/pennySO/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/itsMishh/pennySO/actions/workflows/ci.yml)

A budgeting app that works like envelopes. Give each category a limit, log what you spend, and see which envelopes are running low before they're empty.

The back end is a Java 21 and Spring Boot REST API on PostgreSQL. The front end is TypeScript with no framework and no bundler.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="documentation/screenshots/budget-dark.png">
  <img src="documentation/screenshots/budget-light.png" alt="The budget page: five envelopes with their limits, amounts spent and progress bars. Entertainment is over its limit and shown in red.">
</picture>

<sub>Sample data.</sub>

[Run it](#run-it) · [How it fits together](#how-it-fits-together) · [Design decisions](#design-decisions) · [Tests](#tests) · [What's not done yet](#whats-not-done-yet)

## What it does

- **Tracks income and expenses** in a table you type straight into, like a spreadsheet, with all-time, daily, weekly and monthly views
- **Warns you early:** an envelope turns orange at 75% of its limit and red at 100%. Envelopes are saved to your account, so they're there on every device
- **Shows where the money goes:** net savings, savings rate and spending by category
- **Adds up your net worth** from the accounts, investments, cash and debts you enter, with the date each balance was last updated
- **Keeps track of fixed monthly bills:** what's due next, what's still to pay this month, and what's left of your income after them. You tick a bill when it's paid; the app never assumes it
- **Reads credit card statements:** import the PDF from your bank, check the list it found, and add the purchases in one go. The PDF is read in the browser and never uploaded. Purchases you've already added are flagged
- **Moves data in and out of Excel**, and tells you which rows failed when an import has errors
- **Undoes deletes**, switches between CAD and USD formatting, and has light and dark themes

<details>
<summary>See the dashboard</summary>
<br>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="documentation/screenshots/dashboard-dark.png">
  <img src="documentation/screenshots/dashboard-light.png" alt="The dashboard: balance, income and expenses for the month above a table of transactions.">
</picture>
</details>

## Run it

You need Docker and a Bash shell (Git Bash or WSL on Windows).

```sh
git clone https://github.com/itsMishh/pennySO.git
cd pennySO
bash scripts/e2e-stack.sh
```

Then open <http://localhost:5500/signup.html> and create an account.

The script starts PostgreSQL, the API and the front end, runs the database migrations, and generates a signing key for login tokens. Use it for the first run instead of `docker compose up`, because the API won't start until that key exists.

To stop everything, run `docker compose down`. Your data stays in a Docker volume.

## How it fits together

```mermaid
flowchart LR
    B[Browser<br>TypeScript, HTML, CSS] -->|JSON + JWT| A[Spring Boot API]
    A -->|transactions, accounts, bills, budgets, tenants| M[(mishamath)]
    A -->|users, signing keys| C[(customer_master)]
```

| Path | What's there |
|---|---|
| [`backend/`](backend/src/main/java/com/pennyso/backend) | The API, in packages by feature: `auth`, `tenant`, `transaction`, `account`, `bill`, `budget` |
| [`backend/.../db/migration/`](backend/src/main/resources/db/migration) | Flyway migrations, one folder per database |
| [`src/`](src) | Front end: `modules` has one entry file per page, `data` talks to the API, `shared` has the common pieces |
| [`tests/e2e/`](tests/e2e) | Playwright tests |

`mishamath` is the project's original name. It lives on as a database name.

**Reading the code?** Start with [`TransactionController`](backend/src/main/java/com/pennyso/backend/transaction/TransactionController.java) and the [tests that try to break it](backend/src/test/java/com/pennyso/backend/transaction/TransactionApiTest.java).

## Design decisions

**Money is stored as exact decimals.** Amounts are `BigDecimal` in Java and `NUMERIC(12, 2)` in PostgreSQL, so nothing is lost to floating-point rounding on the way in or out of the database. The API rejects zero, negative and out-of-range amounts.

**Logins live in their own database.** Emails and password hashes are kept apart from financial data, and each database has its own migrations. The cost is that signup writes to two databases and can't be one transaction, so a half-finished signup is reported as a failure instead of handing back an account that doesn't work.

**Records belong to a tenant, not a user.** Every update and delete checks the tenant first, and another account's transaction returns 404, the same as one that doesn't exist. Today each person has one tenant. A shared household account would mean adding a member, not changing the schema.

**The database checks too.** Each request switches to a restricted PostgreSQL role, so row-level security hides other tenants' transactions even if a query in the API forgets to filter them.

**Login doesn't reveal who has an account.** A wrong password and an unknown email return the same message. The API also does the same BCrypt work for both, so response time doesn't give it away either.

**Signing keys never touch git.** They're read from the database at startup, and the API refuses to start without one.

## Tests

| Layer | Covers | Run it |
|---|---|---|
| API | JUnit against a real PostgreSQL container: validation, forged tokens, requests that arrive at the same moment, and one account trying to read, change or delete another's data | `cd backend && mvn test` |
| Browser | Playwright against the full Docker stack: signup, login, adding, undoing, statement import, accounts and debts, monthly bills, budget envelopes, moving old budgets out of the browser, and account isolation | `npm ci`, `npx playwright install chromium`, then `npm run test:e2e` |

The API tests need JDK 21, Maven and Docker. The browser tests need Node.js 20 and Docker.

GitHub Actions runs both on every pull request, along with a type check and builds of both Docker images.

## What's not done yet

- **Statement import covers credit cards only.** It looks for lines with a date, a description and an amount rather than knowing each bank's layout, so an unusual one may not be read. Scanned statements and bank account statements aren't supported.
- **Ticking a bill doesn't add an expense.** A bill paid by card also arrives with the statement import, so it would count twice. Matching the two isn't built yet.
- **Budgets made before they moved to the database** stay in the browser they were made in until you add them to your account. The Budget page lists them and asks, because on a shared browser they could be someone else's.
- **A weekly envelope is compared with the whole month's spending**, so it fills up too early.
- **Login tokens are kept in `localStorage`** and last 24 hours. I'd move to short-lived tokens with refresh cookies before hosting this for other people.
- **The front end has no unit tests**, so date and currency logic is only tested through the browser ([#1](https://github.com/itsMishh/pennySO/issues/1)).

## Planned

Roughly in this order:

1. **Shared households:** invite a partner, and see who paid
2. **Automatic bank connections**, which need a bank-data provider and secure hosting first
3. **AI features**, still to be scoped

## About

Built by [Misha Punj](https://www.mishapunj.com), working with Claude Code. There's a longer [write-up](https://www.mishapunj.com/projects/pennyso) on my site.
