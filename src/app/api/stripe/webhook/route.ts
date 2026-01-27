// src/app/api/stripe/webhook/route.ts
/*
TEST MANUALE:
1. Configura webhook in Stripe Dashboard: https://dashboard.stripe.com/webhooks
2. Endpoint: https://tuodominio.com/api/stripe/webhook
3. Eventi da ascoltare: checkout.session.completed, checkout.session.expired
4. Test con Stripe CLI: stripe listen --forward-to localhost:3000/api/stripe/webhook
*/
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import Stripe from "stripe";
import { db } from "@/lib/db";
import { orders, orderItems } from "@/db/schema";
import { eq } from "drizzle-orm";
import { Pool } from "pg";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// Inizializza Stripe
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

export async function POST(req: Request) {
  const body = await req.text();
  const headersList = await headers();
  const signature = headersList.get("stripe-signature");

  if (!signature) {
    console.error("[STRIPE/WEBHOOK] Missing stripe-signature header");
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret) {
    console.error("[STRIPE/WEBHOOK] STRIPE_WEBHOOK_SECRET non configurato");
    return NextResponse.json({ error: "Webhook secret not configured" }, { status: 500 });
  }

  let event: Stripe.Event;
  try {
    const stripe = getStripe();
    event = stripe.webhooks.constructEvent(body, signature, webhookSecret);
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : "Unknown error";
    console.error("[STRIPE/WEBHOOK] Signature verification failed:", errorMessage);
    return NextResponse.json({ error: `Webhook signature verification failed: ${errorMessage}` }, { status: 400 });
  }

  const client = await pool.connect();
  try {
    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      const orderId = session.client_reference_id || session.metadata?.orderId;

      if (!orderId) {
        console.warn("[STRIPE/WEBHOOK] checkout.session.completed senza orderId");
        return NextResponse.json({ received: true });
      }

      // Verifica che ordine esista e non sia già paid (idempotenza)
      const existingOrder = await db
        .select()
        .from(orders)
        .where(eq(orders.id, orderId))
        .limit(1);

      if (existingOrder.length === 0) {
        console.warn(`[STRIPE/WEBHOOK] Ordine ${orderId} non trovato`);
        return NextResponse.json({ received: true });
      }

      const order = existingOrder[0];

      if (order.status === "paid") {
        // Già processato, idempotente
        console.log(`[STRIPE/WEBHOOK] Ordine ${orderId} già pagato, skip`);
        return NextResponse.json({ received: true });
      }

      // Aggiorna ordine a paid
      await db
        .update(orders)
        .set({
          status: "paid",
          stripePaymentIntentId: session.payment_intent as string | undefined,
          paidAt: new Date(),
        })
        .where(eq(orders.id, orderId));

      // TODO: Se necessario, aggiorna ticket_types (sold += quantity, reserved -= quantity)
      // Per ora non lo facciamo perché la tabella potrebbe non esistere

      console.log(`[STRIPE/WEBHOOK] Ordine ${orderId} marcato come paid`);
    } else if (event.type === "checkout.session.expired") {
      const session = event.data.object as Stripe.Checkout.Session;
      const orderId = session.client_reference_id || session.metadata?.orderId;

      if (!orderId) {
        return NextResponse.json({ received: true });
      }

      // Verifica che ordine esista e non sia già paid
      const existingOrder = await db
        .select()
        .from(orders)
        .where(eq(orders.id, orderId))
        .limit(1);

      if (existingOrder.length === 0 || existingOrder[0].status === "paid") {
        return NextResponse.json({ received: true });
      }

      // Aggiorna ordine a expired
      await db
        .update(orders)
        .set({ status: "expired" })
        .where(eq(orders.id, orderId));

      // TODO: Se necessario, aggiorna ticket_types (reserved -= quantity)
      console.log(`[STRIPE/WEBHOOK] Ordine ${orderId} marcato come expired`);
    }

    return NextResponse.json({ received: true });
  } catch (error: unknown) {
    console.error("[STRIPE/WEBHOOK] Error processing webhook:", error);
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  } finally {
    client.release();
  }
}
