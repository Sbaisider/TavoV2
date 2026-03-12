# Step 7 Micro-fixes — Implementation Report

This document summarizes the two micro-fixes applied to the Step 7 Tables / Reservations implementation. No scope changes, no unrelated refactors, no roadmap edits.

---

## 1. Short Implementation Report

### Fix 1 — DB index for reservations by event

- **What was changed:** An index on `table_reservations.event_id` was added so that listing reservations by event (the central query path) can use an index.
- **Schema:** In `src/db/schema.ts`, the `index` helper was imported from `drizzle-orm/sqlite-core`, and `tableReservations` was updated to use the three-argument form of `sqliteTable` with a table callback that defines `eventIdIdx: index("table_reservations_event_id_idx").on(table.eventId)`.
- **Migration:** New file `drizzle/0018_table_reservations_event_id_idx.sql` runs `CREATE INDEX IF NOT EXISTS table_reservations_event_id_idx ON table_reservations (event_id)`.
- **Journal:** `drizzle/meta/_journal.json` was updated with a new entry for `0018_table_reservations_event_id_idx`.

**Files:** `src/db/schema.ts` (modified), `drizzle/0018_table_reservations_event_id_idx.sql` (created), `drizzle/meta/_journal.json` (modified).

### Fix 2 — RBAC semantics for reservation creation

- **What was changed:** Reservation creation no longer uses `FLOORPLAN_CONFIG_ROLES`. A dedicated constant `RESERVATION_CREATE_ROLES` was introduced and used everywhere reservation-create permission is enforced (API POST and UI `canManage` / `canManageTavoli`).
- **Session:** In `src/lib/session.ts`, `RESERVATION_CREATE_ROLES = ["owner", "manager"]` and `ReservationCreateRole` type were added, with a comment that these roles can create table reservations.
- **API:** `src/app/api/club/[clubSlug]/reservations/route.ts` now imports and uses `RESERVATION_CREATE_ROLES` for `requireTenantRole` on POST.
- **UI:** `src/app/app/club/[clubSlug]/tavoli/page.tsx` uses `RESERVATION_CREATE_ROLES` for `canManage`. `src/app/app/club/[clubSlug]/serate/[eventId]/page.tsx` uses `RESERVATION_CREATE_ROLES` for `canManageTavoli`. No other files were changed (floorplan and tables APIs still use `FLOORPLAN_CONFIG_ROLES`).

**Effective allowed roles:** Unchanged. Only **owner** and **manager** can create reservations, same as before. This was a semantic cleanup only.

**Files:** `src/lib/session.ts` (modified), `src/app/api/club/[clubSlug]/reservations/route.ts` (modified), `src/app/app/club/[clubSlug]/tavoli/page.tsx` (modified), `src/app/app/club/[clubSlug]/serate/[eventId]/page.tsx` (modified).

---

## 2. Full Contents of Every Modified or Created File

### `src/db/schema.ts` (modified)

Only the changes are shown: (1) import adds `index`; (2) `tableReservations` definition.

**Import (line 1):**
```ts
import { sqliteTable, text, integer, primaryKey, index } from "drizzle-orm/sqlite-core";
```

**tableReservations (replaces former single-arg table):**
```ts
export const tableReservations = sqliteTable(
  "table_reservations",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    eventId: text("event_id").notNull().references(() => events.id),
    venueTableId: text("venue_table_id").notNull().references(() => venueTables.id),
    guestName: text("guest_name"),
    pax: integer("pax").notNull().default(0),
    status: text("status", {
      enum: ["RESERVED", "SEATED", "CANCELLED"],
    }).notNull().default("RESERVED"),
    notes: text("notes"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => ({
    eventIdIdx: index("table_reservations_event_id_idx").on(table.eventId),
  })
);
```

---

### `drizzle/0018_table_reservations_event_id_idx.sql` (created)

```sql
-- Index for listing reservations by event (central query path).
CREATE INDEX IF NOT EXISTS `table_reservations_event_id_idx` ON `table_reservations` (`event_id`);
```

---

### `drizzle/meta/_journal.json` (modified)

```json
{"version":"7","dialect":"sqlite","entries":[{"idx":0,"version":"6","when":1772067614317,"tag":"0000_chunky_catseye","breakpoints":true},{"idx":1,"version":"7","when":1772067700000,"tag":"0001_add_tenant_slug","breakpoints":true},{"idx":2,"version":"7","when":1772067800000,"tag":"0002_add_tenant_type","breakpoints":true},{"idx":3,"version":"7","when":1772067900000,"tag":"0003_add_email_verification_and_2fa","breakpoints":true},{"idx":4,"version":"7","when":1772068000000,"tag":"0004_add_pending_signups","breakpoints":true},{"idx":5,"version":"7","when":1772068100000,"tag":"0005_add_pending_users_and_tokens","breakpoints":true},{"idx":6,"version":"7","when":1772068300000,"tag":"0007_email_verification_tokens_cascade","breakpoints":true},{"idx":7,"version":"7","when":1772068400000,"tag":"0008_platform_admins_and_invites","breakpoints":true},{"idx":8,"version":"7","when":1772068500000,"tag":"0009_notifications","breakpoints":true},{"idx":9,"version":"7","when":1772068600000,"tag":"0010_events_one_open_per_tenant","breakpoints":true},{"idx":10,"version":"7","when":1772068700000,"tag":"0014_venue_structure_floorplans","breakpoints":true},{"idx":11,"version":"7","when":1772068800000,"tag":"0015_floorplan_templates_and_requests","breakpoints":true},{"idx":12,"version":"7","when":1772068900000,"tag":"0016_floorplan_objects_is_locked","breakpoints":true},{"idx":13,"version":"7","when":1772069000000,"tag":"0017_table_reservations","breakpoints":true},{"idx":14,"version":"7","when":1772069100000,"tag":"0018_table_reservations_event_id_idx","breakpoints":true}]}
```

---

### `src/lib/session.ts` (modified)

```ts
/**
 * Session payload stored in JWT (cookie tavo_session).
 * Used for auth/me and RBAC.
 */
export type SessionPayload = {
  uid: string;
  /** Alias for uid (backward compat) */
  userId?: string;
  email: string;
  name: string;
  tenantId: string;
  role: string;
  exp?: number;
  iat?: number;
};

/** Legacy alias for compatibility */
export type { SessionPayload as LegacySessionPayload };

export const STAFF_ROLES = ["owner", "admin", "manager", "staff"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export function isStaffRole(role: string): role is StaffRole {
  return STAFF_ROLES.includes(role as StaffRole);
}

export const APPROVER_ROLES: StaffRole[] = ["owner", "admin", "manager"];

/**
 * Roles allowed to perform floorplan configuration (club-side): list, edit, duplicate,
 * request template assignment. Per Phase 2 spec: owner and manager only; admin is excluded.
 * Platform admin remains separate (template creation, request review, assignment).
 */
export const FLOORPLAN_CONFIG_ROLES = ["owner", "manager"] as const;
export type FloorplanConfigRole = (typeof FLOORPLAN_CONFIG_ROLES)[number];

/**
 * Roles allowed to perform serata operational actions (open/close, create event).
 * Per TAVO_SYSTEM_SPEC §8.7 and §15.1–15.2: only Owner and Manager.
 */
export const SERATA_OPERATIONAL_ROLES = ["owner", "manager"] as const;
export type SerataOperationalRole = (typeof SERATA_OPERATIONAL_ROLES)[number];

/**
 * Roles allowed to create table reservations (Tavoli). Same set as floorplan config:
 * owner and manager only. Used for POST /api/club/[clubSlug]/reservations and UI canManage.
 */
export const RESERVATION_CREATE_ROLES = ["owner", "manager"] as const;
export type ReservationCreateRole = (typeof RESERVATION_CREATE_ROLES)[number];

export function canApproveRequests(role: string): boolean {
  return APPROVER_ROLES.includes(role as StaffRole);
}
```

---

### `src/app/api/club/[clubSlug]/reservations/route.ts` (modified)

```ts
import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireMembership, requireTenantRole } from "@/lib/rbac";
import { RESERVATION_CREATE_ROLES } from "@/lib/session";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as reservationsService from "@/services/reservations.service";
import { NO_ACTIVE_EVENT_CODE } from "@/lib/active-event";

/**
 * GET /api/club/[clubSlug]/reservations?eventId=...
 * List table reservations. Tenant from clubSlug.
 * If eventId present: validate event belongs to tenant, return reservations for that event.
 * If eventId absent: resolve active event; if none, return 409 NO_ACTIVE_EVENT.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const { clubSlug } = await params;
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId),
      { status: 404 }
    );
  }

  const ctx = await requireMembership(tenant.id, auth.session);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Accesso non autorizzato", requestId),
      { status: 403 }
    );
  }

  const eventId = request.nextUrl.searchParams.get("eventId") || undefined;

  const result = await reservationsService.listReservations(tenant.id, eventId);

  if (result.ok) {
    return NextResponse.json(
      jsonSuccess(
        { eventId: result.eventId, reservations: result.reservations },
        requestId
      )
    );
  }

  if (result.code === NO_ACTIVE_EVENT_CODE) {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status: 409 }
    );
  }

  return NextResponse.json(
    jsonErrorStructured(result.code, result.message, requestId),
    { status: 404 }
  );
}

/**
 * POST /api/club/[clubSlug]/reservations
 * Create a table reservation. Tenant from clubSlug.
 * Body: { venueTableId, guestName?, pax?, notes?, eventId? }
 * If eventId absent: require active event (409 if none).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const { clubSlug } = await params;
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId),
      { status: 404 }
    );
  }

  const ctx = await requireTenantRole(tenant.id, auth.session, RESERVATION_CREATE_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner o manager possono creare prenotazioni", requestId),
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Invalid JSON body", requestId),
      { status: 400 }
    );
  }

  const venueTableId = typeof body.venueTableId === "string" ? body.venueTableId.trim() : "";
  if (!venueTableId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "venueTableId is required", requestId),
      { status: 400 }
    );
  }

  const result = await reservationsService.createReservation(tenant.id, {
    venueTableId,
    guestName:
      body.guestName === undefined || body.guestName === null
        ? null
        : typeof body.guestName === "string"
          ? body.guestName
          : null,
    pax:
      body.pax === undefined || body.pax === null
        ? undefined
        : Number.isFinite(Number(body.pax))
          ? Number(body.pax)
          : undefined,
    notes:
      body.notes === undefined || body.notes === null
        ? null
        : typeof body.notes === "string"
          ? body.notes
          : null,
    eventId:
      body.eventId === undefined || body.eventId === null
        ? null
        : typeof body.eventId === "string"
          ? body.eventId
          : null,
  });

  if (result.ok) {
    return NextResponse.json(
      jsonSuccess(result.reservation, requestId),
      { status: 201 }
    );
  }

  if (result.code === NO_ACTIVE_EVENT_CODE) {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status: 409 }
    );
  }

  if (result.code === "EVENT_NOT_FOUND") {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status: 404 }
    );
  }

  return NextResponse.json(
    jsonErrorStructured(result.code, result.message, requestId),
    { status: 400 }
  );
}
```

---

### `src/app/app/club/[clubSlug]/tavoli/page.tsx` (modified)

```tsx
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import { RESERVATION_CREATE_ROLES } from "@/lib/session";
import { getActiveEventForTenant } from "@/lib/active-event";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as reservationsService from "@/services/reservations.service";
import * as venueTablesRepo from "@/repos/venue-tables.repo";
import { TavoliClient } from "./TavoliClient";
import styles from "../../club.module.css";

type Props = { params: Promise<{ clubSlug: string }> };

export default async function TavoliPage({ params }: Props) {
  const { clubSlug } = await params;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();

  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  const activeEvent = await getActiveEventForTenant(tenant.id);
  const canManage = RESERVATION_CREATE_ROLES.includes(
    ctx.membership.role as (typeof RESERVATION_CREATE_ROLES)[number]
  );

  if (!activeEvent) {
    return (
      <>
        <h1 className={`h1 ${styles.pageTitle}`}>Tavoli e prenotazioni</h1>
        <TavoliClient
          clubSlug={clubSlug}
          noActiveEvent={true}
          eventId={null}
          initialReservations={[]}
          tables={[]}
          canManage={canManage}
        />
      </>
    );
  }

  const listResult = await reservationsService.listReservations(
    tenant.id,
    activeEvent.id
  );
  const reservations = listResult.ok ? listResult.reservations : [];
  const tables = await venueTablesRepo.listByTenantId(tenant.id);

  return (
    <>
      <h1 className={`h1 ${styles.pageTitle}`}>Tavoli e prenotazioni</h1>
      <p className={styles.pageDesc}>
        Prenotazioni per la serata aperta: <strong>{activeEvent.name}</strong>
      </p>
      <TavoliClient
        clubSlug={clubSlug}
        noActiveEvent={false}
        eventId={activeEvent.id}
        initialReservations={reservations}
        tables={tables}
        canManage={canManage}
      />
    </>
  );
}
```

---

### `src/app/app/club/[clubSlug]/serate/[eventId]/page.tsx` (modified)

```tsx
import { notFound } from "next/navigation";
import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import { SERATA_OPERATIONAL_ROLES, RESERVATION_CREATE_ROLES } from "@/lib/session";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as eventsRepo from "@/repos/events.repo";
import * as formatsRepo from "@/repos/formats.repo";
import * as reservationsService from "@/services/reservations.service";
import * as venueTablesRepo from "@/repos/venue-tables.repo";
import { db } from "@/db";
import { locations } from "@/db/schema";
import { eq } from "drizzle-orm";
import { EventDetailClient } from "./EventDetailClient";
import { EventTavoliSection } from "./EventTavoliSection";
import styles from "../../../club.module.css";

type Props = { params: Promise<{ clubSlug: string; eventId: string }> };

export default async function SerateDetailPage({ params }: Props) {
  const { clubSlug, eventId } = await params;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();

  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  const event = await eventsRepo.getById(eventId);
  if (!event || event.tenantId !== tenant.id) notFound();

  const [format, locationRow] = await Promise.all([
    event.formatId ? formatsRepo.getById(event.formatId) : null,
    event.locationId
      ? db.query.locations.findFirst({
          where: eq(locations.id, event.locationId),
          columns: { name: true },
        })
      : null,
  ]);

  const locationName = locationRow?.name ?? null;

  const listRes = await reservationsService.listReservations(tenant.id, event.id);
  const reservations = listRes.ok ? listRes.reservations : [];
  const tables = await venueTablesRepo.listByTenantId(tenant.id);

  const canManage = SERATA_OPERATIONAL_ROLES.includes(ctx.membership.role as (typeof SERATA_OPERATIONAL_ROLES)[number]);
  const canManageTavoli = RESERVATION_CREATE_ROLES.includes(ctx.membership.role as (typeof RESERVATION_CREATE_ROLES)[number]);

  return (
    <>
      <p style={{ marginBottom: "var(--space-4)" }}>
        <Link href={`/app/club/${clubSlug}/serate`} className="nav-link" style={{ fontSize: 14 }}>
          ← Torna alle Serate
        </Link>
      </p>
      <h1 className={`h1 ${styles.pageTitle}`}>{event.name}</h1>
      <EventDetailClient
        event={event}
        format={format ? { id: format.id, name: format.name, description: format.description } : null}
        locationName={locationName}
        clubSlug={clubSlug}
        canManage={canManage}
      />
      <EventTavoliSection
        clubSlug={clubSlug}
        eventId={event.id}
        initialReservations={reservations}
        tables={tables}
        canManage={canManageTavoli}
      />
    </>
  );
}
```

---

## 3. Short Verification Checklist

- **Index migration applied:** `pnpm run db:migrate` was run successfully; migration `0018_table_reservations_event_id_idx` is applied. The index `table_reservations_event_id_idx` exists on `table_reservations(event_id)`.

- **Reservation creation still allowed only to intended roles:** POST `/api/club/[clubSlug]/reservations` uses `requireTenantRole(tenant.id, auth.session, RESERVATION_CREATE_ROLES)`. `RESERVATION_CREATE_ROLES` is `["owner", "manager"]`. Only owner and manager can create reservations; behavior unchanged.

- **Reservation listing behavior unchanged:** GET handler still uses `requireMembership` only; list logic and service calls are unchanged. Listing is still available to any club member.

- **No active event behavior unchanged:** When there is no active event, the Tavoli page still shows the “no active event” fallback and “Vai a Serate”; GET without `eventId` still returns 409 with `NO_ACTIVE_EVENT`. No changes to active-event resolution or error handling.

---

*End of report.*
