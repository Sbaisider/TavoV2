// src/app/api/me/orders/route.ts
/*
TEST MANUALE:
1. GET /api/me/orders (non loggato) -> 401 UNAUTHORIZED
2. GET /api/me/orders (loggato) -> 200 con lista ordini pagati
3. Se tabelle orders/order_items non esistono -> 200 con [] + warning (solo dev)
4. Browser: apri /app/orders dopo login, mostra ordini
*/
import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { orders, orderItems, events } from "@/db/schema";
import { eq, desc } from "drizzle-orm";
import { Pool } from "pg";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

/**
 * Verifica se un errore indica che una tabella non esiste
 */
function isTableMissingError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const msg = error.message.toLowerCase();
  return (
    msg.includes("does not exist") ||
    msg.includes("relation") && msg.includes("does not exist") ||
    msg.includes("table") && msg.includes("does not exist")
  );
}

export async function GET() {
  const s = await readSession();
  if (!s) {
    return NextResponse.json(
      { ok: false, error: "UNAUTHORIZED" },
      { status: 401 }
    );
  }

  try {
    // Query ordini pagati dell'utente
    const userOrders = await db
      .select({
        id: orders.id,
        status: orders.status,
        totalCents: orders.totalCents,
        currency: orders.currency,
        createdAt: orders.createdAt,
        paidAt: orders.paidAt,
        eventId: orders.eventId,
      })
      .from(orders)
      .where(eq(orders.userId, s.id))
      .orderBy(desc(orders.createdAt))
      .limit(20);

    // Per ogni ordine, carica eventi e items
    const client = await pool.connect();
    try {
      const itemsWithDetails = await Promise.all(
        userOrders.map(async (order) => {
          // Carica evento
          const eventResult = await client.query(
            `SELECT id, name, date FROM events WHERE id = $1 LIMIT 1`,
            [order.eventId]
          );
          const event = eventResult.rows[0] || null;

          // Carica order items
          const orderItemsData = await db
            .select({
              id: orderItems.id,
              ticketTypeId: orderItems.ticketTypeId,
              quantity: orderItems.quantity,
              priceCents: orderItems.priceCents,
              currency: orderItems.currency,
            })
            .from(orderItems)
            .where(eq(orderItems.orderId, order.id));

          return {
            id: order.id,
            status: order.status,
            totalCents: order.totalCents,
            currency: order.currency,
            createdAt: order.createdAt?.toISOString() || null,
            paidAt: order.paidAt?.toISOString() || null,
            event: event
              ? {
                  id: event.id,
                  title: event.name,
                  startAt: event.date ? new Date(event.date).toISOString() : null,
                }
              : null,
            items: orderItemsData.map((item) => ({
              id: item.id,
              ticketTypeId: item.ticketTypeId,
              quantity: item.quantity,
              priceCents: item.priceCents,
              currency: item.currency,
            })),
          };
        })
      );

      return NextResponse.json({ ok: true, items: itemsWithDetails });
    } finally {
      client.release();
    }
  } catch (e: unknown) {
    // Se la tabella orders/order_items non esiste, ritorna array vuoto con warning (solo in dev)
    if (isTableMissingError(e)) {
      const isDev = process.env.NODE_ENV === "development";
      
      if (isDev) {
        console.warn(
          "\n⚠️  [ME/ORDERS] Tabella orders o order_items non trovata nel database.\n" +
          "   Per risolvere, esegui: pnpm db:migrate\n" +
          "   Questo creerà le tabelle necessarie per gestire gli ordini.\n"
        );
      }

      return NextResponse.json({
        ok: true,
        items: [],
        ...(isDev ? { meta: { warning: "ORDERS_TABLE_MISSING" } } : {}),
      });
    }

    // Altri errori: ritorna 500 normale
    console.error("[ME/ORDERS] error", e);
    return NextResponse.json(
      { ok: false, error: "SERVER_ERROR" },
      { status: 500 }
    );
  }
}
