import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import { guardEventInScope } from "@/lib/club-scope-guard";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as eventsRepo from "@/repos/events.repo";
import { getEventAnalytics } from "@/services/event-analytics.service";
import { toCsv, formatCentsForCsv, sanitizeFilename, type CsvValue } from "@/lib/reports/csv-builder";

/**
 * GET /api/club/[clubSlug]/event-analytics?eventId=...&format=json|csv
 *
 * Analytics aggregate di una singola serata (prenotazioni, ordini, top
 * prodotti, breakdown zone). Lettura aperta a qualsiasi membro del tenant,
 * come i warehouse-reports. format=csv scarica un file unico a sezioni
 * (KPI, ordini per stato, top prodotti, zone) Excel-friendly.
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

  const eventId = request.nextUrl.searchParams.get("eventId");
  if (!eventId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Parametro eventId obbligatorio", requestId),
      { status: 400 }
    );
  }
  const event = await eventsRepo.getById(eventId);
  if (!event || event.tenantId !== tenant.id) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Serata non trovata", requestId),
      { status: 404 }
    );
  }

  // Scope LIMITED: i dati di una serata fuori sede (incassi/ordini) non sono
  // accessibili a un membro che non ha quella sede in scope → 403.
  const scopeForbidden = await guardEventInScope(ctx.membership.scope, tenant.id, eventId, requestId);
  if (scopeForbidden) return scopeForbidden;

  const analytics = await getEventAnalytics(tenant.id, eventId);

  if (request.nextUrl.searchParams.get("format") === "csv") {
    // File unico a sezioni: prima colonna = sezione, righe vuote come separatori.
    const rows: CsvValue[][] = [];
    rows.push(["KPI", "Prenotazioni attive", analytics.reservations.active, ""]);
    rows.push(["KPI", "Prenotazioni cancellate", analytics.reservations.cancelled, ""]);
    rows.push(["KPI", "Pax attivi", analytics.reservations.paxActive, ""]);
    rows.push(["KPI", "Ordini totali", analytics.orders.total, ""]);
    rows.push(["KPI", "Ordini tavolo", analytics.orders.tableCount, ""]);
    rows.push(["KPI", "Ordini walk-in", analytics.orders.walkinCount, ""]);
    rows.push(["KPI", "Incasso terminati (EUR)", formatCentsForCsv(analytics.orders.revenueCentsDone), ""]);
    rows.push(["KPI", "In lavorazione (EUR)", formatCentsForCsv(analytics.orders.revenueCentsInProgress), ""]);
    rows.push(["KPI", "Scontrino medio (EUR)", formatCentsForCsv(analytics.orders.avgOrderCentsDone), ""]);
    rows.push([]);
    for (const [status, count] of Object.entries(analytics.orders.byStatus)) {
      rows.push(["Ordini per stato", status, count, ""]);
    }
    rows.push([]);
    for (const p of analytics.topProducts) {
      rows.push(["Top prodotti", p.name, p.quantity, formatCentsForCsv(p.revenueCents)]);
    }
    rows.push([]);
    for (const z of analytics.zones) {
      rows.push(["Zone", z.zoneName, z.ordersCount, formatCentsForCsv(z.revenueCents)]);
    }

    const csv = toCsv(["Sezione", "Voce", "Valore", "Euro"], rows);
    const filename = sanitizeFilename(`analytics_${clubSlug}_${event.name}.csv`);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  }

  return NextResponse.json(jsonSuccess({ event: { id: event.id, name: event.name, status: event.status }, analytics }, requestId));
}
