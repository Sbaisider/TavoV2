// src/app/api/public/tenants/[tenantKey]/events/route.ts
/*
TEST MANUALE:
1. GET /api/public/tenants/<uuid>/events -> lista eventi published
2. GET /api/public/tenants/<slug>/events -> lista eventi published
3. Eventi devono avere status='published' e date >= now (eventi futuri)
*/
import type { EventPublicDTO } from "../../types";
import { respond, fail, HttpError } from "../../../../utils/errors";
import { Pool } from "pg";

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
  { params }: { params: Promise<{ tenantKey: string }> }
) {
  const requestId = crypto.randomUUID();
  try {
    const { tenantKey } = await params;

    const client = await pool.connect();
    try {
      let tenantResult;
      
      // Lookup tenant by UUID o slug: query separate per evitare errori di tipo PostgreSQL
      // PostgreSQL non può confrontare direttamente UUID con text senza cast esplicito
      if (isUuid(tenantKey)) {
        // Se è UUID: cast esplicito del parametro a UUID
        tenantResult = await client.query(
          `SELECT id FROM tenants WHERE id = $1::uuid AND status = 'approved' LIMIT 1`,
          [tenantKey]
        );
      } else {
        // Se è slug: query normale (slug è text)
        tenantResult = await client.query(
          `SELECT id FROM tenants WHERE slug = $1 AND status = 'approved' LIMIT 1`,
          [tenantKey]
        );
      }

      if (tenantResult.rows.length === 0) {
        throw new HttpError(404, "NOT_FOUND", "Tenant non trovato");
      }

      const tenantId = tenantResult.rows[0].id;

      // Query eventi: status='published' e date >= now (eventi futuri)
      const now = new Date();

      const eventsResult = await client.query(
        `SELECT id, name, date, notes, status
         FROM events
         WHERE tenant_id = $1
           AND status = 'published'
           AND date >= $2
         ORDER BY date ASC`,
        [tenantId, now]
      );

      const items: EventPublicDTO[] = eventsResult.rows.map((row) => ({
        id: row.id,
        title: row.name,
        startAt: new Date(row.date).toISOString(),
        description: row.notes || undefined,
      }));

      return respond({ items }, requestId);
    } finally {
      client.release();
    }
  } catch (e: any) {
    if (e instanceof HttpError) return fail(e, requestId);
    console.error("API error /api/public/tenants/[tenantKey]/events:", e);
    return fail(
      new HttpError(500, "INTERNAL_SERVER_ERROR", "Errore nel recupero degli eventi"),
      requestId
    );
  }
}
