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
 * GET /api/club/[clubSlug]/warehouse-reports/consumption
 *
 * Query params (tutti opzionali):
 *   - from     : YYYY-MM-DD (default: 30 giorni fa)
 *   - to       : YYYY-MM-DD (default: oggi)
 *   - groupBy  : day | week | month (default: day)
 *   - productId: filtro singolo prodotto
 *   - format   : json (default) | csv
 *
 * Lettura aperta a qualsiasi membro del tenant.
 */
export const GET = withTenantRoute<{ clubSlug: string }>(
  {
    // TS-0.1: dati finanziari leggibili solo dai ruoli in FINANCE_READ_ROLES.
    roles: FINANCE_READ_ROLES,
    roleMessage: "Accesso al club negato",
  },
  async (request, ctx) => {
    const sp = request.nextUrl.searchParams;
    const groupBy = sp.get("groupBy");
    const data = await warehouseReports.getConsumptionByPeriod(ctx.tenant.id, {
      from: sp.get("from") ?? undefined,
      to: sp.get("to") ?? undefined,
      groupBy:
        groupBy === "week" || groupBy === "month" || groupBy === "day"
          ? groupBy
          : undefined,
      productId: sp.get("productId") ?? undefined,
    });

    if (sp.get("format") === "csv") {
      const headers = [
        "Periodo",
        "Prodotto",
        "Litraggio",
        "Pezzi consumati",
        "Revenue stimata (EUR)",
      ];
      const rows = data.map((r) => [
        r.periodKey,
        r.productName,
        r.productVolumeLabel ?? "",
        r.quantity,
        formatCentsForCsv(r.revenueCentsEstimated),
      ]);
      const csv = toCsv(headers, rows);
      const filename = sanitizeFilename(
        `consumi_${ctx.tenant.slug}_${sp.get("from") ?? "30gg"}_${sp.get("to") ?? "oggi"}.csv`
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
