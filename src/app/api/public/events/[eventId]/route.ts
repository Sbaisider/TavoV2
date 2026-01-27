// src/app/api/public/events/[eventId]/route.ts
/*
TEST MANUALE:
1. GET /api/public/events/<eventId> -> dettaglio evento + tenant basic + ticketTypes
2. Evento deve essere published e futuro (date >= now)
3. TicketTypes: active=true, hidden=false, salesStart <= now <= salesEnd (se esiste)
4. GET /api/public/events/<invalid> -> 400 BAD_REQUEST (non 500)
*/
import { respond, fail, HttpError } from "../../../utils/errors";
import { Pool } from "pg";
import type { EventPublicDTO, TicketTypePublicDTO, TenantPublicDTO } from "../types";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

/**
 * Verifica se una stringa è un UUID canonico (formato: xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx)
 * Supporta UUID v1, v4 e altri formati standard.
 */
function isUuid(value: string): boolean {
  // Regex per UUID canonico con trattini (case-insensitive)
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return uuidRegex.test(value);
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ eventId: string }> }
) {
  const requestId = crypto.randomUUID();
  try {
    const { eventId } = await params;

    // Validazione UUID: se non è UUID valido, ritorna 400 prima di fare query
    if (!isUuid(eventId)) {
      return fail(
        new HttpError(400, "BAD_REQUEST", "Invalid eventId"),
        requestId
      );
    }

    const client = await pool.connect();
    try {
      const now = new Date();

      // Query evento con tenant (solo eventi futuri e published)
      const eventResult = await client.query(
        `SELECT 
           e.id, e.name, e.date, e.notes, e.status, e.tenant_id,
           t.id as tenant_id, t.name as tenant_name, t.slug as tenant_slug, t.city as tenant_city
         FROM events e
         INNER JOIN tenants t ON e.tenant_id = t.id
         WHERE e.id = $1 
           AND e.status = 'published' 
           AND e.date >= $2
           AND t.status = 'approved'
         LIMIT 1`,
        [eventId, now]
      );

      if (eventResult.rows.length === 0) {
        throw new HttpError(404, "NOT_FOUND", "Evento non trovato");
      }

      const row = eventResult.rows[0];

      // Query ticketTypes: active=true, hidden=false, salesStart <= now <= salesEnd (se esiste)
      // Verifica se la tabella ticket_types esiste nel DB
      let ticketTypes: TicketTypePublicDTO[] = [];
      
      try {
        // Prova a query ticket_types (se la tabella esiste)
        const ticketTypesResult = await client.query(
          `SELECT 
             id, name, description, price_cents, currency, capacity, 
             sold, reserved, sales_start, sales_end
           FROM ticket_types
           WHERE event_id = $1
             AND active = true
             AND hidden = false
             AND (sales_start IS NULL OR sales_start <= $2)
             AND (sales_end IS NULL OR sales_end >= $2)
           ORDER BY price_cents ASC`,
          [eventId, now]
        );

        type TicketTypeRow = {
          id: string;
          name: string;
          description: string | null;
          price_cents: string | number;
          currency: string | null;
          capacity: number | null;
          sold: number | null;
          reserved: number | null;
          sales_start: Date | string | null;
          sales_end: Date | string | null;
        };

        ticketTypes = ticketTypesResult.rows.map((tt: TicketTypeRow) => {
          const capacityNum = tt.capacity != null ? parseInt(String(tt.capacity), 10) : null;
          const soldNum = tt.sold != null ? parseInt(String(tt.sold), 10) : 0;
          const reservedNum = tt.reserved != null ? parseInt(String(tt.reserved), 10) : 0;
          
          const available = capacityNum != null 
            ? Math.max(0, capacityNum - soldNum - reservedNum)
            : undefined;

          return {
            id: tt.id,
            name: tt.name,
            description: tt.description || undefined,
            priceCents: parseInt(String(tt.price_cents), 10),
            currency: tt.currency || "EUR",
            capacity: capacityNum ?? undefined,
            available: available,
            salesStart: tt.sales_start ? new Date(tt.sales_start).toISOString() : undefined,
            salesEnd: tt.sales_end ? new Date(tt.sales_end).toISOString() : undefined,
          } satisfies TicketTypePublicDTO;
        });
      } catch (ticketError: unknown) {
        // Se la tabella non esiste o errore, ritorna array vuoto
        // (non è un errore critico, la tabella potrebbe non essere ancora implementata)
        if (ticketError instanceof Error && ticketError.message.includes("does not exist")) {
          // Tabella non esiste, va bene
          ticketTypes = [];
        } else {
          // Altro errore, logga ma non fallisce
          console.warn("[EVENTS] Errore query ticket_types:", ticketError);
          ticketTypes = [];
        }
      }

      const event: EventPublicDTO = {
        id: row.id,
        title: row.name,
        startAt: new Date(row.date).toISOString(),
        description: row.notes || undefined,
      };

      const tenant: TenantPublicDTO = {
        id: row.tenant_id,
        name: row.tenant_name,
        slug: row.tenant_slug,
        city: row.tenant_city || undefined,
        status: "approved",
      };

      return respond(
        {
          event,
          tenant,
          ticketTypes,
        },
        requestId
      );
    } finally {
      client.release();
    }
  } catch (e: unknown) {
    if (e instanceof HttpError) return fail(e, requestId);
    console.error("API error /api/public/events/[eventId]:", e);
    return fail(
      new HttpError(500, "INTERNAL_SERVER_ERROR", "Errore nel recupero dell'evento"),
      requestId
    );
  }
}
