import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireTenantRole } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as taxonomies from "@/services/product-taxonomies.service";
import { getHttpStatusForTaxonomyErrorCode } from "@/services/product-taxonomies.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

/** PATCH body: { name?, sortOrder? } */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string; id: string }> }
) {
  const { clubSlug, id } = await params;
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
  if (!auth.session) return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), { status: 401 });
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId), { status: 404 });
  const ctx = await requireTenantRole(tenant.id, auth.session, WRITE_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner, admin o manager possono modificare le categorie", requestId),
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

  const patch: Partial<taxonomies.CategoryPayload> = {};
  if (rec.name !== undefined) patch.name = typeof rec.name === "string" ? rec.name : "";
  if (rec.sortOrder !== undefined) patch.sortOrder = typeof rec.sortOrder === "number" ? rec.sortOrder : NaN;

  const result = await taxonomies.updateCategory(tenant.id, id, patch);
  if (!result.ok) {
    const status = getHttpStatusForTaxonomyErrorCode(result.code);
    return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId), { status });
  }
  return NextResponse.json(jsonSuccess(result.data, requestId));
}

/** DELETE: blocco 409 se la categoria è in uso (prodotti che la usano). */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string; id: string }> }
) {
  const { clubSlug, id } = await params;
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
  if (!auth.session) return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), { status: 401 });
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId), { status: 404 });
  const ctx = await requireTenantRole(tenant.id, auth.session, WRITE_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner, admin o manager possono eliminare categorie", requestId),
      { status: 403 }
    );
  }

  const result = await taxonomies.deleteCategory(tenant.id, id);
  if (!result.ok) {
    const status = getHttpStatusForTaxonomyErrorCode(result.code);
    const details = "productCount" in result ? { productCount: result.productCount } : undefined;
    return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId, details), { status });
  }
  return NextResponse.json(jsonSuccess({ ok: true }, requestId));
}
