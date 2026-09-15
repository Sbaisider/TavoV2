import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership, requireTenantRole } from "@/lib/rbac";
import { guardEventInScope } from "@/lib/club-scope-guard";
import { LIVE_TABLE_EDIT_ROLES } from "@/lib/session";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as liveTableService from "@/services/live-table.service";
import { LIVE_CONTEXT_CODES } from "@/services/events/live-context.service";
import { publishSerataSync } from "@/lib/serata-sync-bus";

const postBodySchema = z.object({
  eventId: z.string().min(1),
  name: z.string().min(1),
  capacity: z.number().int().nonnegative().optional(),
  zone: z.string().trim().optional().nullable(),
});

/**
 * GET /api/club/[clubSlug]/live-tables?eventId=...
 * List live table state for the event (or active event if eventId omitted).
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
  const result = await liveTableService.getLiveStateForEvent(
    tenant.id,
    eventId,
    ctx.membership.scope
  );

  if (result.ok) {
    return NextResponse.json(
      jsonSuccess(
        {
          eventId: result.eventId,
          liveRows: result.liveRows,
          locationAudit: result.locationAudit,
        },
        requestId
      )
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

  return NextResponse.json(
    jsonErrorStructured(result.code, result.message, requestId),
    { status: 404 }
  );
}

/**
 * POST /api/club/[clubSlug]/live-tables
 * Crea un tavolo `venue_tables` con table_kind=live_event per la serata operativa.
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

  const ctx = await requireTenantRole(tenant.id, auth.session, LIVE_TABLE_EDIT_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured(
        "FORBIDDEN",
        "Solo owner, manager o cassa possono gestire i tavoli in serata",
        requestId
      ),
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("VALIDATION_ERROR", "Corpo JSON non valido", requestId),
      { status: 400 }
    );
  }

  const parsed = postBodySchema.safeParse(body);
  if (!parsed.success) {
    const flat = parsed.error.flatten();
    const msg =
      Object.values(flat.fieldErrors)
        .flat()
        .join(" ") || "Dati non validi";
    return NextResponse.json(
      jsonErrorStructured("VALIDATION_ERROR", msg, requestId, flat),
      { status: 400 }
    );
  }

  // SC2: a LIMITED member cannot create serata tables on an out-of-scope event.
  const scopeErr = await guardEventInScope(ctx.membership.scope, tenant.id, parsed.data.eventId, requestId);
  if (scopeErr) return scopeErr;

  const result = await liveTableService.createLiveEventVenueTable(tenant.id, parsed.data.eventId, {
    name: parsed.data.name,
    capacity: parsed.data.capacity,
    zone: parsed.data.zone,
  });

  if (result.ok) {
    publishSerataSync(tenant.id, parsed.data.eventId, ["live", "tables"]);
    return NextResponse.json(jsonSuccess({ venueTable: result.venueTable }, requestId));
  }

  if (result.code === "LIVE_ROW_BOOTSTRAP_FAILED") {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status: 500 }
    );
  }

  if (
    result.code === LIVE_CONTEXT_CODES.EVENT_NOT_OPEN ||
    result.code === LIVE_CONTEXT_CODES.EVENT_CLOSED ||
    result.code === LIVE_CONTEXT_CODES.EVENT_NOT_OPERABLE ||
    result.code === LIVE_CONTEXT_CODES.NO_ACTIVE_EVENT
  ) {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status: 409 }
    );
  }

  return NextResponse.json(
    jsonErrorStructured(result.code, result.message, requestId),
    { status: 400 }
  );
}
