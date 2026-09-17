import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireTenantRole } from "@/lib/rbac";
import { FINANCE_READ_ROLES } from "@/lib/session";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as warehouseReports from "@/services/warehouse-reports.service";
import {
  toCsv,
  formatCentsForCsv,
  sanitizeFilename,
} from "@/lib/reports/csv-builder";

/**
 * GET /api/club/[clubSlug]/warehouse-reports/slow-movers?days=30&format=json|csv
 *
 * Prodotti con stock > 0 e senza ORDER_CONSUMED da almeno `days` giorni.
 * Include anche prodotti mai venduti (`lastSoldAt = null`).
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

  // TS-0.1: dati finanziari leggibili solo dai ruoli in FINANCE_READ_ROLES.
  const ctx = await requireTenantRole(tenant.id, auth.session, FINANCE_READ_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Accesso al club negato", requestId),
      { status: 403 }
    );
  }

  const sp = request.nextUrl.searchParams;
  const daysParam = sp.get("days");
  const days = daysParam ? Number.parseInt(daysParam, 10) : NaN;
  const daysSinceLastSale =
    Number.isFinite(days) && Number.isInteger(days) && days >= 1 ? days : 30;

  const data = await warehouseReports.getSlowMovers(tenant.id, {
    daysSinceLastSale,
  });

  if (sp.get("format") === "csv") {
    const headers = [
      "Prodotto",
      "Litraggio",
      "Categoria",
      "Pezzi in stock",
      "Valore stock (EUR)",
      "Ultima vendita",
      "Giorni dall'ultima vendita",
    ];
    const rows = data.map((r) => [
      r.productName,
      r.productVolumeLabel ?? "",
      r.productCategory,
      r.stockTotal,
      formatCentsForCsv(r.stockValueCents),
      r.lastSoldAt ?? "Mai venduto",
      r.daysSinceLastSale != null ? r.daysSinceLastSale : "—",
    ]);
    const csv = toCsv(headers, rows);
    const filename = sanitizeFilename(`slow_movers_${clubSlug}_${daysSinceLastSale}gg.csv`);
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
