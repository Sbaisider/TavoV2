import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireTenantRole } from "@/lib/rbac";
import { FINANCE_READ_ROLES } from "@/lib/session";
import { guardEventInScope } from "@/lib/club-scope-guard";
import * as tenantsRepo from "@/repos/tenants.repo";
import { reconcileEventRevenue } from "@/services/event-revenue-reconciliation.service";
import { toCsv, formatCentsForCsv, sanitizeFilename, type CsvValue } from "@/lib/reports/csv-builder";

/**
 * GET /api/club/[clubSlug]/event-revenue?eventId=...&format=json|csv
 *
 * T3 — Report riconciliazione incassi serata: cover (ingresso) + consumo (ordini),
 * flussi separati sommati, con i blocchi che impediscono la riconciliazione.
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
    return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId), {
      status: 404,
    });
  }

  // TS-0.1: dati finanziari leggibili solo dai ruoli in FINANCE_READ_ROLES.
  const ctx = await requireTenantRole(tenant.id, auth.session, FINANCE_READ_ROLES);
  if (!ctx) {
    return NextResponse.json(jsonErrorStructured("FORBIDDEN", "Accesso al club negato", requestId), {
      status: 403,
    });
  }

  const eventId = request.nextUrl.searchParams.get("eventId");
  if (!eventId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Parametro eventId obbligatorio", requestId),
      { status: 400 }
    );
  }

  const scopeForbidden = await guardEventInScope(ctx.membership.scope, tenant.id, eventId, requestId);
  if (scopeForbidden) return scopeForbidden;

  const report = await reconcileEventRevenue(tenant.id, eventId);
  if (!report) {
    return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Serata non trovata", requestId), {
      status: 404,
    });
  }

  if (request.nextUrl.searchParams.get("format") === "csv") {
    const rows: CsvValue[][] = [];
    rows.push(["Cover", "Totale (EUR)", formatCentsForCsv(report.cover.totalCents)]);
    rows.push(["Cover", "Incassato (EUR)", formatCentsForCsv(report.cover.collectedCents)]);
    rows.push(["Cover", "Da incassare (EUR)", formatCentsForCsv(report.cover.outstandingCents)]);
    rows.push(["Cover", "Prenotazioni", report.cover.reservations]);
    rows.push(["Cover", "Prenotazioni saldate", report.cover.fullyPaidReservations]);
    rows.push(["Cover", "Anomalie", report.cover.anomalies]);
    rows.push([]);
    rows.push(["Consumo", "Terminato (EUR)", formatCentsForCsv(report.consumption.revenueDoneCents)]);
    rows.push([
      "Consumo",
      "In lavorazione (EUR)",
      formatCentsForCsv(report.consumption.revenueInProgressCents),
    ]);
    rows.push(["Consumo", "Ordini aperti", report.consumption.openOrders]);
    for (const [status, count] of Object.entries(report.consumption.byStatus)) {
      rows.push(["Ordini per stato", status, count]);
    }
    rows.push([]);
    rows.push(["Serata", "Incasso realizzato (EUR)", formatCentsForCsv(report.serata.incassoCents)]);
    rows.push(["Serata", "Riconciliata", report.serata.reconciled ? "sì" : "no"]);
    rows.push(["Serata", "Blocchi", report.serata.blockers.join(", ")]);

    const csv = toCsv(["Sezione", "Voce", "Valore"], rows);
    const filename = sanitizeFilename(`incassi_serata_${clubSlug}_${report.event.name}.csv`);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  }

  return NextResponse.json(jsonSuccess(report, requestId));
}
