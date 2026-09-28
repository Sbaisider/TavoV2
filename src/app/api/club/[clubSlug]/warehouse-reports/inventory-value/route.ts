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
 * GET /api/club/[clubSlug]/warehouse-reports/inventory-value?format=json|csv
 *
 * Valore patrimoniale dello stock fisico (a listino corrente), breakdown per zona.
 */
export const GET = withTenantRoute<{ clubSlug: string }>(
  {
    // TS-0.1: dati finanziari leggibili solo dai ruoli in FINANCE_READ_ROLES.
    roles: FINANCE_READ_ROLES,
    roleMessage: "Accesso al club negato",
  },
  async (request, ctx) => {
    const data = await warehouseReports.getInventoryValue(ctx.tenant.id);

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
      const filename = sanitizeFilename(`valore_inventario_${ctx.tenant.slug}.csv`);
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
