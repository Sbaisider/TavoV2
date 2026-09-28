import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as productsService from "@/services/products.service";
import { getHttpStatusForProductErrorCode } from "@/services/products.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

type RouteParams = { clubSlug: string; productId: string };

/**
 * PATCH /api/club/[clubSlug]/products/[productId]
 * Aggiorna campi di un prodotto. Body parziale: { name?, category?, defaultPriceCents?, sortOrder? }.
 * Solo owner/admin/manager.
 */
export const PATCH = withTenantRoute<RouteParams>(
  {
    roles: WRITE_ROLES,
    roleMessage: "Solo owner, admin o manager possono gestire il catalogo",
  },
  async (request, ctx) => {
    const { productId } = ctx.params;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "JSON non valido", ctx.requestId), { status: 400 });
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

    const result = await productsService.updateProduct(ctx.tenant.id, productId, patch, ctx.userId);
    if (!result.ok) {
      const status = getHttpStatusForProductErrorCode(result.code);
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), { status });
    }
    return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
  }
);

/**
 * DELETE /api/club/[clubSlug]/products/[productId]
 * Hard delete. Bloccato se il prodotto è presente in ordini storici o carichi storici.
 * Per "rimuovere dalla vendita" senza perdere lo storico, usare Archivia.
 */
export const DELETE = withTenantRoute<RouteParams>(
  {
    roles: WRITE_ROLES,
    roleMessage: "Solo owner, admin o manager possono eliminare prodotti",
  },
  async (request, ctx) => {
    const { productId } = ctx.params;

    const result = await productsService.deleteProduct(ctx.tenant.id, productId);
    if (!result.ok) {
      const status = getHttpStatusForProductErrorCode(result.code);
      const details =
        "orderItemCount" in result || "loadItemCount" in result
          ? {
              orderItemCount: "orderItemCount" in result ? result.orderItemCount : undefined,
              loadItemCount: "loadItemCount" in result ? result.loadItemCount : undefined,
            }
          : undefined;
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId, details), { status });
    }
    return NextResponse.json(jsonSuccess({ ok: true }, ctx.requestId));
  }
);
