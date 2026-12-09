# Ziwani Management

A full-stack poultry farm management system for **Ziwani** — one place to run daily
farm operations, track birds, eggs, feed, health, money, customers, orders and
deliveries.

The project is a monorepo with two apps:

| Folder    | What it is                                                              |
| --------- | ----------------------------------------------------------------------- |
| `client/` | React + TypeScript single-page app (Vite, Tailwind, React Router)        |
| `server/` | Express REST API with Prisma ORM, JWT cookie sessions and Vitest tests   |

---

## Features

- **Today dashboard** — at-a-glance house boards, egg and feed snapshots, health
  alerts, monthly totals, pending approvals and to-dos.
- **Houses** — houses by type (layers, broilers, chicks, breeders) with capacity
  and occupancy tracking.
- **Flocks** — flock lifecycle, categories, status changes, weight and mortality
  records.
- **Egg production** — per-house daily collections, grading, culls, summaries and
  detail drill-down.
- **Feed management** — feed items, stock levels, usage, restocking, suppliers and
  movement history.
- **Health** — medicine stock, vaccination schedules and completion, disease
  records and treatment tracking.
- **Hatchery** — incubation batches with hatch rates and status tracking.
- **Finance** — income/expense entries, categories and farm-level reporting.
- **Suppliers** — suppliers, deliveries and supplier payments.
- **Customers & orders** — customers, orders, order items, payments and offers.
- **Deliveries** — vehicles, drivers, dispatch status, failure reasons, plus a
  driver-facing "My deliveries" view.
- **Users & roles** — role-based access control, account status (active, pending,
  disabled, locked), and an audit log of privileged actions.

## Roles

`ADMIN` · `MANAGER` · `WORKER` · `DISPATCHER` · `CUSTOMER` · `DRIVER`

Each API route declares the roles allowed to read or mutate it, so workers can
record daily data while only admins and managers can approve or configure.

## Tech stack

**Client** — React 19, TypeScript, Vite, React Router 7, react-hook-form + Zod,
Tailwind CSS 3, Oxlint.

**Server** — Node.js, Express 4, TypeScript, Prisma 6 (SQLite), Zod validation,
JWT in an httpOnly cookie, bcrypt password hashing, Helmet, CORS, rate limiting,
Vitest + Supertest.

## Project structure

```
ziwani/
├─ client/
│  ├─ src/
│  │  ├─ api/          # typed fetch wrappers per domain
│  │  ├─ auth/         # auth context and session handling
│  │  ├─ components/    # dialogs, dashboard widgets, UI primitives
│  │  ├─ hooks/        # data hooks (e.g. useToday)
│  │  ├─ layouts/      # app shell and navigation
│  │  └─ pages/        # one page per module
│  └─ .env.example
└─ server/
   ├─ prisma/
   │  ├─ schema.prisma # data model and migrations
   │  ├─ migrations/
   │  └─ seed.ts       # demo data + admin user
   └─ src/
      ├─ middleware/   # auth and role guards
      ├─ routes/       # REST endpoints (+ __tests__)
      ├─ services/     # business logic
      └─ lib/          # prisma client, errors, audit
```

## Getting started

**Requirements:** Node.js 20+ and npm.

### 1. Server

```bash
cd server
npm install
cp .env.example .env      # Windows: copy .env.example .env
npx prisma migrate deploy # or: npx prisma migrate dev
npx prisma db seed
npm run dev               # http://localhost:4000
```

### 2. Client

```bash
cd client
npm install
cp .env.example .env
npm run dev               # http://localhost:5173
```

Vite proxies `/api` requests to `http://localhost:4000`, so open the client URL
and sign in with the seeded admin account from your `.env`:

```
SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD
```

> `.env` files are git-ignored — only the `.env.example` templates are committed.
> Change `JWT_SECRET` and the seed password before deploying anywhere real.

## Scripts

| Location  | Command           | Description                         |
| --------- | ----------------- | ----------------------------------- |
| `client/` | `npm run dev`     | Start the Vite dev server           |
| `client/` | `npm run build`   | Type-check and build for production |
| `client/` | `npm run lint`    | Run Oxlint                          |
| `server/` | `npm run dev`     | Start the API with hot reload       |
| `server/` | `npm run build`   | Compile TypeScript to `dist/`       |
| `server/` | `npm start`       | Run the compiled API                |
| `server/` | `npm test`        | Run the Vitest + Supertest suite    |

## API overview

All endpoints live under `/api` and are JSON.

| Route              | Covers                                        |
| ------------------ | --------------------------------------------- |
| `/api/auth`        | Login, logout, current session (`/me`)        |
| `/api/houses`      | Houses and occupancy                          |
| `/api/flocks`      | Flocks, weights, mortality                    |
| `/api/eggs`        | Egg collections and summaries                 |
| `/api/feed`        | Feed items, stock, usage, restocks, suppliers  |
| `/api/health`      | Medicines, vaccinations, disease records      |

Errors use a consistent shape:

```json
{ "code": "VALIDATION_ERROR", "message": "…" }
```

Sessions are carried in an httpOnly cookie, and every mutating request is
checked against the caller's role before it reaches the service layer.

## Testing

```bash
cd server
npm test
```

The suite spins up an isolated SQLite `test.db` via Prisma and exercises auth,
houses, flocks, eggs, feed, health and role-based access control end to end.

## Documentation

- `Quresho Guyo propoosal (6).pdf` — project proposal
- `Ziwani Management Progress Report (15 November 2026).pdf` — progress report
