# Deployment Guide — Four Stars Online Store & ERP

## Runtime
- Built with React 19, Vite, Tailwind CSS v4, TypeScript, and Express (`server.ts`).
- Build command: `npm run build`
- Start command: `npm run start` (`tsx server.ts`)

## Environment Variables
Configure in your hosting platform's secret manager (never commit `.env`):
- `ADMIN_SETUP_PASSWORD` *(recommended)* — Pre-configured passcode required to claim the initial Super Admin account.
- `SESSION_SECRET` *(recommended)* — 32+ byte random string for persistent HMAC session signing across server restarts.
- `PORT` — Defaults to `3000`.

## Migrating to Managed PostgreSQL / Supabase
1. Run `supabase/migrations/001_initial_schema.sql` against your PostgreSQL database to create all tables, constraints, double-entry triggers, and RLS policies.
2. Seed the Chart of Accounts (`1010`–`5500`) and roles (`Super Admin` through `Customer`).
3. Swap the atomic persistence adapter in `server/db.ts` with a `pg` connection pool executing inside `BEGIN ... COMMIT` transactions.
4. Keep `service_role` keys strictly on the server—never prefix with `VITE_`.
