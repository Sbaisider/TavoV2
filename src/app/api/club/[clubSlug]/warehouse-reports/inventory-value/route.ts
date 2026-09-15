import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as warehouseReports from "@/services/warehouse-reports.service";
import {
  toCsv,
  formatCentsForCsv,
  sanitizeFilename,
} from "@/lib/reports/csv-builder";

/**
 * GET /api/club/[clubSlug]/warehouse-reports/inventory-value?format=json|csv
 *
 * Valore patrimoniale dello stock fisico (a listino corrente), breakdown per zona.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const { clubSlug } = await params;
  const requestId = getOrCreateRequestId(request.headers);

  const auth = await requireFreshAuth(request);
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

  const data = await warehouseReports.getInventoryValue(tenant.id);

  if (request.nextUrl.searchParams.get("format") === "csv") {
    const headers = [
      "Zona",
      "Tipo",
      "Prodotti distinti",
      "Pezzi totali",
      "Valore (EUR)",
    ];
    const rows = data.byZone.map((z) => [
      z.zoneName,
      z.zoneIsMain ? "Magazzino centrale" : "Zona ordini",
      z.distinctProducts,
      z.totalQuantity,
      formatCentsForCsv(z.valueCents),
    ]);
    // Riga di totale come ultima riga
    rows.push([
      "TOTALE",
      "",
      data.distinctProducts,
      data.totalQuantity,
      formatCentsForCsv(data.totalValueCents),
    ]);
    const csv = toCsv(headers, rows);
    const filename = sanitizeFilename(`valore_inventario_${clubSlug}.csv`);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  }

  return NextResponse.json(jsonSuccess(data, requestId));
}
