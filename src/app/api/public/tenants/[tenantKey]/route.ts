// src/app/api/public/tenants/[tenantKey]/route.ts
/*
TEST MANUALE:
1. GET /api/public/tenants/<uuid> -> deve ritornare tenant
2. GET /api/public/tenants/<slug> -> deve ritornare tenant
*/
import { respond, fail, HttpError } from "../../../utils/errors";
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
      let result;
      
      // Lookup by UUID o slug: query separate per evitare errori di tipo PostgreSQL
      // PostgreSQL non può confrontare direttamente UUID con text senza cast esplicito
      if (isUuid(tenantKey)) {
        // Se è UUID: cast esplicito del parametro a UUID
        result = await client.query(
          `SELECT id, name, slug, status, city
           FROM tenants
           WHERE id = $1::uuid AND status = 'approved'
           LIMIT 1`,
          [tenantKey]
        );
      } else {
        // Se è slug: query normale (slug è text)
        result = await client.query(
          `SELECT id, name, slug, status, city
           FROM tenants
           WHERE slug = $1 AND status = 'approved'
           LIMIT 1`,
          [tenantKey]
        );
      }

      if (result.rows.length === 0) {
        throw new HttpError(404, "NOT_FOUND", "Tenant non trovato");
      }

      const tenant = result.rows[0];
      return respond(
        {
          id: tenant.id,
          name: tenant.name,
          slug: tenant.slug,
          city: tenant.city || undefined,
          status: tenant.status,
        },
        requestId
      );
    } finally {
      client.release();
    }
  } catch (e: any) {
    if (e instanceof HttpError) return fail(e, requestId);
    console.error("API error /api/public/tenants/[tenantKey]:", e);
    return fail(
      new HttpError(500, "INTERNAL_SERVER_ERROR", "Errore nel recupero del tenant"),
      requestId
    );
  }
}
