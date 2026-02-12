// src/services/bars.service.ts
/**
 * Bar Manager: bars = stock_locations con type='bar'.
 * Multi-tenant: tutti i dati sono scoped da tenantId.
 * Usa solo colonne id, name, type, created_at per compatibilità con DB senza colonna "active".
 * Dopo aver applicato la migrazione 0007_bar_assortment.sql, la colonna "active" esiste e
 * updateBar può aggiornare anche active.
 */
import { db } from "@/lib/db";
import { stockLocations } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { sql } from "drizzle-orm";

export type Bar = {
  id: string;
  name: string;
  type: string;
  active: boolean;
  createdAt: Date | null;
};

/** Se la colonna active esiste (dopo migrazione 0007). Controllato una volta. */
let _hasActiveColumn: boolean | null = null;

async function hasActiveColumn(): Promise<boolean> {
  if (_hasActiveColumn !== null) return _hasActiveColumn;
  try {
    const r = await db.execute(sql`
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'stock_locations' AND column_name = 'active'
      LIMIT 1
    `);
    const rows = Array.isArray(r) ? r : (r as { rows?: unknown[] })?.rows ?? [];
    _hasActiveColumn = rows.length > 0;
  } catch {
    _hasActiveColumn = false;
  }
  return _hasActiveColumn;
}

export async function listBars(tenantId: string, includeInactive = false): Promise<Bar[]> {
  const withActive = await hasActiveColumn();
  let rows: { id: string; name: string; type: string; created_at: Date | null; active?: boolean }[];

  if (withActive) {
    const result = await db
      .select({
        id: stockLocations.id,
        name: stockLocations.name,
        type: stockLocations.type,
        active: stockLocations.active,
        createdAt: stockLocations.createdAt,
      })
      .from(stockLocations)
      .where(
        and(
          eq(stockLocations.tenantId, tenantId),
          eq(stockLocations.type, "bar")
        )
      )
      .orderBy(stockLocations.name);
    rows = result.map((r) => ({
      id: r.id,
      name: r.name,
      type: r.type,
      created_at: r.createdAt,
      active: r.active ?? true,
    }));
  } else {
    const result = await db.execute(sql`
      SELECT id, name, type, created_at
      FROM stock_locations
      WHERE tenant_id = ${tenantId} AND type = 'bar'
      ORDER BY name
    `);
    const raw = Array.isArray(result) ? result : (result as { rows?: { id: string; name: string; type: string; created_at: Date | null }[] })?.rows ?? [];
    rows = raw.map((r: { id: string; name: string; type: string; created_at: Date | null }) => ({
      id: r.id,
      name: r.name,
      type: r.type,
      created_at: r.created_at,
      active: true,
    }));
  }

  const list = rows.map((r) => ({
    id: r.id,
    name: r.name,
    type: r.type,
    active: r.active ?? true,
    createdAt: r.created_at,
  }));

  if (!includeInactive) {
    return list.filter((b) => b.active);
  }
  return list;
}

export async function getBar(tenantId: string, barId: string): Promise<Bar | null> {
  const list = await listBars(tenantId, true);
  return list.find((b) => b.id === barId) ?? null;
}

export async function createBar(tenantId: string, name: string): Promise<Bar> {
  const withActive = await hasActiveColumn();
  if (withActive) {
    const [row] = await db
      .insert(stockLocations)
      .values({
        tenantId,
        name: name.trim(),
        type: "bar",
        active: true,
      })
      .returning({
        id: stockLocations.id,
        name: stockLocations.name,
        type: stockLocations.type,
        active: stockLocations.active,
        createdAt: stockLocations.createdAt,
      });
    if (!row) throw new Error("Create bar failed");
    return {
      id: row.id,
      name: row.name,
      type: row.type,
      active: row.active ?? true,
      createdAt: row.createdAt,
    };
  }
  const result = await db.execute(sql`
    INSERT INTO stock_locations (tenant_id, name, type)
    VALUES (${tenantId}, ${name.trim()}, 'bar')
    RETURNING id, name, type, created_at
  `);
  const raw = Array.isArray(result) ? result : (result as { rows?: { id: string; name: string; type: string; created_at: Date | null }[] })?.rows ?? [];
  const row = raw[0];
  if (!row) throw new Error("Create bar failed");
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    active: true,
    createdAt: row.created_at,
  };
}

export async function updateBar(
  tenantId: string,
  barId: string,
  data: { name?: string; active?: boolean }
): Promise<Bar | null> {
  const bar = await getBar(tenantId, barId);
  if (!bar) return null;

  const withActive = await hasActiveColumn();
  const updates: { name?: string; active?: boolean } = {};
  if (data.name !== undefined) updates.name = data.name.trim();
  if (data.active !== undefined && withActive) updates.active = data.active;
  if (Object.keys(updates).length === 0) return bar;

  if (withActive) {
    const [row] = await db
      .update(stockLocations)
      .set(updates)
      .where(
        and(
          eq(stockLocations.tenantId, tenantId),
          eq(stockLocations.id, barId),
          eq(stockLocations.type, "bar")
        )
      )
      .returning({
        id: stockLocations.id,
        name: stockLocations.name,
        type: stockLocations.type,
        active: stockLocations.active,
        createdAt: stockLocations.createdAt,
      });
    if (!row) return null;
    return {
      id: row.id,
      name: row.name,
      type: row.type,
      active: row.active ?? true,
      createdAt: row.createdAt,
    };
  }
  if (updates.name === undefined) return bar;
  await db.execute(sql`
    UPDATE stock_locations SET name = ${updates.name}
    WHERE tenant_id = ${tenantId} AND id = ${barId} AND type = 'bar'
  `);
  return { ...bar, name: updates.name };
}
