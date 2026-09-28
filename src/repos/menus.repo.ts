import "server-only";
import { db, sqliteDb } from "@/db";
import { menus } from "@/db/schema";
import { eq, and, asc, isNull, sql } from "drizzle-orm";
import type { Menu } from "@/db/schema";

export type InsertMenu = Pick<Menu, "id" | "tenantId" | "name" | "createdAt" | "updatedAt"> & {
  description?: string | null;
  isActive?: boolean;
  sortOrder?: number;
};

export type MenuPatch = Partial<Pick<Menu, "name" | "description" | "sortOrder">>;

/** List menù del tenant. Filtra archiviati di default. Ordina sortOrder ASC poi name ASC. */
export async function listByTenantId(
  tenantId: string,
  opts: { includeArchived?: boolean } = {}
): Promise<Menu[]> {
  const conditions = [eq(menus.tenantId, tenantId)];
  if (!opts.includeArchived) conditions.push(isNull(menus.archivedAt));
  return db
    .select()
    .from(menus)
    .where(and(...conditions))
    .orderBy(asc(menus.sortOrder), asc(menus.name));
}

export async function getByIdAndTenant(id: string, tenantId: string): Promise<Menu | null> {
  const row = await db.query.menus.findFirst({
    where: and(eq(menus.id, id), eq(menus.tenantId, tenantId)),
  });
  return row ?? null;
}

/** Menù attivo del tenant (al massimo 1 — partial unique a DB). NULL se nessuno attivo. */
export async function getActiveByTenantId(tenantId: string): Promise<Menu | null> {
  const row = await db.query.menus.findFirst({
    where: and(
      eq(menus.tenantId, tenantId),
      eq(menus.isActive, true),
      isNull(menus.archivedAt)
    ),
  });
  return row ?? null;
}

/** Duplicate name check tra menù NON archiviati. */
export async function findNonArchivedByName(
  tenantId: string,
  name: string,
  excludeId?: string
): Promise<{ id: string } | null> {
  const row = await db.query.menus.findFirst({
    where: and(
      eq(menus.tenantId, tenantId),
      isNull(menus.archivedAt),
      sql`lower(${menus.name}) = lower(${name})`
    ),
    columns: { id: true },
  });
  if (!row) return null;
  if (excludeId && row.id === excludeId) return null;
  return row;
}

export async function insertMenu(data: InsertMenu): Promise<void> {
  await db.insert(menus).values({
    id: data.id,
    tenantId: data.tenantId,
    name: data.name,
    description: data.description ?? null,
    isActive: data.isActive ?? false,
    sortOrder: data.sortOrder ?? 0,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  });
}

export async function updateMenu(
  id: string,
  tenantId: string,
  patch: MenuPatch,
  updatedAt: string
): Promise<void> {
  const set: Record<string, unknown> = { updatedAt };
  if (patch.name !== undefined) set.name = patch.name;
  if (patch.description !== undefined) set.description = patch.description;
  if (patch.sortOrder !== undefined) set.sortOrder = patch.sortOrder;
  await db
    .update(menus)
    .set(set)
    .where(and(eq(menus.id, id), eq(menus.tenantId, tenantId)));
}

export async function setArchived(
  id: string,
  tenantId: string,
  archivedAt: string | null,
  updatedAt: string
): Promise<void> {
  await db
    .update(menus)
    .set({ archivedAt, isActive: false, updatedAt })
    .where(and(eq(menus.id, id), eq(menus.tenantId, tenantId)));
}

/**
 * Attiva atomicamente un menù: disattiva qualsiasi altro attivo per il tenant,
 * poi attiva questo. Transazione sync per evitare race con il partial unique index.
 * Ritorna `true` se il menù esiste ed è stato attivato, `false` se non trovato o
 * archiviato (in entrambi i casi nessuna scrittura).
 */
export function activateMenuSync(menuId: string, tenantId: string, updatedAt: string): boolean {
  return sqliteDb.transaction(() => {
    const target = sqliteDb
      .prepare(
        `SELECT id, archived_at FROM menus WHERE id = ? AND tenant_id = ?`
      )
      .get(menuId, tenantId) as { id: string; archived_at: string | null } | undefined;
    if (!target) return false;
    if (target.archived_at !== null) return false;

    sqliteDb
      .prepare(
        `UPDATE menus SET is_active = 0, updated_at = ?
         WHERE tenant_id = ? AND is_active = 1 AND id != ?`
      )
      .run(updatedAt, tenantId, menuId);
    sqliteDb
      .prepare(
        `UPDATE menus SET is_active = 1, updated_at = ?
         WHERE id = ? AND tenant_id = ?`
      )
      .run(updatedAt, menuId, tenantId);
    return true;
  })();
}

/** Disattiva un menù senza attivarne un altro. Sync. */
export async function deactivateMenu(
  id: string,
  tenantId: string,
  updatedAt: string
): Promise<void> {
  await db
    .update(menus)
    .set({ isActive: false, updatedAt })
    .where(and(eq(menus.id, id), eq(menus.tenantId, tenantId)));
}
