import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireMembership, requireApproverRole } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import { checkinByCode } from "@/services/pr.service";

/**
 * POST /api/club/[clubSlug]/pr-checkin  body: { code }
 *
 * Check-in in cassa tramite codice ingresso (digitato o letto dal QR con
 * lettore-tastiera). Solo ruoli approver. Risposta ok include nome/pax/lista
 * per conferma visiva immediata in cassa.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const { clubSlug } = await params;
  const requestId = getOrCreateRequestId(request.headers);

  const auth = await requireAuth(request);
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
      jsonErrorStructured("FORBIDDEN", "Solo owner, admin o manager possono fare check-in", requestId),
      { status: 403 }
    );
  }

  const body = (await request.json().catch(() => null)) as { code?: string } | null;
  if (!body?.code?.trim()) {
    return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "Codice obbligatorio", requestId), {
      status: 400,
    });
  }

  const result = await checkinByCode(userId, tenant.id, body.code);
  if (!result.ok) {
    const status = result.code === "NOT_FOUND" ? 404 : 409;
    return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId), {
      status,
    });
  }
  return NextResponse.json(jsonSuccess({ entry: result.entry }, requestId));
}
