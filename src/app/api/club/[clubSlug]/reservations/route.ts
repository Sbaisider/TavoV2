import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership, requireTenantRole } from "@/lib/rbac";
import { guardVenueTableInScope } from "@/lib/club-scope-guard";
import { RESERVATION_CREATE_ROLES } from "@/lib/session";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as reservationsService from "@/services/reservations.service";
import type { PaxPaymentMethod } from "@/services/reservations.service";
import { LIVE_CONTEXT_CODES } from "@/services/events/live-context.service";
import {
  VENUE_TABLE_LOCATION_MISMATCH_CODE,
  VENUE_TABLE_ALREADY_HELD_CODE,
} from "@/services/club-tables-audit.service";
import { publishSerataSync } from "@/lib/serata-sync-bus";

/**
 * GET /api/club/[clubSlug]/reservations?eventId=...
 * List table reservations (read-only). Tenant from clubSlug.
 * If eventId present: validate event belongs to tenant, return reservations (scheduled/open/closed allowed).
 * If eventId absent: preferred readable event (open > latest scheduled > latest closed); empty list if none.
 * Step 6/6.7: each row includes canonical `operationalMatter`; `integritySummary` includes
 * `historicalReservationCount`, holds, and diagnostic `invalidCount` from enrichment only.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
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

  const result = await reservationsService.listReservations(
    tenant.id,
    eventId,
    ctx.membership.scope
  );

  if (result.ok) {
    return NextResponse.json(
      jsonSuccess(
        {
          eventId: result.eventId,
          eventLocationId: result.eventLocationId,
          integritySummary: result.integritySummary,
          reservations: result.reservations,
        },
        requestId
      )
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
 * Body: { venueTableId, guestName?, pax?, notes?, eventId?, prName?, zone?, paxPaymentMethods? }
 * `paxPaymentMethods`: array di lunghezza `pax`, valori "carta" | "contanti" (opzionale: default contanti per tutti).
 * `guestName` viene scritto anche su `table_reservations` (audit); il nome operativo in sala è `event_table_live.guest_name`.
 * If eventId absent: require active event (409 if none).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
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

  // SC2: a LIMITED member cannot create a reservation on a table outside its location scope.
  const scopeErr = await guardVenueTableInScope(ctx.membership.scope, tenant.id, venueTableId, requestId);
  if (scopeErr) return scopeErr;

  let paxPaymentMethods: PaxPaymentMethod[] | null | undefined = undefined;
  if (body.paxPaymentMethods !== undefined && body.paxPaymentMethods !== null) {
    if (!Array.isArray(body.paxPaymentMethods)) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "paxPaymentMethods deve essere un array", requestId),
        { status: 400 }
      );
    }
    paxPaymentMethods = body.paxPaymentMethods as PaxPaymentMethod[];
  }

  let paxPrices: number[] | null | undefined = undefined;
  if (body.paxPrices !== undefined && body.paxPrices !== null) {
    if (!Array.isArray(body.paxPrices)) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "paxPrices deve essere un array", requestId),
        { status: 400 }
      );
    }
    paxPrices = body.paxPrices.map((x: unknown) => Number(x)) as number[];
  }

  let paxPaid: boolean[] | null | undefined = undefined;
  if (body.paxPaid !== undefined && body.paxPaid !== null) {
    if (!Array.isArray(body.paxPaid)) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "paxPaid deve essere un array", requestId),
        { status: 400 }
      );
    }
    paxPaid = body.paxPaid.map((x: unknown) => x === true || x === 1 || x === "1") as boolean[];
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
    prName:
      body.prName === undefined || body.prName === null
        ? null
        : typeof body.prName === "string"
          ? body.prName
          : null,
    zone:
      body.zone === undefined || body.zone === null
        ? null
        : typeof body.zone === "string"
          ? body.zone
          : null,
    paxPaymentMethods,
    paxPrices,
    paxPaid,
  }, auth.session.uid);

  if (result.ok) {
    publishSerataSync(tenant.id, result.reservation.eventId, ["reservations", "live"]);
    return NextResponse.json(
      jsonSuccess(result.reservation, requestId),
      { status: 201 }
    );
  }

  if (result.code === "BAD_REQUEST") {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status: 400 }
    );
  }

  if (result.code === LIVE_CONTEXT_CODES.NO_ACTIVE_EVENT) {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status: 409 }
    );
  }

  if (
    result.code === LIVE_CONTEXT_CODES.EVENT_NOT_OPEN ||
    result.code === LIVE_CONTEXT_CODES.EVENT_CLOSED ||
    result.code === LIVE_CONTEXT_CODES.EVENT_NOT_OPERABLE
  ) {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status: 409 }
    );
  }

  if (result.code === VENUE_TABLE_LOCATION_MISMATCH_CODE) {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status: 409 }
    );
  }

  if (result.code === VENUE_TABLE_ALREADY_HELD_CODE) {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status: 409 }
    );
  }

  if (result.code === "EVENT_NOT_FOUND" || result.code === LIVE_CONTEXT_CODES.EVENT_NOT_FOUND) {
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
