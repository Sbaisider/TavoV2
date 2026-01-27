// src/app/api/dev/seed-run/route.ts
/*
TEST MANUALE:
1. POST /api/dev/seed-run (in development) -> esegue seed e ritorna report
2. POST /api/dev/seed-run (in production) -> 404
*/
import { NextResponse } from "next/server";
import { Pool } from "pg";
import { runSeedDemo } from "@/lib/seed-demo";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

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

export async function POST() {
  // Solo in development
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  try {
    const client = await pool.connect();
    try {
      // Verifica tabelle richieste
      const requiredTables = ["tenants", "events"];
      const tablesStatus: Record<string, boolean> = {};

      for (const table of requiredTables) {
        tablesStatus[table] = await checkTableExists(client, table);
      }

      const missingTables = requiredTables.filter((t) => !tablesStatus[t]);

      if (missingTables.length > 0) {
        return NextResponse.json(
          {
            ok: false,
            error: "MISSING_TABLE",
            message: `Tabelle mancanti: ${missingTables.join(", ")}`,
            missingTables,
          },
          { status: 500 }
        );
      }

      // Esegui seed
      const result = await runSeedDemo(pool);

      return NextResponse.json({
        ok: true,
        data: {
          tenant: {
            id: result.tenant.id,
            name: result.tenant.name,
            slug: result.tenant.slug,
            created: result.tenant.created,
            updated: result.tenant.updated,
          },
          events: result.events.map((e) => ({
            id: e.id,
            name: e.name,
            date: e.date.toISOString(),
            created: e.created,
            updated: e.updated,
          })),
          ticketTypes: {
            created: result.ticketTypes.created,
            skipped: result.ticketTypes.skipped,
          },
          errors: result.errors,
        },
      });
    } finally {
      client.release();
    }
  } catch (error: unknown) {
    console.error("[DEV/SEED-RUN] error:", error);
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
