import "server-only";
import { randomUUID } from "crypto";
import { sqliteDb } from "@/db";

/**
 * Viste salvate Analytics (H.8) — preset di filtri per-utente, per-tenant.
 * Una vista è o una singola serata (serataId) o un intervallo (rangeFrom/rangeTo).
 * Query raw su sqliteDb: nessuna business logic, solo CRUD scoped a (tenant, user).
 */
export type SavedView = {
  id: string;
  name: string;
  serataId: string | null;
  rangeFrom: string | null;
  rangeTo: string | null;
};

export function listSavedViews(tenantId: string, userId: string): SavedView[] {
  return sqliteDb
    .prepare(
      `SELECT id, name, serata_id AS serataId, range_from AS rangeFrom, range_to AS rangeTo
         FROM analytics_saved_views
        WHERE tenant_id = ? AND user_id = ?
        ORDER BY created_at DESC`
    )
    .all(tenantId, userId) as SavedView[];
}

export function createSavedView(input: {
  tenantId: string;
  userId: string;
  name: string;
  serataId?: string | null;
  rangeFrom?: string | null;
  rangeTo?: string | null;
}): SavedView {
  const id = randomUUID();
  const now = new Date().toISOString();
  sqliteDb
    .prepare(
      `INSERT INTO analytics_saved_views
         (id, tenant_id, user_id, name, serata_id, range_from, range_to, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      input.tenantId,
      input.userId,
      input.name,
      input.serataId ?? null,
      input.rangeFrom ?? null,
      input.rangeTo ?? null,
      now
    );
  return {
    id,
    name: input.name,
    serataId: input.serataId ?? null,
    rangeFrom: input.rangeFrom ?? null,
    rangeTo: input.rangeTo ?? null,
  };
}

export function deleteSavedView(tenantId: string, userId: string, id: string): boolean {
  const res = sqliteDb
    .prepare(`DELETE FROM analytics_saved_views WHERE id = ? AND tenant_id = ? AND user_id = ?`)
    .run(id, tenantId, userId);
  return res.changes > 0;
}
