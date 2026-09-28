import "server-only";
import { randomUUID } from "crypto";
import { db } from "@/db";
import * as menusRepo from "@/repos/menus.repo";
import { auditLog } from "@/db/schema";
import type { Menu } from "@/db/schema";

export const MENU_ERROR_CODES = {
  BAD_REQUEST: "BAD_REQUEST",
  NOT_FOUND: "MENU_NOT_FOUND",
  DUPLICATE_NAME: "DUPLICATE_MENU_NAME",
  ARCHIVED: "MENU_ARCHIVED",
  ALREADY_ARCHIVED: "MENU_ALREADY_ARCHIVED",
  IS_ACTIVE: "MENU_IS_ACTIVE",
} as const;

export type MenuErrorCode = (typeof MENU_ERROR_CODES)[keyof typeof MENU_ERROR_CODES];

export function getHttpStatusForMenuErrorCode(code: MenuErrorCode): number {
  switch (code) {
    case MENU_ERROR_CODES.BAD_REQUEST:
      return 400;
    case MENU_ERROR_CODES.NOT_FOUND:
      return 404;
    case MENU_ERROR_CODES.DUPLICATE_NAME:
    case MENU_ERROR_CODES.ARCHIVED:
    case MENU_ERROR_CODES.ALREADY_ARCHIVED:
    case MENU_ERROR_CODES.IS_ACTIVE:
      return 409;
    default:
      return 500;
  }
}

const NAME_MIN = 1;
const NAME_MAX = 80;
const DESCRIPTION_MAX = 500;

function validateName(name: unknown): { ok: true; value: string } | { ok: false; message: string } {
  if (typeof name !== "string") return { ok: false, message: "Il nome è obbligatorio" };
  const trimmed = name.trim();
  if (trimmed.length < NAME_MIN) return { ok: false, message: "Il nome è obbligatorio" };
  if (trimmed.length > NAME_MAX) return { ok: false, message: `Il nome non può superare ${NAME_MAX} caratteri` };
  return { ok: true, value: trimmed };
}

function validateDescription(value: unknown): { ok: true; value: string | null } | { ok: false; message: string } {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== "string") return { ok: false, message: "Descrizione: tipo non valido" };
  const trimmed = value.trim();
  if (trimmed.length === 0) return { ok: true, value: null };
  if (trimmed.length > DESCRIPTION_MAX) return { ok: false, message: `Descrizione: max ${DESCRIPTION_MAX} caratteri` };
  return { ok: true, value: trimmed };
}

/** Audit best-effort (async, fuori transazione): non blocca mai il chiamante. */
async function recordMenuAudit(
  tenantId: string,
  actorUserId: string,
  action: string,
  entityId: string,
  meta: Record<string, unknown>
): Promise<void> {
  try {
    await db.insert(auditLog).values({
      id: randomUUID(),
      tenantId,
      actorUserId,
      action,
      entityType: "menu",
      entityId,
      metaJson: JSON.stringify(meta),
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn(`[auditLog] ${action} failed (best-effort)`, err);
  }
}

export async function listMenus(
  tenantId: string,
  opts: { includeArchived?: boolean } = {}
): Promise<Menu[]> {
  return menusRepo.listByTenantId(tenantId, opts);
}

export async function getActiveMenu(tenantId: string): Promise<Menu | null> {
  return menusRepo.getActiveByTenantId(tenantId);
}

export async function createMenu(
  tenantId: string,
  payload: { name: string; description?: string | null },
  actorUserId: string
): Promise<{ ok: true; data: Menu } | { ok: false; code: MenuErrorCode; message: string }> {
  const nameV = validateName(payload.name);
  if (!nameV.ok) return { ok: false, code: MENU_ERROR_CODES.BAD_REQUEST, message: nameV.message };
  const descV = validateDescription(payload.description);
  if (!descV.ok) return { ok: false, code: MENU_ERROR_CODES.BAD_REQUEST, message: descV.message };

  const dup = await menusRepo.findNonArchivedByName(tenantId, nameV.value);
  if (dup) {
    return {
      ok: false,
      code: MENU_ERROR_CODES.DUPLICATE_NAME,
      message: "Un menù con questo nome esiste già",
    };
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await menusRepo.insertMenu({
    id,
    tenantId,
    name: nameV.value,
    description: descV.value,
    createdAt: now,
    updatedAt: now,
  });
  const created = await menusRepo.getByIdAndTenant(id, tenantId);
  if (!created) return { ok: false, code: MENU_ERROR_CODES.NOT_FOUND, message: "Menù non recuperabile dopo creazione" };
  await recordMenuAudit(tenantId, actorUserId, "menu.created", created.id, {
    name: created.name,
    description: created.description,
  });
  return { ok: true, data: created };
}

export async function updateMenu(
  tenantId: string,
  id: string,
  payload: { name?: string; description?: string | null }
): Promise<{ ok: true; data: Menu } | { ok: false; code: MenuErrorCode; message: string }> {
  const existing = await menusRepo.getByIdAndTenant(id, tenantId);
  if (!existing) return { ok: false, code: MENU_ERROR_CODES.NOT_FOUND, message: "Menù non trovato" };
  if (existing.archivedAt) {
    return { ok: false, code: MENU_ERROR_CODES.ARCHIVED, message: "Il menù è archiviato — ripristinalo prima di modificarlo" };
  }

  const patch: { name?: string; description?: string | null } = {};
  if (payload.name !== undefined) {
    const nameV = validateName(payload.name);
    if (!nameV.ok) return { ok: false, code: MENU_ERROR_CODES.BAD_REQUEST, message: nameV.message };
    if (nameV.value !== existing.name) {
      const dup = await menusRepo.findNonArchivedByName(tenantId, nameV.value, id);
      if (dup) return { ok: false, code: MENU_ERROR_CODES.DUPLICATE_NAME, message: "Un menù con questo nome esiste già" };
    }
    patch.name = nameV.value;
  }
  if (payload.description !== undefined) {
    const descV = validateDescription(payload.description);
    if (!descV.ok) return { ok: false, code: MENU_ERROR_CODES.BAD_REQUEST, message: descV.message };
    patch.description = descV.value;
  }

  const now = new Date().toISOString();
  await menusRepo.updateMenu(id, tenantId, patch, now);
  const updated = await menusRepo.getByIdAndTenant(id, tenantId);
  if (!updated) return { ok: false, code: MENU_ERROR_CODES.NOT_FOUND, message: "Menù non recuperabile dopo update" };
  return { ok: true, data: updated };
}

/**
 * Attiva un menù: disattiva atomicamente qualsiasi altro attivo per il tenant
 * e attiva questo. Idempotente (se già attivo, no-op).
 */
export async function activateMenu(
  tenantId: string,
  id: string,
  actorUserId: string
): Promise<{ ok: true; data: Menu } | { ok: false; code: MenuErrorCode; message: string }> {
  const existing = await menusRepo.getByIdAndTenant(id, tenantId);
  if (!existing) return { ok: false, code: MENU_ERROR_CODES.NOT_FOUND, message: "Menù non trovato" };
  if (existing.archivedAt) {
    return { ok: false, code: MENU_ERROR_CODES.ARCHIVED, message: "Il menù è archiviato — ripristinalo prima di attivarlo" };
  }
  if (existing.isActive) return { ok: true, data: existing };

  const now = new Date().toISOString();
  const ok = menusRepo.activateMenuSync(id, tenantId, now);
  if (!ok) {
    return { ok: false, code: MENU_ERROR_CODES.NOT_FOUND, message: "Menù non attivabile (forse archiviato nel frattempo)" };
  }
  const updated = await menusRepo.getByIdAndTenant(id, tenantId);
  if (!updated) return { ok: false, code: MENU_ERROR_CODES.NOT_FOUND, message: "Menù non recuperabile dopo attivazione" };
  await recordMenuAudit(tenantId, actorUserId, "menu.activated", id, { name: existing.name });
  return { ok: true, data: updated };
}

/**
 * Disattiva il menù (rimane non archiviato). Il composer ordini smette di poter
 * creare nuovi ordini finché un menù non viene riattivato. Idempotente.
 */
export async function deactivateMenu(
  tenantId: string,
  id: string,
  actorUserId: string
): Promise<{ ok: true; data: Menu } | { ok: false; code: MenuErrorCode; message: string }> {
  const existing = await menusRepo.getByIdAndTenant(id, tenantId);
  if (!existing) return { ok: false, code: MENU_ERROR_CODES.NOT_FOUND, message: "Menù non trovato" };
  if (!existing.isActive) return { ok: true, data: existing };
  const now = new Date().toISOString();
  await menusRepo.deactivateMenu(id, tenantId, now);
  const updated = await menusRepo.getByIdAndTenant(id, tenantId);
  if (!updated) return { ok: false, code: MENU_ERROR_CODES.NOT_FOUND, message: "Menù non recuperabile" };
  await recordMenuAudit(tenantId, actorUserId, "menu.deactivated", id, { name: existing.name });
  return { ok: true, data: updated };
}

/**
 * Archive (soft delete). Un menù attivo non può essere archiviato direttamente:
 * devi prima disattivare o attivare un altro menù. Idempotente: se già archiviato,
 * ritorna OK.
 */
export async function archiveMenu(
  tenantId: string,
  id: string,
  actorUserId: string
): Promise<{ ok: true; data: Menu } | { ok: false; code: MenuErrorCode; message: string }> {
  const existing = await menusRepo.getByIdAndTenant(id, tenantId);
  if (!existing) return { ok: false, code: MENU_ERROR_CODES.NOT_FOUND, message: "Menù non trovato" };
  if (existing.archivedAt) return { ok: true, data: existing };
  if (existing.isActive) {
    return {
      ok: false,
      code: MENU_ERROR_CODES.IS_ACTIVE,
      message: "Disattiva il menù prima di archiviarlo (o attivane un altro)",
    };
  }
  const now = new Date().toISOString();
  await menusRepo.setArchived(id, tenantId, now, now);
  const updated = await menusRepo.getByIdAndTenant(id, tenantId);
  if (!updated) return { ok: false, code: MENU_ERROR_CODES.NOT_FOUND, message: "Menù non recuperabile dopo archive" };
  await recordMenuAudit(tenantId, actorUserId, "menu.archived", id, { name: existing.name });
  return { ok: true, data: updated };
}

export async function restoreMenu(
  tenantId: string,
  id: string
): Promise<{ ok: true; data: Menu } | { ok: false; code: MenuErrorCode; message: string }> {
  const existing = await menusRepo.getByIdAndTenant(id, tenantId);
  if (!existing) return { ok: false, code: MENU_ERROR_CODES.NOT_FOUND, message: "Menù non trovato" };
  if (!existing.archivedAt) return { ok: true, data: existing };
  // Duplicate name check: se nel frattempo un altro menù ha "rubato" il nome.
  const dup = await menusRepo.findNonArchivedByName(tenantId, existing.name, id);
  if (dup) {
    return {
      ok: false,
      code: MENU_ERROR_CODES.DUPLICATE_NAME,
      message: "Esiste già un menù attivo con lo stesso nome — rinomina prima di ripristinare",
    };
  }
  const now = new Date().toISOString();
  await menusRepo.setArchived(id, tenantId, null, now);
  const updated = await menusRepo.getByIdAndTenant(id, tenantId);
  if (!updated) return { ok: false, code: MENU_ERROR_CODES.NOT_FOUND, message: "Menù non recuperabile" };
  return { ok: true, data: updated };
}
