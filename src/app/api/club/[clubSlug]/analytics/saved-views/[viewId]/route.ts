import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { deleteSavedView } from "@/services/analytics-saved-views.service";

type RouteParams = { clubSlug: string; viewId: string };

/**
 * DELETE /api/club/[clubSlug]/analytics/saved-views/[viewId]
 * Elimina una vista salvata dell'utente corrente (scoped a tenant+user).
 */
export const DELETE = withTenantRoute<RouteParams>({}, async (_request, ctx) => {
  const ok = deleteSavedView(ctx.tenant.id, ctx.userId, ctx.params.viewId);
  if (!ok) {
    return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Vista non trovata", ctx.requestId), { status: 404 });
  }
  return NextResponse.json(jsonSuccess({ deleted: true }, ctx.requestId));
});
