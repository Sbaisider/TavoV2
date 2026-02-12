// src/lib/seed-demo.ts
// Funzione condivisa per seed demo (riusata da script CLI e endpoint API)

import { db } from "./db";
import { tenants, events } from "@/db/schema";
import { eq } from "drizzle-orm";
import { Pool } from "pg";

const DEMO_TENANT_SLUG = "demo-club";

export type SeedResult = {
  tenant: {
    id: string;
    name: string;
    slug: string;
    created: boolean;
    updated: boolean;
  };
  events: Array<{
    id: string;
    name: string;
    date: Date;
    created: boolean;
    updated: boolean;
  }>;
  ticketTypes: {
    created: number;
    skipped: number;
  };
  errors: string[];
};

/**
 * Esegue il seed demo: crea tenant demo-club approved + 2 eventi published
 * Idempotente: può essere eseguito più volte senza duplicare dati
 */
export async function runSeedDemo(pool: Pool): Promise<SeedResult> {
  const result: SeedResult = {
    tenant: { id: "", name: "", slug: "", created: false, updated: false },
    events: [],
    ticketTypes: { created: 0, skipped: 0 },
    errors: [],
  };

  try {
    // 1. Crea o trova tenant approved
    const existingTenant = await db
      .select()
      .from(tenants)
      .where(eq(tenants.slug, DEMO_TENANT_SLUG))
      .limit(1);

    let tenantId: string;

    if (existingTenant.length > 0) {
      // Tenant esiste: aggiorna status se necessario
      tenantId = existingTenant[0].id;
      result.tenant = {
        id: tenantId,
        name: existingTenant[0].name,
        slug: existingTenant[0].slug,
        created: false,
        updated: existingTenant[0].status !== "approved",
      };

      if (existingTenant[0].status !== "approved") {
        await db
          .update(tenants)
          .set({ status: "approved" })
          .where(eq(tenants.id, tenantId));
      }
    } else {
      // Crea nuovo tenant
      const [newTenant] = await db
        .insert(tenants)
        .values({
          name: "Demo Club",
          slug: DEMO_TENANT_SLUG,
          status: "approved",
        })
        .returning();

      tenantId = newTenant.id;
      result.tenant = {
        id: tenantId,
        name: newTenant.name,
        slug: newTenant.slug,
        created: true,
        updated: false,
      };
    }

    // Aggiorna city se il campo esiste nel DB
    try {
      await pool.query(`UPDATE tenants SET city = $1 WHERE id = $2`, ["Milano", tenantId]);
    } catch (e) {
      // Se city non esiste nel DB, ignora l'errore
    }

    // 2. Crea eventi futuri (2 eventi)
    const now = new Date();
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(20, 0, 0, 0); // 20:00 domani

    const eventsData = [
      {
        name: "Serata Elettronica",
        date: new Date(tomorrow.getTime() + 7 * 24 * 60 * 60 * 1000), // +7 giorni da domani
        status: "published" as const,
        notes: "Serata con i migliori DJ della scena elettronica. Dress code: smart casual.",
      },
      {
        name: "Weekend Hip-Hop",
        date: new Date(tomorrow.getTime() + 14 * 24 * 60 * 60 * 1000), // +14 giorni da domani
        status: "published" as const,
        notes: "Due giorni di musica hip-hop con artisti internazionali. Biglietti disponibili per entrambe le serate.",
      },
    ];

    for (const eventData of eventsData) {
      // Verifica se evento esiste già (per idempotenza)
      const allTenantEvents = await db
        .select()
        .from(events)
        .where(eq(events.tenantId, tenantId));

      const eventWithSameName = allTenantEvents.find((e) => e.name === eventData.name);

      if (!eventWithSameName) {
        // Crea nuovo evento
        const [newEvent] = await db
          .insert(events)
          .values({
            tenantId,
            name: eventData.name,
            // title è NOT NULL in schema: lo mappiamo da name
            title: eventData.name,
            date: eventData.date,
            status: eventData.status,
            notes: eventData.notes,
          })
          .returning();

        result.events.push({
          id: newEvent.id,
          name: newEvent.name,
          date: newEvent.date,
          created: true,
          updated: false,
        });
      } else {
        // Aggiorna se esiste ma status diverso o date diversa
        const needsUpdate =
          eventWithSameName.status !== "published" ||
          eventWithSameName.date.getTime() !== eventData.date.getTime();

        if (needsUpdate) {
          await db
            .update(events)
            .set({
              status: "published",
              date: eventData.date,
              notes: eventData.notes,
            })
            .where(eq(events.id, eventWithSameName.id));
        }

        result.events.push({
          id: eventWithSameName.id,
          name: eventWithSameName.name,
          date: eventWithSameName.date,
          created: false,
          updated: needsUpdate,
        });
      }
    }

    // 3. Crea ticket types per ogni evento (se la tabella esiste)
    let ticketTypesTableExists = false;
    try {
      await pool.query(`SELECT 1 FROM ticket_types LIMIT 1`);
      ticketTypesTableExists = true;
    } catch (e) {
      // Tabella non esiste, skip
    }

    if (ticketTypesTableExists) {
      for (const event of result.events) {
        // Verifica se esistono già ticket types per questo evento
        const existingTicketTypes = await pool.query(
          `SELECT id FROM ticket_types WHERE event_id = $1 AND active = true AND hidden = false`,
          [event.id]
        );

        if (existingTicketTypes.rows.length === 0) {
          // Crea 2 ticket types per evento
          const ticketTypesData = [
            {
              name: "Early Bird",
              description: "Biglietto in prevendita con sconto",
              price_cents: 2500,
              currency: "EUR",
              capacity: 100,
              active: true,
              hidden: false,
            },
            {
              name: "Regular",
              description: "Biglietto standard",
              price_cents: 3000,
              currency: "EUR",
              capacity: 200,
              active: true,
              hidden: false,
            },
          ];

          for (const ttData of ticketTypesData) {
            await pool.query(
              `INSERT INTO ticket_types (
                id, event_id, name, description, price_cents, currency, 
                capacity, sold, reserved, active, hidden, 
                sales_start, sales_end, created_at
              ) VALUES (
                gen_random_uuid(), $1, $2, $3, $4, $5, $6, 0, 0, $7, $8, 
                NOW(), NULL, NOW()
              )`,
              [
                event.id,
                ttData.name,
                ttData.description,
                ttData.price_cents,
                ttData.currency,
                ttData.capacity,
                ttData.active,
                ttData.hidden,
              ]
            );
            result.ticketTypes.created++;
          }
        } else {
          result.ticketTypes.skipped += 2; // 2 ticket types per evento
        }
      }
    }

    return result;
  } catch (error) {
    result.errors.push(error instanceof Error ? error.message : String(error));
    throw error;
  }
}
