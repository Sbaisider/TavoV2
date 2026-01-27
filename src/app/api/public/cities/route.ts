// src/app/api/public/cities/route.ts
/*
TEST MANUALE:
1. GET /api/public/cities -> lista di città distinte dai tenants approved
2. Verifica che non ci siano valori null o stringhe vuote
3. Verifica che le città siano ordinate alfabeticamente
*/
import { respond, fail, HttpError } from "../../utils/errors";
import { Pool } from "pg";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

export async function GET() {
  const requestId = crypto.randomUUID();
  try {
    const client = await pool.connect();
    try {
      // Query: città dai tenants approved, non null, non vuote, distinct
      const result = await client.query(`
        SELECT DISTINCT city
        FROM tenants
        WHERE status = 'approved'
          AND city IS NOT NULL
          AND city != ''
        ORDER BY city
      `);

      const items = result.rows
        .map((row) => row.city)
        .filter((city): city is string => typeof city === "string" && city.trim().length > 0)
        .map((city) => city.trim())
        .sort((a, b) => a.localeCompare(b, "it"));

      return respond({ items }, requestId);
    } finally {
      client.release();
    }
  } catch (e: any) {
    console.error("API error /api/public/cities:", e);
    return fail(new HttpError(500, "INTERNAL_SERVER_ERROR", "Errore nel recupero delle città"), requestId);
  }
}
