import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireTenantRole } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as stockLoadsService from "@/services/stock-loads.service";
import { getHttpStatusForStockLoadErrorCode } from "@/services/stock-loads.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

/**
 * PATCH /api/club/[clubSlug]/stock-loads/[loadId]
 * Aggiorna SOLO i metadati del carico (fornitore, n. bolla, note).
 * Le righe sono immutabili dopo creazione.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string; loadId: string }> }
) {
  const { clubSlug, loadId } = await params;
  const requestId = getOrCreateRequestId(request.headers);

  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), { status: 401 });
  }

  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId), { status: 404 });
  }

  const ctx = await requireTenantRole(tenant.id, auth.session, WRITE_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner, admin o manager possono modificare carichi", requestId),
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "JSON non valido", requestId), { status: 400 });
  }
  const rec = body !== null && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};

  const payload: stockLoadsService.UpdateLoadPayload = {};
  if (rec.supplierName !== undefined) {
    payload.supplierName = typeof rec.supplierName === "string" ? rec.supplierName : null;
  }
  if (rec.documentRef !== undefined) {
    payload.documentRef = typeof rec.documentRef === "string" ? rec.documentRef : null;
  }
  if (rec.notes !== undefined) {
    payload.notes = typeof rec.notes === "string" ? rec.notes : null;
  }

  const result = await stockLoadsService.updateLoadMetadata(tenant.id, loadId, payload);
  if (!result.ok) {
    const status = getHttpStatusForStockLoadErrorCode(result.code);
    return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId), { status });
  }
  return NextResponse.json(jsonSuccess(result.data, requestId));
}

/**
 * DELETE /api/club/[clubSlug]/stock-loads/[loadId]
 * Elimina il carico SOLO se la merce caricata è ancora interamente nel magazzino centrale
 * (nessuna unità smistata, nessuna impegnata in ordini). 409 LOAD_NOT_REVERSIBLE altrimenti.
 * In transazione decrementa il centrale + DELETE carico (cascade su righe).
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string; loadId: string }> }
) {
  const { clubSlug, loadId } = await params;
  const requestId = getOrCreateRequestId(request.headers);

  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), { status: 401 });
  }

  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId), { status: 404 });
  }

  const ctx = await requireTenantRole(tenant.id, auth.session, WRITE_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner, admin o manager possono eliminare carichi", requestId),
      { status: 403 }
    );
  }

  const result = await stockLoadsService.deleteLoad(tenant.id, loadId, auth.session.uid);
  if (!result.ok) {
    const status = getHttpStatusForStockLoadErrorCode(result.code);
    const details =
      "blockingProductName" in result && result.blockingProductName
        ? { blockingProductName: result.blockingProductName }
        : undefined;
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId, details),
      { status }
    );
  }
  return NextResponse.json(jsonSuccess({ ok: true }, requestId));
}
