# Expense Tracker (Minimal Full-Stack)

A small full-stack personal expense tracker with a Node.js/Express API and simple browser UI.

## What it supports

- Create expenses with `amount`, `category`, `description`, and `date`
- List expenses
- Filter by category
- Sort by date descending (`sort=date_desc`)
- Show total of currently visible expenses in the UI
- Retry-safe create requests using `Idempotency-Key`

## Tech stack

- Backend: Node.js + Express
- Frontend: Plain HTML/CSS/JavaScript
- Persistence: JSON file on disk (`data/expenses.json`)
- Tests: Node built-in test runner + Supertest

## Why JSON file persistence

For this exercise, a JSON file gives persistence across restarts and browser refreshes with very low setup overhead. It is enough to demonstrate correctness for retries, filtering, sorting, and money handling.  
For larger scale or concurrent multi-instance deployments, a real database (for example SQLite or Postgres) would be the next step.

## API

### `POST /expenses`

Creates a new expense.

Request body:

```json
{
  "amount": "250.75",
  "category": "Food",
  "description": "Dinner",
  "date": "2026-05-01"
}
```

Response body:

```json
{
  "id": "uuid",
  "amount": "250.75",
  "category": "Food",
  "description": "Dinner",
  "date": "2026-05-01",
  "created_at": "2026-05-01T12:34:56.000Z"
}
```

Idempotency:

- Send `Idempotency-Key` header to safely retry the same request.
- Same key + same payload returns the existing record (no duplicate insert).
- Same key + different payload returns `409 Conflict`.

Validation:

- `amount` must be positive with up to 2 decimals.
- `category`, `description`, and valid `YYYY-MM-DD` `date` are required.

### `GET /expenses`

Returns all expenses.

Optional query params:

- `category=<category>` to filter
- `sort=date_desc` to sort newest date first

## Money handling

Amounts are stored as integer paise (`amount_paise`) in persistence, and only formatted to a 2-decimal string at API/UI boundaries. This avoids floating-point precision issues in calculations and totals.

## Running locally

```bash
npm install
npm start
```

Open: [http://localhost:3000](http://localhost:3000)

## Tests

```bash
npm test
```

Current test coverage includes:

- Idempotent retry behavior for `POST /expenses`
- Filter + sort behavior for `GET /expenses`

## Frontend behavior under unreliable conditions

- Submit button is disabled while request is in flight.
- A client-generated idempotency key is kept in `localStorage` until a successful save, so refresh/retry does not create duplicates.
- Loading and error status messages are shown for list and form actions.

## Timebox trade-offs and intentional omissions

- Chose plain JS/HTML/CSS instead of a frontend framework to prioritize correctness and readability.
- Chose JSON file persistence for simplicity rather than adding DB setup/migrations.
- Did not implement authentication, pagination, or per-category summary endpoint.
- Did not containerize/deploy in this submission; can be added quickly once target platform is decided.
