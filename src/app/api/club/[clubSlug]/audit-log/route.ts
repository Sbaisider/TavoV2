import { NextResponse } from "next/server";
import { jsonSuccess } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { listAuditLogForTenant } from "@/services/audit-log.service";

/**
 * GET /api/club/[clubSlug]/audit-log?action=&entityType=&from=&to=&actor=&page=
 *
 * Audit log del tenant, paginato, filtri per azione e tipo entità, range data
 * (from/to, date-only o ISO) e ricerca operatore (actor, substring sul nome).
 * Solo ruoli approver (owner/admin/manager): è la cronologia di chi ha
 * fatto cosa, non roba da staff generico.
 */
export const GET = withTenantRoute<{ clubSlug: string }>(
  {
    approver: true,
    roleMessage: "Solo owner, admin o manager possono vedere l'audit log",
  },
  async (request, ctx) => {
    const sp = request.nextUrl.searchParams;
    const pageRaw = Number.parseInt(sp.get("page") ?? "1", 10);
    const actorRaw = sp.get("actor")?.trim();
    const data = await listAuditLogForTenant(ctx.tenant.id, {
      action: sp.get("action") ?? undefined,
      entityType: sp.get("entityType") ?? undefined,
      from: sp.get("from") ?? undefined,
      to: sp.get("to") ?? undefined,
      actor: actorRaw ? actorRaw : undefined,
      page: Number.isFinite(pageRaw) ? pageRaw : 1,
    });
    return NextResponse.json(jsonSuccess(data, ctx.requestId));
  }
);
