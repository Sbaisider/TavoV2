import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import { deleteSavedView } from "@/services/analytics-saved-views.service";

/**
 * DELETE /api/club/[clubSlug]/analytics/saved-views/[viewId]
 * Elimina una vista salvata dell'utente corrente (scoped a tenant+user).
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string; viewId: string }> }
) {
  const { clubSlug, viewId } = await params;
  const requestId = getOrCreateRequestId(request.headers);

  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), { status: 401 });
  }
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId), { status: 404 });
  }
  const ctx = await requireMembership(tenant.id, auth.session);
  if (!ctx) {
    return NextResponse.json(jsonErrorStructured("FORBIDDEN", "Accesso al club negato", requestId), { status: 403 });
  }

  const ok = deleteSavedView(tenant.id, auth.session.uid, viewId);
  if (!ok) {
    return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Vista non trovata", requestId), { status: 404 });
  }
  return NextResponse.json(jsonSuccess({ deleted: true }, requestId));
}
