import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireTenantRole } from "@/lib/rbac";
import { FINANCE_READ_ROLES } from "@/lib/session";
import { guardEventInScope } from "@/lib/club-scope-guard";
import * as tenantsRepo from "@/repos/tenants.repo";
import { getEventPaymentsSummary } from "@/services/reservation-payments.service";
import { toCsv, formatCentsForCsv, sanitizeFilename, type CsvValue } from "@/lib/reports/csv-builder";

/**
 * GET /api/club/[clubSlug]/event-payments?eventId=...&format=json|csv
 *
 * T2 — Riepilogo pagamenti cover/ingresso della serata (per prenotazione + totali).
 * Cover e consumo (ordini) sono flussi separati: questo report copre SOLO il cover.
 * Lettura aperta a qualsiasi membro del tenant (come gli altri report), scope LIMITED escluso.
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

  const summary = await getEventPaymentsSummary(tenant.id, eventId);
  if (!summary) {
    return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Serata non trovata", requestId), {
      status: 404,
    });
  }

  if (request.nextUrl.searchParams.get("format") === "csv") {
    const headers = [
      "Tavolo",
      "Ospite",
      "Zona",
      "Stato",
      "Pax",
      "Cover totale (EUR)",
      "Incassato (EUR)",
      "Da incassare (EUR)",
      "Pagati",
      "Carta",
      "Contanti",
      "Anomalie",
    ];
    const rows: CsvValue[][] = summary.rows.map((r) => [
      r.venueTableCode ?? "—",
      r.guestName ?? "",
      r.zone ?? "",
      r.status,
      r.pax,
      formatCentsForCsv(r.coverTotalCents),
      formatCentsForCsv(r.coverCollectedCents),
      formatCentsForCsv(r.coverOutstandingCents),
      r.paidCount,
      r.cartaCount,
      r.contantiCount,
      r.anomalies.length,
    ]);
    rows.push([
      "TOTALE",
      "",
      "",
      "",
      summary.totals.paxTotal,
      formatCentsForCsv(summary.totals.coverTotalCents),
      formatCentsForCsv(summary.totals.coverCollectedCents),
      formatCentsForCsv(summary.totals.coverOutstandingCents),
      summary.totals.paidCount,
      "",
      "",
      summary.totals.anomalies,
    ]);

    const csv = toCsv(headers, rows);
    const filename = sanitizeFilename(`incassi_cover_${clubSlug}_${summary.event.name}.csv`);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  }

  return NextResponse.json(jsonSuccess(summary, requestId));
}
