// src/app/api/public/events/[eventId]/buy/route.ts
/*
POST /api/public/events/[eventId]/buy - Acquista biglietti online con QR (simulazione senza Stripe)
*/
import { db } from "@/lib/db";
import { events, tenants, ticketIssues } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { respond, fail } from "@/app/api/utils/errors";
import { normalizeTicketTypes, defaultTicketChannels, type TicketType } from "@/lib/ticketTypes";
import { randomUUID } from "crypto";

// Verifica se una stringa è un UUID valido
function isUuid(value: string): boolean {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return uuidRegex.test(value);
}

const BuyTicketSchema = z.object({
  ticketTypeId: z.string().uuid("ticketTypeId deve essere un UUID valido"),
  qty: z.number().int().min(1).max(10, "Massimo 10 biglietti per acquisto online"),
  email: z.string().email("Email non valida"),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ eventId: string }> }
) {
  try {
    const { eventId } = await params;

    if (!isUuid(eventId)) {
      return fail("BAD_REQUEST", "Invalid eventId", 400);
    }

    // Valida body
    const body = await req.json().catch(() => ({}));
    const validation = BuyTicketSchema.safeParse(body);
    if (!validation.success) {
      return fail("VALIDATION_ERROR", validation.error.errors[0].message, 400);
    }

    const { ticketTypeId, qty, email } = validation.data;

    // Carica evento (pubblico, senza verificare tenant)
    const [event] = await db
      .select({
        id: events.id,
        name: events.name,
        title: events.title,
        tenantId: events.tenantId,
        status: events.status,
        date: events.date,
        startAt: events.startAt,
        options: events.options,
      })
      .from(events)
      .where(and(eq(events.id, eventId), eq(events.status, "published"))) // Solo eventi pubblicati
      .limit(1);

    if (!event) {
      return fail("NOT_FOUND", "Evento non trovato o non pubblicato", 404);
    }

    // Carica tenant per fiscal snapshot
    const [tenant] = await db
      .select({
        id: tenants.id,
        name: tenants.name,
        slug: tenants.slug,
      })
      .from(tenants)
      .where(eq(tenants.id, event.tenantId))
      .limit(1);

    if (!tenant) {
      return fail("NOT_FOUND", "Tenant non trovato", 404);
    }

    // Estrai e normalizza ticket types
    const options = (event.options as any) || {};
    const rawTickets = options.tickets || [];
    const tickets = normalizeTicketTypes(rawTickets);

    // Trova il ticket type richiesto
    const ticketType = tickets.find((t: TicketType) => t.id === ticketTypeId);
    if (!ticketType) {
      return fail("NOT_FOUND", "Ticket type non trovato per questo evento", 404);
    }

    // Verifica che online_qr sia abilitato
    const channels = ticketType.channels || defaultTicketChannels();
    if (!channels.online_qr) {
      return fail(
        "VALIDATION_ERROR",
        "Il ticket type selezionato non supporta acquisto online con QR",
        400
      );
    }

    // Verifica che il ticket type sia attivo
    if (ticketType.status !== "active") {
      return fail("VALIDATION_ERROR", `Ticket type non disponibile (status: ${ticketType.status})`, 400);
    }

    // Verifica finestra vendita (saleStartAt <= now <= saleEndAt)
    const now = new Date();
    if (ticketType.saleStartAt) {
      const saleStart = new Date(ticketType.saleStartAt);
      if (now < saleStart) {
        return fail(
          "VALIDATION_ERROR",
          `Vendita non ancora iniziata. Inizia il ${saleStart.toLocaleDateString("it-IT")}`,
          400
        );
      }
    }

    if (ticketType.saleEndAt) {
      const saleEnd = new Date(ticketType.saleEndAt);
      if (now > saleEnd) {
        return fail(
          "VALIDATION_ERROR",
          `Vendita terminata il ${saleEnd.toLocaleDateString("it-IT")}`,
          400
        );
      }
    }

    // Verifica disponibilità
    const remaining = ticketType.quantityTotal - ticketType.quantitySold;
    if (qty > remaining) {
      return fail(
        "VALIDATION_ERROR",
        `Disponibilità insufficiente: ${remaining} biglietti rimanenti, richiesti ${qty}`,
        400
      );
    }

    // Verifica maxPerUser
    if (ticketType.maxPerUser && qty > ticketType.maxPerUser) {
      return fail(
        "VALIDATION_ERROR",
        `Massimo ${ticketType.maxPerUser} biglietti per utente. Richiesti: ${qty}`,
        400
      );
    }

    // Prepara fiscal snapshot (freeze dei dati al momento dell'acquisto)
    const fiscalSnapshot = {
      tenant: {
        id: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
      },
      event: {
        id: event.id,
        name: event.name || event.title,
        date: event.date?.toISOString() || null,
        startAt: event.startAt?.toISOString() || null,
      },
      ticketType: {
        id: ticketType.id,
        name: ticketType.name,
        priceCents: ticketType.priceCents,
        currency: ticketType.currency,
      },
      purchasedAt: now.toISOString(),
      buyerEmail: email,
      paymentMethod: "online", // Simulazione, senza Stripe
      paymentStatus: "simulated", // Indica che è una simulazione
    };

    // Genera biglietti con QR token univoci
    const ticketsToCreate = [];
    const qrTokens: string[] = [];

    for (let i = 0; i < qty; i++) {
      const qrToken = randomUUID(); // Genera UUID univoco per QR token
      qrTokens.push(qrToken);

      ticketsToCreate.push({
        tenantId: event.tenantId,
        eventId: eventId,
        ticketTypeId: ticketTypeId,
        channel: "online_qr",
        status: "issued", // O "paid" se preferisci, ma "issued" è più corretto per simulazione
        serial: null, // Online QR non usa serial
        progressive: null, // Online QR non usa progressive
        qrToken: qrToken,
        buyerEmail: email,
        buyerPhone: null,
        paymentMethod: "online",
        issuedByUserId: null, // Acquisto anonimo/pubblico
        fiscalSnapshot: fiscalSnapshot,
      });
    }

    // Inserisci tutti i biglietti
    const createdTickets = await db
      .insert(ticketIssues)
      .values(ticketsToCreate)
      .returning({
        id: ticketIssues.id,
        qrToken: ticketIssues.qrToken,
        status: ticketIssues.status,
        issuedAt: ticketIssues.issuedAt,
      });

    // Aggiorna quantitySold nel ticket type (incrementa di qty)
    const updatedTickets = tickets.map((t: TicketType) => {
      if (t.id === ticketTypeId) {
        return {
          ...t,
          quantitySold: (t.quantitySold || 0) + qty,
        };
      }
      return t;
    });

    const updatedOptions = {
      ...options,
      tickets: updatedTickets,
    };

    await db
      .update(events)
      .set({ options: updatedOptions })
      .where(eq(events.id, eventId));

    // Calcola totale
    const totalCents = ticketType.priceCents * qty;
    const totalAmount = (totalCents / 100).toFixed(2);

    return respond({
      tickets: createdTickets.map((t) => ({
        id: t.id,
        qrToken: t.qrToken,
        status: t.status,
        issuedAt: t.issuedAt?.toISOString() || null,
      })),
      count: createdTickets.length,
      qrTokens: qrTokens,
      ticketType: {
        id: ticketType.id,
        name: ticketType.name,
        priceCents: ticketType.priceCents,
        currency: ticketType.currency,
      },
      total: {
        cents: totalCents,
        amount: totalAmount,
        currency: ticketType.currency,
      },
      event: {
        id: event.id,
        name: event.name || event.title,
        date: event.startAt || event.date,
      },
      buyerEmail: email,
      paymentStatus: "simulated", // Indica simulazione senza Stripe
    });
  } catch (e: unknown) {
    if (process.env.NODE_ENV === "development") {
      console.error("[PUBLIC/EVENTS/BUY] error:", e);
    }
    if (e instanceof Error && e.message.includes("duplicate key")) {
      return fail("CONFLICT", "QR token duplicato (improbabile)", 409);
    }
    return fail("SERVER_ERROR", "Errore durante l'acquisto dei biglietti", 500);
  }
}
