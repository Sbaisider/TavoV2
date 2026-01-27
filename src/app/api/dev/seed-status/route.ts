// src/app/api/dev/seed-status/route.ts
/*
TEST MANUALE:
1. GET /api/dev/seed-status (in development) -> mostra stato seed + info DB
2. GET /api/dev/seed-status (in production) -> 404
*/
import { NextResponse } from "next/server";
import { Pool } from "pg";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

/**
 * Maschera password e username in DATABASE_URL
 */
function maskDatabaseUrl(url: string | undefined): string {
  if (!url) return "not set";
  try {
    const parsed = new URL(url);
    const masked = `${parsed.protocol}//***:***@${parsed.hostname}${parsed.port ? `:${parsed.port}` : ""}${parsed.pathname}`;
    return masked;
  } catch {
    return "invalid";
  }
}

/**
 * Verifica se una tabella esiste nel DB
 */
async function checkTableExists(client: any, tableName: string): Promise<boolean> {
  try {
    await client.query(`SELECT 1 FROM ${tableName} LIMIT 1`);
    return true;
  } catch {
    return false;
  }
}

export async function GET() {
  // Solo in development
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  try {
    const client = await pool.connect();
    try {
      // 0. Info database
      const dbUrl = process.env.DATABASE_URL;
      const maskedUrl = maskDatabaseUrl(dbUrl);
      
      // Estrai host, port, dbname da URL
      let dbInfo: { host?: string; port?: string; dbname?: string; schema?: string } = {};
      try {
        const parsed = new URL(dbUrl || "");
        dbInfo.host = parsed.hostname;
        dbInfo.port = parsed.port || "5432";
        dbInfo.dbname = parsed.pathname?.replace("/", "") || "";
      } catch {
        // URL non valido
      }

      // Verifica schema corrente
      const schemaResult = await client.query(`SELECT current_schema()`);
      const currentSchema = schemaResult.rows[0]?.current_schema || "public";

      // 1. Verifica esistenza tabelle richieste
      const requiredTables = ["tenants", "events", "user_tenants"];
      const optionalTables = ["ticket_types"];
      
      const tablesStatus: Record<string, boolean> = {};
      
      for (const table of [...requiredTables, ...optionalTables]) {
        tablesStatus[table] = await checkTableExists(client, table);
      }

      // Verifica se mancano tabelle richieste
      const missingTables = requiredTables.filter((t) => !tablesStatus[t]);

      // 2. Verifica tenant demo-club (solo se tabella esiste)
      let tenant: any = null;
      if (tablesStatus["tenants"]) {
        try {
          const tenantResult = await client.query(
            `SELECT id, name, slug, status, city 
             FROM tenants 
             WHERE slug = 'demo-club' 
             LIMIT 1`
          );
          tenant = tenantResult.rows[0] || null;
        } catch (e) {
          // Errore query tenant
        }
      }

      // 3. Verifica eventi del tenant (solo se tabelle esistono)
      let events: any[] = [];
      if (tenant && tablesStatus["events"]) {
        try {
          const eventsResult = await client.query(
            `SELECT id, name, date, status 
             FROM events 
             WHERE tenant_id = $1 
             ORDER BY date ASC`,
            [tenant.id]
          );
          events = eventsResult.rows;
        } catch (e) {
          // Errore query eventi
        }
      }

      // 4. Verifica ticket types per ogni evento (se tabella esiste)
      const eventsWithTicketTypes: Array<{
        eventId: string;
        eventName: string;
        ticketTypesCount: number;
      }> = [];

      if (tablesStatus["ticket_types"] && events.length > 0) {
        for (const event of events) {
          try {
            const ticketTypesResult = await client.query(
              `SELECT COUNT(*) as count 
               FROM ticket_types 
               WHERE event_id = $1 
                 AND active = true 
                 AND hidden = false`,
              [event.id]
            );
            eventsWithTicketTypes.push({
              eventId: event.id,
              eventName: event.name,
              ticketTypesCount: parseInt(ticketTypesResult.rows[0].count, 10),
            });
          } catch (e) {
            // Errore query ticket types
          }
        }
      }

      return NextResponse.json({
        ok: true,
        data: {
          database: {
            url: maskedUrl,
            host: dbInfo.host,
            port: dbInfo.port,
            dbname: dbInfo.dbname,
            schema: currentSchema,
          },
          tables: {
            tenants: tablesStatus["tenants"],
            events: tablesStatus["events"],
            user_tenants: tablesStatus["user_tenants"],
            ticket_types: tablesStatus["ticket_types"],
            missingRequired: missingTables,
          },
          tenant: tenant
            ? {
                id: tenant.id,
                name: tenant.name,
                slug: tenant.slug,
                status: tenant.status,
                city: tenant.city || null,
              }
            : null,
          events: events.map((e) => ({
            id: e.id,
            name: e.name,
            date: e.date ? new Date(e.date).toISOString() : null,
            status: e.status,
          })),
          ticketTypes: {
            tableExists: tablesStatus["ticket_types"],
            events: eventsWithTicketTypes,
          },
        },
      });
    } finally {
      client.release();
    }
  } catch (error: unknown) {
    console.error("[DEV/SEED-STATUS] error:", error);
    return NextResponse.json(
      {
        ok: false,
        error: "SERVER_ERROR",
        message: error instanceof Error ? error.message : "Errore sconosciuto",
      },
      { status: 500 }
    );
  }
}
