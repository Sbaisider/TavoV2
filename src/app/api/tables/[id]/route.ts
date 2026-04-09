import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireMembership, requireTenantRole } from "@/lib/rbac";
import * as venueTablesRepo from "@/repos/venue-tables.repo";
import * as floorplansRepo from "@/repos/floorplans.repo";
import * as tableReservationsRepo from "@/repos/table-reservations.repo";
import * as liveTableService from "@/services/live-table.service";
import { FLOORPLAN_CONFIG_ROLES } from "@/lib/session";

/** Club roles allowed to update tables (owner/manager only). */
const ALLOWED_ROLES = FLOORPLAN_CONFIG_ROLES;

type Params = { params: Promise<{ id: string }> };

/** GET /api/tables/:id — get a single table (any member can view). */
export async function GET(request: NextRequest, { params }: Params) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const { id } = await params;
  const row = await venueTablesRepo.getById(id);
  if (!row) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Tavolo non trovato", requestId),
      { status: 404 }
    );
  }

  const ctx = await requireMembership(row.tenantId, auth.session);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Accesso non autorizzato", requestId),
      { status: 403 }
    );
  }

  return NextResponse.json(jsonSuccess(row, requestId));
}

/** PATCH /api/tables/:id — update a table (owner/manager). */
export async function PATCH(request: NextRequest, { params }: Params) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const { id } = await params;
  const row = await venueTablesRepo.getById(id);
  if (!row) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Tavolo non trovato", requestId),
      { status: 404 }
    );
  }

  const ctx = await requireTenantRole(row.tenantId, auth.session, ALLOWED_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner o manager possono modificare tavoli", requestId),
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

  const updates: venueTablesRepo.UpdateVenueTable = { updatedAt: new Date().toISOString() };

  if (body.code !== undefined && typeof body.code === "string") {
    const code = body.code.trim();
    if (code) {
      const existing =
        row.locationId == null
          ? await venueTablesRepo.findByTenantIdNullLocationAndCode(row.tenantId, code)
          : await venueTablesRepo.findByTenantIdLocationIdAndCode(row.tenantId, row.locationId, code);
      if (existing && existing.id !== id) {
        return NextResponse.json(
          jsonErrorStructured(
            "DUPLICATE_CODE",
            "Un tavolo con questo codice esiste già per questa sede",
            requestId
          ),
          { status: 409 }
        );
      }
      updates.code = code;
    }
  }
  if (body.name !== undefined) {
    updates.name =
      body.name === null || body.name === "" ? null : typeof body.name === "string" ? body.name.trim() || null : null;
  }
  if (body.capacity !== undefined) {
    updates.capacity =
      body.capacity === null || body.capacity === ""
        ? null
        : Number.isFinite(Number(body.capacity))
          ? Math.max(0, Math.round(Number(body.capacity)))
          : null;
  }
  if (body.zone !== undefined) {
    updates.zone =
      body.zone === null || body.zone === "" ? null : typeof body.zone === "string" ? body.zone.trim() || null : null;
  }
  if (body.sortOrder !== undefined && Number.isFinite(Number(body.sortOrder))) {
    updates.sortOrder = Math.max(0, Math.round(Number(body.sortOrder)));
  }
  if (body.isActive !== undefined) {
    updates.isActive = Boolean(body.isActive);
  }
  if (body.floorplanObjectId !== undefined) {
    updates.floorplanObjectId =
      body.floorplanObjectId === null || body.floorplanObjectId === ""
        ? null
        : typeof body.floorplanObjectId === "string"
          ? body.floorplanObjectId.trim() || null
          : null;
  }

  if (body.floorplanId !== undefined) {
    if (body.floorplanId === null || body.floorplanId === "") {
      updates.floorplanId = null;
      updates.floorplanObjectId = null;
    } else if (typeof body.floorplanId === "string") {
      const fp = await floorplansRepo.getById(body.floorplanId.trim());
      if (!fp || fp.tenantId !== row.tenantId || fp.locationId !== row.locationId) {
        return NextResponse.json(
          jsonErrorStructured(
            "BAD_REQUEST",
            "Piantina non trovata, o non appartiene al club, o non è della stessa sede del tavolo",
            requestId
          ),
          { status: 400 }
        );
      }
      updates.floorplanId = fp.id;
    }
  }

  await venueTablesRepo.update(id, updates);
  const updated = await venueTablesRepo.getById(id);
  return NextResponse.json(jsonSuccess(updated ?? row, requestId));
}

/** DELETE /api/tables/:id — elimina tavolo solo se non esistono prenotazioni su di esso. */
export async function DELETE(request: NextRequest, { params }: Params) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const { id } = await params;
  const row = await venueTablesRepo.getById(id);
  if (!row) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Tavolo non trovato", requestId),
      { status: 404 }
    );
  }

  const ctx = await requireTenantRole(row.tenantId, auth.session, ALLOWED_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner o manager possono eliminare tavoli", requestId),
      { status: 403 }
    );
  }

  const counts = await tableReservationsRepo.countByVenueTableIds([id]);
  const reservationCount = counts.get(id) ?? 0;
  if (reservationCount > 0) {
    return NextResponse.json(
      jsonErrorStructured(
        "HAS_RESERVATIONS",
        `Impossibile eliminare: ci sono ${reservationCount} prenotazione/i attive collegate a questo tavolo (escluse quelle annullate).`,
        requestId,
        { reservationCount }
      ),
      { status: 409 }
    );
  }

  await tableReservationsRepo.deleteAllByVenueTableId(id);
  /* [ALLOWED_EXCEPTION · lifecycle] docs/event-table-live-exceptions-policy.md
   * Consentito: delete live prima di `venue_tables` delete. Limiti: stesso tenant/id dopo check prenotazioni. */
  await liveTableService.deleteAllLiveRowsForVenueTable(row.tenantId, id);
  await venueTablesRepo.removeById(id);
  return NextResponse.json(jsonSuccess({ deleted: true }, requestId));
}
