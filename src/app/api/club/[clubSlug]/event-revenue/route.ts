import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { FINANCE_READ_ROLES } from "@/lib/session";
import { guardEventInScope } from "@/lib/club-scope-guard";
import { reconcileEventRevenue } from "@/services/event-revenue-reconciliation.service";
import { toCsv, formatCentsForCsv, sanitizeFilename, type CsvValue } from "@/lib/reports/csv-builder";

/**
 * GET /api/club/[clubSlug]/event-revenue?eventId=...&format=json|csv
 *
 * T3 — Report riconciliazione incassi serata: cover (ingresso) + consumo (ordini),
 * flussi separati sommati, con i blocchi che impediscono la riconciliazione.
 */
export const GET = withTenantRoute<{ clubSlug: string }>(
  {
    // TS-0.1: dati finanziari leggibili solo dai ruoli in FINANCE_READ_ROLES.
    roles: FINANCE_READ_ROLES,
    roleMessage: "Accesso al club negato",
  },
  async (request, ctx) => {
    const eventId = request.nextUrl.searchParams.get("eventId");
    if (!eventId) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "Parametro eventId obbligatorio", ctx.requestId),
        { status: 400 }
      );
    }

    const scopeForbidden = await guardEventInScope(
      ctx.membership.scope,
      ctx.tenant.id,
      eventId,
      ctx.requestId
    );
    if (scopeForbidden) return scopeForbidden;

    const report = await reconcileEventRevenue(ctx.tenant.id, eventId);
    if (!report) {
      return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Serata non trovata", ctx.requestId), {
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
      const filename = sanitizeFilename(`incassi_serata_${ctx.tenant.slug}_${report.event.name}.csv`);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}"`,
        },
      });
    }

    return NextResponse.json(jsonSuccess(report, ctx.requestId));
  }
);
