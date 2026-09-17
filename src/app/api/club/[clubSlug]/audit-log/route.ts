import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership, requireApproverRole } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import { listAuditLogForTenant } from "@/services/audit-log.service";

/**
 * GET /api/club/[clubSlug]/audit-log?action=&entityType=&from=&to=&actor=&page=
 *
 * Audit log del tenant, paginato, filtri per azione e tipo entità, range data
 * (from/to, date-only o ISO) e ricerca operatore (actor, substring sul nome).
 * Solo ruoli approver (owner/admin/manager): è la cronologia di chi ha
 * fatto cosa, non roba da staff generico.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const { clubSlug } = await params;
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
  if (!ctx || !requireApproverRole(ctx.membership.role)) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner, admin o manager possono vedere l'audit log", requestId),
      { status: 403 }
    );
  }

  const sp = request.nextUrl.searchParams;
  const pageRaw = Number.parseInt(sp.get("page") ?? "1", 10);
  const actorRaw = sp.get("actor")?.trim();
  const data = await listAuditLogForTenant(tenant.id, {
    action: sp.get("action") ?? undefined,
    entityType: sp.get("entityType") ?? undefined,
    from: sp.get("from") ?? undefined,
    to: sp.get("to") ?? undefined,
    actor: actorRaw ? actorRaw : undefined,
    page: Number.isFinite(pageRaw) ? pageRaw : 1,
  });
  return NextResponse.json(jsonSuccess(data, requestId));
}
