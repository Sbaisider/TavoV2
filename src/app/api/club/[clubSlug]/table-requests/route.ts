import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireMembership, requireTenantRole } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as tableRequestsService from "@/services/table-requests.service";

const TABLE_REQUEST_CREATE_ROLES = tableRequestsService.TABLE_REQUEST_CREATE_ROLES;

type Params = { params: Promise<{ clubSlug: string }> };

/**
 * GET /api/club/[clubSlug]/table-requests?eventId=...
 * List table requests for an event (requests-only mode).
 * Owner, manager, cassa: all requests. PR: only requests they created.
 */
export async function GET(request: NextRequest, { params }: Params) {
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
  if (!tableRequestsService.TABLE_REQUEST_VIEW_ROLES.includes(ctx.membership.role as (typeof tableRequestsService.TABLE_REQUEST_VIEW_ROLES)[number])) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Ruolo non abilitato a visualizzare le richieste tavolo", requestId),
      { status: 403 }
    );
  }

  const eventId = request.nextUrl.searchParams.get("eventId") || "";
  if (!eventId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "eventId è richiesto", requestId),
      { status: 400 }
    );
  }

  const result = await tableRequestsService.listTableRequestsForEvent(
    tenant.id,
    eventId,
    auth.session.uid,
    ctx.membership.role
  );
  if (!result.ok) {
    const status = result.code === tableRequestsService.TABLE_REQUEST_ERROR_CODES.EVENT_NOT_FOUND ? 404 : 400;
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status }
    );
  }

  return NextResponse.json(
    jsonSuccess({ eventId: result.eventId, requests: result.requests }, requestId)
  );
}

/**
 * POST /api/club/[clubSlug]/table-requests
 * Create a table request (requests-only mode). Tenant from clubSlug.
 * Body: { eventId, guestName?, peopleCount?, requestedZone?, prName?, expectedArrival?, notes? }
 * Roles: owner, manager, pr.
 */
export async function POST(request: NextRequest, { params }: Params) {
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

  const ctx = await requireTenantRole(tenant.id, auth.session, TABLE_REQUEST_CREATE_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured(
        "FORBIDDEN",
        "Solo owner, manager o PR possono creare richieste tavolo",
        requestId
      ),
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Corpo JSON non valido", requestId),
      { status: 400 }
    );
  }

  const eventId = typeof body.eventId === "string" ? body.eventId.trim() : "";
  if (!eventId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "eventId è richiesto", requestId),
      { status: 400 }
    );
  }

  const result = await tableRequestsService.createTableRequest(tenant.id, {
    eventId,
    guestName:
      body.guestName === undefined || body.guestName === null
        ? null
        : typeof body.guestName === "string"
          ? body.guestName
          : null,
    peopleCount:
      body.peopleCount === undefined || body.peopleCount === null
        ? undefined
        : Number.isFinite(Number(body.peopleCount))
          ? Number(body.peopleCount)
          : undefined,
    requestedZone:
      body.requestedZone === undefined || body.requestedZone === null
        ? null
        : typeof body.requestedZone === "string"
          ? body.requestedZone
          : null,
    prName:
      body.prName === undefined || body.prName === null
        ? null
        : typeof body.prName === "string"
          ? body.prName
          : null,
    expectedArrival:
      body.expectedArrival === undefined || body.expectedArrival === null
        ? null
        : typeof body.expectedArrival === "string"
          ? body.expectedArrival
          : null,
    notes:
      body.notes === undefined || body.notes === null
        ? null
        : typeof body.notes === "string"
          ? body.notes
          : null,
  }, auth.session.uid);
  if (!result.ok) {
    const status = result.code === tableRequestsService.TABLE_REQUEST_ERROR_CODES.EVENT_NOT_FOUND ? 404 : 400;
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status }
    );
  }

  return NextResponse.json(jsonSuccess(result.request, requestId), { status: 201 });
}

