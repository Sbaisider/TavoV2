import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as warehouseZonesRepo from "@/repos/warehouse-zones.repo";
import * as warehouseStockRepo from "@/repos/warehouse-stock.repo";

/**
 * GET /api/club/[clubSlug]/warehouse-stock?zoneId=...
 *
 * Stock disponibile per una zona, usato dal composer ordini per il dropdown prodotti.
 * Per ogni riga: nome, categoria, volumeLabel, immagine, prezzo unitario (snapshot),
 * available = quantity - qty_reserved. Esclusi prodotti archiviati (productActive=false).
 *
 * Visibile a qualunque membership del tenant. La zona deve appartenere allo stesso tenant.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const { clubSlug } = await params;
  const requestId = getOrCreateRequestId(request.headers);

  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId),
      { status: 404 }
    );
  }

  const ctx = await requireMembership(tenant.id, auth.session);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Accesso al club negato", requestId),
      { status: 403 }
    );
  }

  const zoneId = request.nextUrl.searchParams.get("zoneId")?.trim() ?? "";
  if (!zoneId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Query zoneId obbligatoria", requestId),
      { status: 400 }
    );
  }

  // La zona deve esistere e appartenere al tenant (tenant scoping).
  const zone = await warehouseZonesRepo.getByIdAndTenant(zoneId, tenant.id);
  if (!zone) {
    return NextResponse.json(
      jsonErrorStructured("ZONE_NOT_FOUND", "Zona non trovata", requestId),
      { status: 404 }
    );
  }

  const rows = await warehouseStockRepo.listByZoneId(zoneId);
  // Esclude prodotti archiviati e mappa al payload UI con `available` precalcolato.
  const data = rows
    .filter((r) => r.productActive)
    .map((r) => ({
      productId: r.productId,
      productName: r.productName,
      productCategory: r.productCategory,
      productVolumeLabel: r.productVolumeLabel,
      productImageUrl: r.productImageUrl,
      defaultPriceCents: r.productDefaultPriceCents,
      quantity: r.quantity,
      qtyReserved: r.qtyReserved,
      available: r.quantity - r.qtyReserved,
    }));

  return NextResponse.json(jsonSuccess(data, requestId));
}
