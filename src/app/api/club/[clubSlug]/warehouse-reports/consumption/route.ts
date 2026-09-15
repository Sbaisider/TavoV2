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
  const groupBy = sp.get("groupBy");
  const data = await warehouseReports.getConsumptionByPeriod(tenant.id, {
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
      `consumi_${clubSlug}_${sp.get("from") ?? "30gg"}_${sp.get("to") ?? "oggi"}.csv`
    );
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
