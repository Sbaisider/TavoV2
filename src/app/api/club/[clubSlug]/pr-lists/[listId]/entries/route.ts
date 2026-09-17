import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership, requireApproverRole } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import { addGuestEntryAsStaff, listEntriesForList } from "@/services/pr.service";

/**
 * GET  /api/club/[clubSlug]/pr-lists/[listId]/entries → entries della lista (ogni membro)
 * POST /api/club/[clubSlug]/pr-lists/[listId]/entries → aggiunge ospite { guestName, pax } (approver),
 *      nasce APPROVED con codice ingresso pronto.
 */

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string; listId: string }> }
) {
  const { clubSlug, listId } = await params;
  const requestId = getOrCreateRequestId(request.headers);

  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), {
      status: 401,
    });
  }
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId), {
      status: 404,
    });
  }
  const ctx = await requireMembership(tenant.id, auth.session);
  if (!ctx) {
    return NextResponse.json(jsonErrorStructured("FORBIDDEN", "Accesso al club negato", requestId), {
      status: 403,
    });
  }

  const entries = await listEntriesForList(tenant.id, listId);
  if ("error" in entries) {
    return NextResponse.json(jsonErrorStructured("NOT_FOUND", entries.error, requestId), {
      status: 404,
    });
  }
  return NextResponse.json(jsonSuccess({ entries }, requestId));
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string; listId: string }> }
) {
  const { clubSlug, listId } = await params;
  const requestId = getOrCreateRequestId(request.headers);

  const auth = await requireFreshAuth(request);
  if (!auth.session || auth.session.userId === undefined) {
    return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), {
      status: 401,
    });
  }
  const userId = auth.session.userId;
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId), {
      status: 404,
    });
  }
  const ctx = await requireMembership(tenant.id, auth.session);
  if (!ctx || !requireApproverRole(ctx.membership.role)) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner, admin o manager possono aggiungere ospiti", requestId),
      { status: 403 }
    );
  }

  const body = (await request.json().catch(() => null)) as {
    guestName?: string;
    pax?: number;
  } | null;
  if (!body?.guestName || body?.pax == null) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "guestName e pax obbligatori", requestId),
      { status: 400 }
    );
  }

  const result = await addGuestEntryAsStaff(userId, {
    tenantId: tenant.id,
    prListId: listId,
    guestName: body.guestName,
    pax: body.pax,
  });
  if ("error" in result) {
    return NextResponse.json(jsonErrorStructured("BAD_REQUEST", result.error, requestId), {
      status: 400,
    });
  }
  return NextResponse.json(jsonSuccess(result, requestId));
}
