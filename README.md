# Tavo System (TavoV2)

Piattaforma gestionale per locali e hospitality in trasformazione da gestionale Club
(TavoV2) a piattaforma modulare Tavo System: Core comune, verticali Club/Restaurant/Hotel,
AI Gateway. Stack attuale: Next.js, SQLite + Drizzle, plain CSS.

**Fonte di verità su architettura, sequenza e decisioni:** [docs/TAVO_SYSTEM_ROADMAP.md](docs/TAVO_SYSTEM_ROADMAP.md)
(ADR in [docs/adr/](docs/adr/), regole per gli assistenti AI in [CLAUDE.md](CLAUDE.md), documenti storici in [docs/legacy/club/](docs/legacy/club/)).

## Setup

1. Copy `.env.example` to `.env` and set:
   - `DATABASE_URL` — e.g. `file:./data/sqlite.db`
   - `AUTH_SECRET` — stringa casuale lunga (min 32 caratteri)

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

5. Per **usare** l'app (demo/istanza locale) non usare `pnpm dev`: è la modalità di
   sviluppo e compila le pagine alla prima apertura (1-2 s a pagina). Usa la modalità
   produzione, ~5-20× più rapida:
   ```bash
   pnpm demo   # next build && next start su localhost:3000
   ```

## Database backup

Snapshot WAL-safe del DB SQLite. Manuale: `pnpm run db:backup`. Scheduling (Windows Task
Scheduler / cron) e ripristino: vedi [docs/db-backup.md](docs/db-backup.md).

## API response shape

All APIs return JSON:

- Success: `{ ok: true, data: T, requestId: string }`
- Error: `{ ok: false, error: string, requestId: string }`

Use header `x-request-id` to pass a request ID; otherwise one is generated.

## Auth

- **POST /api/auth/signup** — Body: `{ email, password, displayName, phone? }`. Returns `{ token, user }`.
- **POST /api/auth/login** — Body: `{ email, password }`. Returns `{ token, user }`.

L'autenticazione usa SOLO il cookie httpOnly `tavo_session` (JWT): non esiste supporto
`Authorization: Bearer` (arriverà per i client nativi in TS-9.1). L'area di piattaforma
(`/app/admin`, `/api/admin`) richiede la claim `pa`, non un ruolo di tenant.

## Public (no auth)

- **GET /api/public/clubs** — List published clubs.
- **GET /api/public/clubs/[slug]/events** — List public events for a club by slug.
- **POST /api/public/pr-lists/[prListId]/entries** — Create PR list entry. Body: `{ pax, userId?, guestName? }` (either `userId` or `guestName` required).

## Customer (auth required)

- **POST /api/affiliations/request** — Affiliate request. Body: `{ clubName, city?, address?, instagram?, contactPhone?, noteFromUser? }`. Approvazione solo dal platform admin (`POST /api/admin/affiliations/[id]/approve`).

## Staff (auth + membership with admin/manager/owner)

- **POST /api/staff/pr-entries/[entryId]/approve** — Approve PR entry.
- **POST /api/staff/pr-entries/[entryId]/reject** — Reject PR entry.
- **POST /api/staff/pr-entries/[entryId]/checkin** — Check-in PR entry (must be APPROVED).

## DB schema (Drizzle, SQLite)

- `users`, `tenants`, `locations`, `memberships`
- `public_club_profiles`, `events`, `pr_lists`, `pr_list_entries`
- `access_requests`, `audit_log`

Multi-tenant: business rows have `tenantId`. One active membership per (tenantId, userId) enforced in code. Dedup/anti-spam in services (PR entries, access requests).
