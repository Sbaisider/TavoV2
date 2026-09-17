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
 * PATCH /api/club/[clubSlug]/products/[productId]
 * Aggiorna campi di un prodotto. Body parziale: { name?, category?, defaultPriceCents?, sortOrder? }.
 * Solo owner/admin/manager.
 */
export async function PATCH(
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
      jsonErrorStructured("FORBIDDEN", "Solo owner, admin o manager possono gestire il catalogo", requestId),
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

  const patch: productsService.UpdateProductPayload = {};
  if (rec.name !== undefined) patch.name = typeof rec.name === "string" ? rec.name : "";
  if (rec.category !== undefined) patch.category = typeof rec.category === "string" ? rec.category : "";
  if (rec.defaultPriceCents !== undefined) {
    patch.defaultPriceCents = typeof rec.defaultPriceCents === "number" ? rec.defaultPriceCents : NaN;
  }
  if (rec.sortOrder !== undefined) {
    patch.sortOrder = typeof rec.sortOrder === "number" ? rec.sortOrder : NaN;
  }
  if (rec.description !== undefined) {
    patch.description = typeof rec.description === "string" ? rec.description : null;
  }
  if (rec.volumeLabel !== undefined) {
    patch.volumeLabel = typeof rec.volumeLabel === "string" ? rec.volumeLabel : null;
  }
  if (rec.notes !== undefined) {
    patch.notes = typeof rec.notes === "string" ? rec.notes : null;
  }
  if (rec.packSize !== undefined) {
    patch.packSize =
      typeof rec.packSize === "number"
        ? rec.packSize
        : rec.packSize === null
        ? null
        : NaN; // farà fallire la validazione service-side con messaggio chiaro
  }

  const result = await productsService.updateProduct(tenant.id, productId, patch, auth.session.uid);
  if (!result.ok) {
    const status = getHttpStatusForProductErrorCode(result.code);
    return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId), { status });
  }
  return NextResponse.json(jsonSuccess(result.data, requestId));
}

/**
 * DELETE /api/club/[clubSlug]/products/[productId]
 * Hard delete. Bloccato se il prodotto è presente in ordini storici o carichi storici.
 * Per "rimuovere dalla vendita" senza perdere lo storico, usare Archivia.
 */
export async function DELETE(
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
      jsonErrorStructured("FORBIDDEN", "Solo owner, admin o manager possono eliminare prodotti", requestId),
      { status: 403 }
    );
  }

  const result = await productsService.deleteProduct(tenant.id, productId);
  if (!result.ok) {
    const status = getHttpStatusForProductErrorCode(result.code);
    const details =
      "orderItemCount" in result || "loadItemCount" in result
        ? {
            orderItemCount: "orderItemCount" in result ? result.orderItemCount : undefined,
            loadItemCount: "loadItemCount" in result ? result.loadItemCount : undefined,
          }
        : undefined;
    return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId, details), { status });
  }
  return NextResponse.json(jsonSuccess({ ok: true }, requestId));
}
