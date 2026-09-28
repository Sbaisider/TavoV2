import "server-only";
import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, users } from "@/db/schema";

/**
 * Lettura audit log per il viewer club (F8 I.4, 2026-06-12). Read-only:
 * la scrittura resta sparsa nei service (insert diretto su auditLog).
 */

export type AuditLogRow = {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  metaJson: string | null;
  actorDisplayName: string | null;
  createdAt: string;
};

export type AuditLogPage = {
  rows: AuditLogRow[];
  total: number;
  page: number;
  pageSize: number;
  /** Valori distinti per popolare i filtri della UI (scoped al tenant). */
  actions: string[];
  entityTypes: string[];
};

const MAX_PAGE_SIZE = 100;

export async function listAuditLogForTenant(
  tenantId: string,
  opts: {
    action?: string;
    entityType?: string;
    from?: string;
    to?: string;
    actor?: string;
    page?: number;
    pageSize?: number;
  } = {}
): Promise<AuditLogPage> {
  const page = Math.max(1, Math.floor(opts.page ?? 1));
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(opts.pageSize ?? 50)));

  const conditions = [eq(auditLog.tenantId, tenantId)];
  if (opts.action) conditions.push(eq(auditLog.action, opts.action));
  if (opts.entityType) conditions.push(eq(auditLog.entityType, opts.entityType));
  // Range data: createdAt è testo ISO, l'ordine lessicografico coincide col
  // cronologico. Input date-only (YYYY-MM-DD) viene normalizzato agli estremi
  // del giorno UTC.
  if (opts.from) {
    const from = opts.from.length <= 10 ? opts.from + "T00:00:00.000Z" : opts.from;
    conditions.push(gte(auditLog.createdAt, from));
  }
  if (opts.to) {
    const to = opts.to.length <= 10 ? opts.to + "T23:59:59.999Z" : opts.to;
    conditions.push(lte(auditLog.createdAt, to));
  }
  // Ricerca operatore per displayName (case-insensitive, substring).
  if (opts.actor) {
    conditions.push(sql`lower(${users.displayName}) LIKE lower(${"%" + opts.actor + "%"})`);
  }
  const where = and(...conditions);

  const [rows, totalRow, actionRows, entityTypeRows] = await Promise.all([
    db
      .select({
        id: auditLog.id,
        action: auditLog.action,
        entityType: auditLog.entityType,
        entityId: auditLog.entityId,
        metaJson: auditLog.metaJson,
        actorDisplayName: users.displayName,
        createdAt: auditLog.createdAt,
      })
      .from(auditLog)
      .leftJoin(users, eq(auditLog.actorUserId, users.id))
      .where(where)
      .orderBy(desc(auditLog.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    (opts.actor
      ? db
          .select({ cnt: sql<number>`COUNT(*)` })
          .from(auditLog)
          .leftJoin(users, eq(auditLog.actorUserId, users.id))
          .where(where)
      : db.select({ cnt: sql<number>`COUNT(*)` }).from(auditLog).where(where)
    ).then((r) => Number(r[0]?.cnt) || 0),
    db
      .selectDistinct({ action: auditLog.action })
      .from(auditLog)
      .where(eq(auditLog.tenantId, tenantId))
      .orderBy(auditLog.action),
    db
      .selectDistinct({ entityType: auditLog.entityType })
      .from(auditLog)
      .where(eq(auditLog.tenantId, tenantId))
      .orderBy(auditLog.entityType),
  ]);

  return {
    rows,
    total: totalRow,
    page,
    pageSize,
    actions: actionRows.map((r) => r.action),
    entityTypes: entityTypeRows.map((r) => r.entityType),
  };
}
