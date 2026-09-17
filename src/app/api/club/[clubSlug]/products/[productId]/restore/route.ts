import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireTenantRole } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as productsService from "@/services/products.service";
import { getHttpStatusForProductErrorCode } from "@/services/products.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

/**
 * POST /api/club/[clubSlug]/products/[productId]/restore
 * Ripristina: imposta active=true. Blocca con 409 se esiste già un prodotto attivo
 * con lo stesso nome (rinomina prima di ripristinare).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string; productId: string }> }
) {
  const { clubSlug, productId } = await params;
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
      jsonErrorStructured("FORBIDDEN", "Solo owner, admin o manager possono ripristinare prodotti", requestId),
      { status: 403 }
    );
  }

  const result = await productsService.restoreProduct(tenant.id, productId);
  if (!result.ok) {
    const status = getHttpStatusForProductErrorCode(result.code);
    return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId), { status });
  }
  return NextResponse.json(jsonSuccess(result.data, requestId));
}
