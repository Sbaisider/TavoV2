import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireTenantRole } from "@/lib/rbac";
import { FINANCE_READ_ROLES } from "@/lib/session";
import { guardEventInScope } from "@/lib/club-scope-guard";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as eventsRepo from "@/repos/events.repo";
import { getEventAnalytics } from "@/services/event-analytics.service";
import { toCsv, formatCentsForCsv, sanitizeFilename, type CsvValue } from "@/lib/reports/csv-builder";
import { buildTextPdf, type PdfTextLine } from "@/lib/reports/pdf-builder";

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
    rows.push(["KPI", "Incasso (EUR)", formatCentsForCsv(analytics.orders.revenueCentsDone), ""]);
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

  if (request.nextUrl.searchParams.get("format") === "pdf") {
    const euro = (cents: number) =>
      new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(cents / 100);
    const dateLabel = new Date(event.dateStart).toLocaleDateString("it-IT", {
      day: "2-digit",
      month: "long",
      year: "numeric",
      timeZone: "Europe/Rome",
    });

    const lines: PdfTextLine[] = [];
    lines.push({ text: "Tavo - Report serata", size: 18, bold: true, gap: 4 });
    lines.push({ text: event.name, size: 13, bold: true });
    lines.push({ text: dateLabel, size: 10, gap: 12 });

    lines.push({ text: "Incassi & ordini", size: 13, bold: true, gap: 3 });
    lines.push({ text: `Incasso (tavoli pagati + ordini): ${euro(analytics.orders.revenueCentsDone)}` });
    lines.push({ text: `In lavorazione: ${euro(analytics.orders.revenueCentsInProgress)}` });
    lines.push({ text: `Scontrino medio: ${euro(analytics.orders.avgOrderCentsDone)}` });
    lines.push({
      text: `Ordini totali: ${analytics.orders.total} (${analytics.orders.tableCount} tavolo, ${analytics.orders.walkinCount} walk-in)`,
      gap: 12,
    });

    lines.push({ text: "Prenotazioni", size: 13, bold: true, gap: 3 });
    lines.push({
      text: `Attive: ${analytics.reservations.active} - Cancellate: ${analytics.reservations.cancelled} - No-show: ${analytics.reservations.noShow}`,
    });
    lines.push({ text: `Pax attivi: ${analytics.reservations.paxActive}`, gap: 12 });

    lines.push({ text: "Top prodotti", size: 13, bold: true, gap: 3 });
    if (analytics.topProducts.length === 0) {
      lines.push({ text: "Nessun prodotto consumato." });
    } else {
      for (const p of analytics.topProducts.slice(0, 15)) {
        lines.push({ text: `${p.name} - ${p.quantity} pz - ${euro(p.revenueCents)}` });
      }
    }
    lines.push({ text: "", gap: 8 });

    lines.push({ text: "Zone", size: 13, bold: true, gap: 3 });
    if (analytics.zones.length === 0) {
      lines.push({ text: "Nessun ordine terminato." });
    } else {
      for (const z of analytics.zones) {
        lines.push({ text: `${z.zoneName} - ${z.ordersCount} ordini - ${euro(z.revenueCents)}` });
      }
    }
    lines.push({ text: "", gap: 10 });
    lines.push({
      text: `Generato il ${new Date().toLocaleString("it-IT", { timeZone: "Europe/Rome" })}`,
      size: 9,
    });

    const pdf = buildTextPdf(lines);
    const filename = sanitizeFilename(`analytics_${clubSlug}_${event.name}.pdf`);
    return new NextResponse(Buffer.from(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  }

  return NextResponse.json(jsonSuccess({ event: { id: event.id, name: event.name, status: event.status }, analytics }, requestId));
}
