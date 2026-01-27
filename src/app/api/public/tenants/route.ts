// src/app/api/public/tenants/route.ts
/*
TEST MANUALE:
1. GET /api/public/tenants -> lista tenants approved
2. GET /api/public/tenants?q=fabriano -> search su name OR city (deve trovare NEGRO CLUB se ha city="Fabriano")
3. GET /api/public/tenants?q=negro -> search su name OR city (deve trovare NEGRO CLUB)
4. GET /api/public/tenants?city=Milano -> filtra per city (exact match case-insensitive)
5. GET /api/public/tenants?q=disco&city=Roma -> combina search e city
6. GET /api/public/tenants?limit=10&offset=20 -> paginazione
*/
import { z } from "zod";
import { respond, fail, HttpError } from "../../utils/errors";
import { Pool } from "pg";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const QuerySchema = z.object({
  q: z.string().optional(),
  city: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
  offset: z.coerce.number().int().min(0).optional().default(0),
});

export async function GET(req: Request) {
  const requestId = crypto.randomUUID();
  try {
    const { searchParams } = new URL(req.url);

    const validation = QuerySchema.safeParse({
      q: searchParams.get("q") || undefined,
      city: searchParams.get("city") || undefined,
      limit: searchParams.get("limit") || undefined,
      offset: searchParams.get("offset") || undefined,
    });

    if (!validation.success) {
      const firstError = validation.error.errors[0];
      const message = firstError
        ? `${firstError.path.join(".")}: ${firstError.message}`
        : "Parametri non validi";
      return fail(new HttpError(400, "VALIDATION_ERROR", message), requestId);
    }

    const { q, city, limit, offset } = validation.data;

    const client = await pool.connect();
    try {
      // Build WHERE conditions
      const conditions: string[] = ["status = 'approved'"];
      const params: any[] = [];
      let paramIndex = 1;

      // Filtro per city (se presente) - exact match case-insensitive
      if (city && city.trim()) {
        conditions.push(`LOWER(city) = LOWER($${paramIndex})`);
        params.push(city.trim());
        paramIndex++;
      }

      // Search su name OR city
      if (q && q.trim()) {
        conditions.push(`(name ILIKE $${paramIndex} OR city ILIKE $${paramIndex})`);
        params.push(`%${q.trim()}%`);
        paramIndex++;
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

      // Count totale
      const countResult = await client.query(
        `SELECT COUNT(*) as total FROM tenants ${whereClause}`,
        params
      );
      const total = parseInt(countResult.rows[0].total, 10);

      // Query items
      const itemsResult = await client.query(
        `SELECT id, name, slug, status, city
         FROM tenants
         ${whereClause}
         ORDER BY name
         LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`,
        [...params, limit, offset]
      );

      const items = itemsResult.rows.map((row) => ({
        id: row.id,
        name: row.name,
        city: row.city || undefined,
        status: row.status,
        coverImageUrl: undefined, // Placeholder per futuro
      }));

      return respond({ items, total }, requestId);
    } finally {
      client.release();
    }
  } catch (e: any) {
    if (e instanceof HttpError) return fail(e, requestId);
    console.error("API error /api/public/tenants:", e);
    return fail(new HttpError(500, "INTERNAL_SERVER_ERROR", "Errore nel recupero dei tenants"), requestId);
  }
}
