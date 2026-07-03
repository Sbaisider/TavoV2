import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireMembership, requireTenantRole } from "@/lib/rbac";
import { isLocationInScope } from "@/lib/location-scope";
import { SERATA_OPERATIONAL_ROLES } from "@/lib/session";
import { createEvent, type CreateEventPayload } from "@/services/event.service";
import * as eventsRepo from "@/repos/events.repo";
import * as formatsRepo from "@/repos/formats.repo";
import * as locationsRepo from "@/repos/locations.repo";

const ALLOWED_ROLES = SERATA_OPERATIONAL_ROLES;

const VALID_VISIBILITY = ["PUBLIC", "UNLISTED", "PRIVATE"] as const;

/** GET /api/events?tenantId=... — list events for the club (any member can view). */
export async function GET(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const tenantId = request.nextUrl.searchParams.get("tenantId");
  if (!tenantId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "tenantId is required", requestId),
      { status: 400 }
    );
  }

  const ctx = await requireMembership(tenantId, auth.session);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Accesso non autorizzato a questo spazio", requestId),
      { status: 403 }
    );
  }

  // Scope LIMITED: un membro vede solo le serate delle sedi assegnate (D3:
  // lista filtrata, non 403). ALL → nessun filtro.
  const allEvents = await eventsRepo.listByTenantId(tenantId);
  const events =
    ctx.membership.scope.type === "ALL"
      ? allEvents
      : allEvents.filter((e) => isLocationInScope(ctx.membership.scope, e.locationId));
  return NextResponse.json(jsonSuccess(events, requestId));
}

export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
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

  const { tenantId, locationId, name, dateStart, dateEnd, visibility, currency, formatId } = body;
  if (
    typeof tenantId !== "string" ||
    typeof locationId !== "string" ||
    typeof name !== "string" ||
    typeof dateStart !== "string" ||
    typeof dateEnd !== "string" ||
    typeof visibility !== "string" ||
    typeof currency !== "string"
  ) {
    return NextResponse.json(
      jsonErrorStructured(
        "BAD_REQUEST",
        "tenantId, locationId, name, dateStart, dateEnd, visibility, and currency are required",
        requestId
      ),
      { status: 400 }
    );
  }

  if (formatId !== undefined && formatId !== null && typeof formatId !== "string") {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "formatId must be a string or omitted", requestId),
      { status: 400 }
    );
  }

  // Validazione date: ISO parseabili e fine > inizio (il service ri-valida,
  // ma qui diamo un 400 chiaro prima di toccare il dominio).
  const startMs = Date.parse(dateStart);
  const endMs = Date.parse(dateEnd);
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "dateStart e dateEnd devono essere date ISO valide", requestId),
      { status: 400 }
    );
  }
  if (endMs <= startMs) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "La data di fine deve essere successiva all'inizio", requestId),
      { status: 400 }
    );
  }

  if (typeof formatId === "string" && formatId.trim() !== "") {
    const format = await formatsRepo.getById(formatId.trim());
    if (!format || format.tenantId !== tenantId) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "Format non trovato o non appartiene a questo club", requestId),
        { status: 400 }
      );
    }
  }

  if (!VALID_VISIBILITY.includes(visibility as (typeof VALID_VISIBILITY)[number])) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "visibility must be one of: PUBLIC, UNLISTED, PRIVATE", requestId),
      { status: 400 }
    );
  }

  const ctx = await requireTenantRole(tenantId, auth.session, ALLOWED_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Non autorizzato: solo owner o manager possono creare eventi", requestId),
      { status: 403 }
    );
  }

  // La FK garantisce che la location esista, non che sia di QUESTO club: lo
  // verifichiamo per impedire di puntare a una sede di un altro tenant.
  const location = await locationsRepo.getById(locationId);
  if (!location || location.tenantId !== tenantId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Sede non trovata o non appartiene a questo club", requestId),
      { status: 400 }
    );
  }

  const payload: CreateEventPayload = {
    tenantId,
    locationId,
    name,
    dateStart,
    dateEnd,
    visibility: visibility as CreateEventPayload["visibility"],
    currency,
    formatId: typeof formatId === "string" && formatId.trim() !== "" ? formatId.trim() : undefined,
  };

  const result = await createEvent(payload, auth.session.uid);

  if (result.ok) {
    return NextResponse.json(jsonSuccess(result.event, requestId));
  }

  // Use specific code when available (es. EVENT_DAY_TAKEN per regola 1 serata/giorno)
  const errCode = result.code ?? "BAD_REQUEST";
  const status = result.code === "EVENT_DAY_TAKEN" ? 409 : 400;
  return NextResponse.json(jsonErrorStructured(errCode, result.error, requestId), { status });
}
