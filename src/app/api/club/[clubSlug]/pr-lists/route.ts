import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership, requireApproverRole } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as eventsRepo from "@/repos/events.repo";
import { createList, listListsForEvent } from "@/services/pr.service";

/**
 * GET  /api/club/[clubSlug]/pr-lists?eventId=...  → liste della serata con conteggi (ogni membro)
 * POST /api/club/[clubSlug]/pr-lists              → crea lista { eventId, name, visibility } (approver)
 */

async function resolveContext(request: NextRequest, clubSlug: string) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
  if (!auth.session || auth.session.userId === undefined) {
    return {
      error: NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), {
        status: 401,
      }),
    } as const;
  }
  const userId = auth.session.userId;
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return {
      error: NextResponse.json(jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId), {
        status: 404,
      }),
    } as const;
  }
  const ctx = await requireMembership(tenant.id, auth.session);
  if (!ctx) {
    return {
      error: NextResponse.json(jsonErrorStructured("FORBIDDEN", "Accesso al club negato", requestId), {
        status: 403,
      }),
    } as const;
  }
  return { requestId, userId, tenant, ctx } as const;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const { clubSlug } = await params;
  const resolved = await resolveContext(request, clubSlug);
  if ("error" in resolved) return resolved.error;
  const { requestId, tenant } = resolved;

  const eventId = request.nextUrl.searchParams.get("eventId");
  if (!eventId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Parametro eventId obbligatorio", requestId),
      { status: 400 }
    );
  }
  const lists = await listListsForEvent(tenant.id, eventId);
  return NextResponse.json(jsonSuccess({ lists }, requestId));
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const { clubSlug } = await params;
  const resolved = await resolveContext(request, clubSlug);
  if ("error" in resolved) return resolved.error;
  const { requestId, userId, tenant, ctx } = resolved;

  if (!requireApproverRole(ctx.membership.role)) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner, admin o manager possono creare liste", requestId),
      { status: 403 }
    );
  }

  const body = (await request.json().catch(() => null)) as {
    eventId?: string;
    name?: string;
    visibility?: string;
  } | null;
  if (!body?.eventId || !body?.name) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "eventId e name obbligatori", requestId),
      { status: 400 }
    );
  }
  const visibility =
    body.visibility === "LINK_ONLY" || body.visibility === "STAFF_ONLY" ? body.visibility : "PUBLIC";

  const event = await eventsRepo.getById(body.eventId);
  if (!event || event.tenantId !== tenant.id) {
    return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Serata non trovata", requestId), {
      status: 404,
    });
  }

  const result = await createList(userId, {
    tenantId: tenant.id,
    locationId: event.locationId,
    eventId: event.id,
    name: body.name,
    visibility,
  });
  if ("error" in result) {
    return NextResponse.json(jsonErrorStructured("BAD_REQUEST", result.error, requestId), {
      status: 400,
    });
  }
  return NextResponse.json(jsonSuccess({ listId: result.id }, requestId));
}
