import "server-only";
/**
 * Audit log: insert minimal. La tabella `audit_log` e' gia' nel schema (vedi
 * src/db/schema.ts). Qui esponiamo un solo metodo per scrivere eventi di
 * sicurezza/profilo dell'utente (entityType = "user").
 *
 * Non blocca mai il flusso chiamante: errori vengono solo loggati.
 */
import { randomUUID } from "crypto";
import { db } from "@/db";
import { auditLog } from "@/db/schema";

export type AuditAction =
  | "auth.login"
  | "auth.logout"
  | "auth.password_changed"
  | "auth.email_changed"
  | "auth.email_change_requested"
  | "auth.2fa_enabled"
  | "auth.2fa_disabled"
  | "auth.recovery_codes_regenerated"
  | "auth.oauth_linked"
  | "auth.oauth_unlinked"
  | "auth.profile_updated"
  | "auth.account_exported"
  | "auth.account_deleted";

/**
 * Evento di piattaforma sul tenant (TS-1.1): azioni del platform admin dalla
 * console (cambio stato, piano, moduli, override). Best-effort come gli altri
 * writer; il writer unico audit.record() arriva in TS-5.4.
 */
export async function recordPlatformEvent(input: {
  tenantId: string;
  actorUserId: string;
  action: string;
  entityType: string;
  entityId: string;
  meta?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.insert(auditLog).values({
      id: randomUUID(),
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      metaJson: input.meta ? JSON.stringify(input.meta) : "{}",
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn("[auditLog] recordPlatformEvent failed (best-effort)", { action: input.action, err });
  }
}

export async function recordAuthEvent(
  actorUserId: string,
  action: AuditAction,
  meta?: Record<string, unknown>
): Promise<void> {
  try {
    await db.insert(auditLog).values({
      id: randomUUID(),
      tenantId: null,
      actorUserId,
      action,
      entityType: "user",
      entityId: actorUserId,
      metaJson: meta ? JSON.stringify(meta) : null,
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn("[auditLog] recordAuthEvent failed (best-effort)", { actorUserId, action, err });
  }
}
