import { and, desc, eq, sql } from "drizzle-orm";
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
  opts: { action?: string; entityType?: string; page?: number; pageSize?: number } = {}
): Promise<AuditLogPage> {
  const page = Math.max(1, Math.floor(opts.page ?? 1));
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(opts.pageSize ?? 50)));

  const conditions = [eq(auditLog.tenantId, tenantId)];
  if (opts.action) conditions.push(eq(auditLog.action, opts.action));
  if (opts.entityType) conditions.push(eq(auditLog.entityType, opts.entityType));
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
    db
      .select({ cnt: sql<number>`COUNT(*)` })
      .from(auditLog)
      .where(where)
      .then((r) => Number(r[0]?.cnt) || 0),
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
