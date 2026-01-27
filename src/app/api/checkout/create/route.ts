// src/app/api/checkout/create/route.ts
/*
TEST MANUALE:
1. POST /api/checkout/create con { ticketTypeId, quantity } -> deve creare Stripe session e ordine pending
2. Verifica che ordine sia salvato in DB con status='pending'
3. Verifica che Stripe Checkout URL sia ritornato
*/
import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { orders, orderItems, events } from "@/db/schema";
import { eq } from "drizzle-orm";
import { Pool } from "pg";
import Stripe from "stripe";
import { z } from "zod";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// Inizializza Stripe (lazy)
let stripeInstance: Stripe | null = null;
function getStripe(): Stripe {
  if (!stripeInstance) {
    const secretKey = process.env.STRIPE_SECRET_KEY;
    if (!secretKey) {
      throw new Error("STRIPE_SECRET_KEY non configurato");
    }
    stripeInstance = new Stripe(secretKey, { apiVersion: "2024-12-18.acacia" });
  }
  return stripeInstance;
}

const CreateCheckoutSchema = z.object({
  eventId: z.string().uuid(),
  ticketTypeId: z.string().uuid(),
  quantity: z.number().int().min(1).max(10),
});

export async function POST(req: Request) {
  try {
    // Autenticazione opzionale (per ora permette anche anonimi)
    const session = await readSession();
    const userId = session?.id || null;

    const body = await req.json().catch(() => ({}));
    const validation = CreateCheckoutSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        { ok: false, error: "VALIDATION_ERROR", message: "Parametri non validi" },
        { status: 400 }
      );
    }

    const { eventId, ticketTypeId, quantity } = validation.data;

    const client = await pool.connect();
    try {
      // 1. Verifica evento esiste e è published
      const eventResult = await client.query(
        `SELECT id, name, tenant_id, status, date
         FROM events
         WHERE id = $1 AND status = 'published' AND date >= NOW()
         LIMIT 1`,
        [eventId]
      );

      if (eventResult.rows.length === 0) {
        return NextResponse.json(
          { ok: false, error: "NOT_FOUND", message: "Evento non trovato o non disponibile" },
          { status: 404 }
        );
      }

      const event = eventResult.rows[0];

      // 2. Verifica ticketType esiste, active, non hidden, disponibile
      let ticketType: any = null;
      try {
        const ticketTypeResult = await client.query(
          `SELECT 
             id, name, price_cents, currency, capacity, sold, reserved,
             active, hidden, sales_start, sales_end
           FROM ticket_types
           WHERE id = $1
             AND event_id = $2
             AND active = true
             AND hidden = false
             AND (sales_start IS NULL OR sales_start <= NOW())
             AND (sales_end IS NULL OR sales_end >= NOW())
           LIMIT 1`,
          [ticketTypeId, eventId]
        );

        if (ticketTypeResult.rows.length > 0) {
          ticketType = ticketTypeResult.rows[0];
          
          // Verifica disponibilità
          if (ticketType.capacity != null) {
            const available = ticketType.capacity - (ticketType.sold || 0) - (ticketType.reserved || 0);
            if (available < quantity) {
              return NextResponse.json(
                { ok: false, error: "SOLD_OUT", message: "Biglietti esauriti" },
                { status: 400 }
              );
            }
          }
        } else {
          return NextResponse.json(
            { ok: false, error: "NOT_FOUND", message: "Biglietto non disponibile" },
            { status: 404 }
          );
        }
      } catch (ticketError: unknown) {
        // Se tabella ticket_types non esiste, fallback a validazione base
        if (ticketError instanceof Error && ticketError.message.includes("does not exist")) {
          return NextResponse.json(
            { ok: false, error: "NOT_IMPLEMENTED", message: "Ticket types non ancora implementati" },
            { status: 501 }
          );
        }
        throw ticketError;
      }

      // 3. Calcola totale
      const totalCents = ticketType.price_cents * quantity;
      const currency = ticketType.currency || "EUR";

      // 4. Crea ordine in stato pending
      const [newOrder] = await db
        .insert(orders)
        .values({
          userId: userId || undefined,
          eventId,
          status: "pending",
          totalCents,
          currency,
        })
        .returning();

      // 5. Crea order items
      await db.insert(orderItems).values({
        orderId: newOrder.id,
        ticketTypeId,
        quantity,
        priceCents: ticketType.price_cents,
        currency,
      });

      // 6. Crea Stripe Checkout Session
      const stripe = getStripe();
      const appBaseUrl = process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

      const checkoutSession = await stripe.checkout.sessions.create({
        mode: "payment",
        line_items: [
          {
            quantity,
            price_data: {
              currency: currency.toLowerCase(),
              product_data: {
                name: `${ticketType.name} - ${event.name}`,
                description: ticketType.description || undefined,
              },
              unit_amount: ticketType.price_cents,
            },
          },
        ],
        success_url: `${appBaseUrl}/app/orders?success=1&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${appBaseUrl}/app/e/${eventId}?cancel=1`,
        client_reference_id: newOrder.id,
        metadata: {
          orderId: newOrder.id,
          eventId,
          ticketTypeId,
          quantity: String(quantity),
          tenantId: event.tenant_id,
        },
      });

      // 7. Aggiorna ordine con Stripe session ID
      await db
        .update(orders)
        .set({ stripeCheckoutSessionId: checkoutSession.id })
        .where(eq(orders.id, newOrder.id));

      return NextResponse.json({
        ok: true,
        data: {
          checkoutUrl: checkoutSession.url,
          orderId: newOrder.id,
        },
      });
    } finally {
      client.release();
    }
  } catch (error: unknown) {
    console.error("[CHECKOUT/CREATE] error:", error);
    
    if (error instanceof Error && error.message.includes("STRIPE_SECRET_KEY")) {
      return NextResponse.json(
        { ok: false, error: "CONFIG_ERROR", message: "Stripe non configurato" },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { ok: false, error: "SERVER_ERROR", message: "Errore durante la creazione del checkout" },
      { status: 500 }
    );
  }
}
