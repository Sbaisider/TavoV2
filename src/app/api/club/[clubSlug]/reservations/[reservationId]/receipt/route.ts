import { NextResponse } from "next/server";
import { jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { FINANCE_READ_ROLES } from "@/lib/session";
import { guardReservationInScope } from "@/lib/club-scope-guard";
import { getReservationReceipt } from "@/services/reservation-payments.service";
import { buildTextPdf, type PdfTextLine } from "@/lib/reports/pdf-builder";
import { formatCentsForCsv, sanitizeFilename } from "@/lib/reports/csv-builder";

// pdf-builder è puro JS (Uint8Array) ma fissiamo nodejs per coerenza con gli altri export.
export const runtime = "nodejs";

/**
 * GET /api/club/[clubSlug]/reservations/[reservationId]/receipt
 *
 * T2 — Ricevuta PDF dei pagamenti cover di una prenotazione (NON scontrino fiscale).
 * TS-0.1: la ricevuta espone importi e metodo di pagamento della prenotazione.
 * Leggibile dai ruoli finanza più cassa (che incassa il cover al tavolo);
 * pr/staff/cambusa sono esclusi come per i report aggregati.
 */
export const GET = withTenantRoute<{ clubSlug: string; reservationId: string }>(
  { roles: [...FINANCE_READ_ROLES, "cassa"], roleMessage: "Accesso al club negato" },
  async (request, ctx) => {
    const { reservationId } = ctx.params;

    const scopeErr = await guardReservationInScope(
      ctx.membership.scope,
      ctx.tenant.id,
      reservationId,
      ctx.requestId
    );
    if (scopeErr) return scopeErr;

    const receipt = await getReservationReceipt(ctx.tenant.id, reservationId);
    if (!receipt) {
      return NextResponse.json(
        jsonErrorStructured("NOT_FOUND", "Prenotazione non trovata", ctx.requestId),
        { status: 404 }
      );
    }

    const sym = receipt.event.currency === "EUR" ? "€" : receipt.event.currency;
    const money = (cents: number) => `${formatCentsForCsv(cents)} ${sym}`;
    let when = receipt.event.dateStart;
    try {
      when = new Date(receipt.event.dateStart).toLocaleString("it-IT", {
        timeZone: "Europe/Rome",
        dateStyle: "medium",
        timeStyle: "short",
      });
    } catch {
      /* fallback: ISO grezzo */
    }

    const cover = receipt.cover;
    const lines: PdfTextLine[] = [
      { text: "Ricevuta pagamento", size: 18, bold: true, gap: 6 },
      { text: receipt.event.name, size: 12, bold: true },
      { text: when, size: 10, gap: 6 },
      {
        text: `Tavolo: ${receipt.venueTableCode ?? "—"}${receipt.zone ? `   Zona: ${receipt.zone}` : ""}`,
        size: 10,
      },
    ];
    if (cover.guestName) lines.push({ text: `Ospite: ${cover.guestName}`, size: 10 });
    if (receipt.prName) lines.push({ text: `PR: ${receipt.prName}`, size: 10 });
    lines.push({ text: `Pax: ${cover.pax}   Stato: ${cover.status}`, size: 10, gap: 10 });

    lines.push({ text: "Dettaglio pax", size: 11, bold: true, gap: 2 });
    if (cover.lines.length === 0) {
      lines.push({ text: "Nessun pax registrato.", size: 10 });
    }
    for (const l of cover.lines) {
      lines.push({
        text: `Pax ${l.index + 1} — ${money(l.priceCents)} — ${l.method} — ${l.paid ? "Incassato" : "Da incassare"}`,
        size: 10,
      });
    }

    lines.push({ text: `Totale cover: ${money(cover.coverTotalCents)}`, size: 11, bold: true, gap: 2 });
    lines.push({ text: `Incassato: ${money(cover.coverCollectedCents)}`, size: 11 });
    lines.push({ text: `Da incassare: ${money(cover.coverOutstandingCents)}`, size: 11, gap: 14 });

    lines.push({
      text: "Documento generato da Tavò — riepilogo cover, non valido come scontrino fiscale.",
      size: 8,
    });

    const pdf = buildTextPdf(lines);
    // BodyInit (in questa versione dei tipi) non accetta Uint8Array ma sì ArrayBuffer.
    const body = pdf.buffer.slice(pdf.byteOffset, pdf.byteOffset + pdf.byteLength) as ArrayBuffer;
    const filename = sanitizeFilename(
      `ricevuta_${ctx.tenant.slug}_${receipt.venueTableCode ?? reservationId}.pdf`
    );
    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(pdf.byteLength),
      },
    });
  }
);
