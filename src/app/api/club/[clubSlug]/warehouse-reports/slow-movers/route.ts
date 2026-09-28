import { NextResponse } from "next/server";
import { jsonSuccess } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { FINANCE_READ_ROLES } from "@/lib/session";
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
export const GET = withTenantRoute<{ clubSlug: string }>(
  {
    // TS-0.1: dati finanziari leggibili solo dai ruoli in FINANCE_READ_ROLES.
    roles: FINANCE_READ_ROLES,
    roleMessage: "Accesso al club negato",
  },
  async (request, ctx) => {
    const sp = request.nextUrl.searchParams;
    const daysParam = sp.get("days");
    const days = daysParam ? Number.parseInt(daysParam, 10) : NaN;
    const daysSinceLastSale =
      Number.isFinite(days) && Number.isInteger(days) && days >= 1 ? days : 30;

    const data = await warehouseReports.getSlowMovers(ctx.tenant.id, {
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
      const filename = sanitizeFilename(
        `slow_movers_${ctx.tenant.slug}_${daysSinceLastSale}gg.csv`
      );
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}"`,
        },
      });
    }

    return NextResponse.json(jsonSuccess(data, ctx.requestId));
  }
);
