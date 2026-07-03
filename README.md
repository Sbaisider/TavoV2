# Tavò MVP Backend

Backend-only MVP: DB (SQLite + Drizzle), services, and API routes. No new UI; respects existing style/floorplan seeds (plain CSS, no Tailwind/shadcn; floorplan files unchanged).

## Setup

1. Copy `.env.example` to `.env` and set:
   - `DATABASE_URL` — e.g. `file:./data/sqlite.db`
   - `JWT_SECRET` — long random string (min 16 chars)

2. Install and build native deps (required for SQLite):
   ```bash
   pnpm install
   pnpm approve-builds better-sqlite3   # if prompted
   pnpm rebuild better-sqlite3          # if bindings were skipped
   ```

3. Run migrations:
   ```bash
   mkdir -p data
   pnpm db:migrate
   ```

4. Start dev server:
   ```bash
   pnpm dev
   ```

## Database backup

Snapshot WAL-safe del DB SQLite. Manuale: `npm run db:backup`. Scheduling (Windows Task
Scheduler / cron) e ripristino: vedi [docs/db-backup.md](docs/db-backup.md).

## API response shape

All APIs return JSON:

- Success: `{ ok: true, data: T, requestId: string }`
- Error: `{ ok: false, error: string, requestId: string }`

Use header `x-request-id` to pass a request ID; otherwise one is generated.

## Auth

- **POST /api/auth/signup** — Body: `{ email, password, displayName, phone? }`. Returns `{ token, user }`.
- **POST /api/auth/login** — Body: `{ email, password }`. Returns `{ token, user }`.

Send the token in `Authorization: Bearer <token>` or in cookie `tavo_session` for protected routes.

## Public (no auth)

- **GET /api/public/clubs** — List published clubs.
- **GET /api/public/clubs/[slug]/events** — List public events for a club by slug.
- **POST /api/public/pr-lists/[prListId]/entries** — Create PR list entry. Body: `{ pax, userId?, guestName? }` (either `userId` or `guestName` required).

## Customer (auth required)

- **POST /api/requests/affiliate** — Affiliate request. Body: `{ clubName, city?, address?, instagram?, contactPhone?, noteFromUser? }`.
- **POST /api/requests/join** — Join-club request. Body: `{ targetTenantId, requestedRole, requestedScopeJson? }`.

## Staff (auth + membership with admin/manager/owner)

- **GET /api/staff/requests** — List PENDING access requests the staff can act on.
- **POST /api/staff/requests/[requestId]/approve** — Approve access request.
- **POST /api/staff/requests/[requestId]/reject** — Reject. Optional body: `{ noteFromAdmin? }`.
- **POST /api/staff/pr-entries/[entryId]/approve** — Approve PR entry.
- **POST /api/staff/pr-entries/[entryId]/reject** — Reject PR entry.
- **POST /api/staff/pr-entries/[entryId]/checkin** — Check-in PR entry (must be APPROVED).

## DB schema (Drizzle, SQLite)

- `users`, `tenants`, `locations`, `memberships`
- `public_club_profiles`, `events`, `pr_lists`, `pr_list_entries`
- `access_requests`, `audit_log`

Multi-tenant: business rows have `tenantId`. One active membership per (tenantId, userId) enforced in code. Dedup/anti-spam in services (PR entries, access requests).
