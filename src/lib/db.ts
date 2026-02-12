// src/lib/db.ts
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "@/db/schema"; // <-- il TUO schema

// cache del Pool in dev per non aprire 500 connessioni
const globalForDb = globalThis as unknown as { __tavo_pool?: Pool };

const pool =
  globalForDb.__tavo_pool ??
  new Pool({
    connectionString: process.env.DATABASE_URL?.trim(),
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  });

if (!globalForDb.__tavo_pool) globalForDb.__tavo_pool = pool;

export const db = drizzle(pool, { schema });
export { schema };

