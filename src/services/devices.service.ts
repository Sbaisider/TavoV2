import "server-only";
/**
 * Dispositivi kiosk (POS) + sblocco operatore via PIN.
 *
 * Flusso: owner crea device → pairing code monouso (15 min). Il tablet lo invia a
 * pairDevice → riceve un device token (cookie tavo_device a lunga durata). Poi gli
 * operatori PIN del tenant sbloccano il turno con unlockOperator → JWT operatore
 * (cookie tavo_session, via='pin', deviceId). Revoca device → kick operatori (guard).
 */
import { randomUUID } from "crypto";
import { compare } from "bcryptjs";
import { hashToken } from "@/lib/tokens";
import { createDeviceToken, createSessionToken } from "@/lib/auth";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { recordLogin } from "@/services/auth.service";
import { recordTenantEvent } from "@/services/members.service";
import * as devicesRepo from "@/repos/devices.repo";
import * as usersRepo from "@/repos/users.repo";
import * as userTenantsRepo from "@/repos/userTenants.repo";
import * as tenantsRepo from "@/repos/tenants.repo";

type Fail = { ok: false; code: string; message: string };

const PAIRING_TTL_MS = 15 * 60 * 1000;

/** Pagina operativa di atterraggio dopo lo sblocco, per ruolo. */
function operatorLandingPath(role: string, slug: string): string {
  const base = `/app/club/${slug}`;
  if (role === "cassa" || role === "pr") return `${base}/liste`;
  if (role === "cambusa") return `${base}/cambusa/ordini-serata`;
  return base;
}

export async function createDevice(input: {
  tenantId: string;
  name: string;
  actorUserId: string;
}): Promise<{ ok: true; deviceId: string; pairingCode: string } | Fail> {
  const name = input.name.trim();
  if (name.length < 1) return { ok: false, code: "VALIDATION_ERROR", message: "Nome dispositivo richiesto" };
  const deviceId = randomUUID();
  const pairingCode = randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase();
  const now = Date.now();
  await devicesRepo.create({
    id: deviceId,
    tenantId: input.tenantId,
    name,
    tokenHash: null,
    pairingCodeHash: hashToken(pairingCode),
    pairingExpiresAt: now + PAIRING_TTL_MS,
    pairedAt: null,
    lastSeenAt: null,
    createdByUserId: input.actorUserId,
    createdAt: now,
    revokedAt: null,
  });
  await recordTenantEvent({
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    action: "device.created",
    entityType: "device",
    entityId: deviceId,
    meta: { name },
  });
  return { ok: true, deviceId, pairingCode };
}

export async function listDevices(tenantId: string) {
  const rows = await devicesRepo.listByTenant(tenantId);
  return rows.map((d) => ({
    id: d.id,
    name: d.name,
    paired: d.pairedAt != null,
    lastSeenAt: d.lastSeenAt,
    createdAt: d.createdAt,
  }));
}

export async function revokeDevice(input: {
  tenantId: string;
  deviceId: string;
  actorUserId: string;
}): Promise<{ ok: true } | Fail> {
  const device = await devicesRepo.findById(input.deviceId);
  if (!device || device.tenantId !== input.tenantId) {
    return { ok: false, code: "NOT_FOUND", message: "Dispositivo non trovato" };
  }
  if (device.revokedAt != null) return { ok: true };
  await devicesRepo.revoke(input.deviceId, Date.now());
  await recordTenantEvent({
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    action: "device.revoked",
    entityType: "device",
    entityId: input.deviceId,
    meta: { name: device.name },
  });
  return { ok: true };
}

/** Abbina un tablet: pairing code → device token (da mettere nel cookie tavo_device). */
export async function pairDevice(
  code: string
): Promise<{ ok: true; token: string; tenantId: string } | Fail> {
  const c = code.trim().toUpperCase();
  if (!c) return { ok: false, code: "VALIDATION_ERROR", message: "Codice richiesto" };
  const device = await devicesRepo.findByPairingCodeHash(hashToken(c));
  if (!device || device.revokedAt != null) {
    return { ok: false, code: "PAIRING_INVALID", message: "Codice di abbinamento non valido" };
  }
  if (device.pairingExpiresAt == null || device.pairingExpiresAt < Date.now()) {
    return { ok: false, code: "PAIRING_EXPIRED", message: "Codice di abbinamento scaduto" };
  }
  if (device.tokenHash != null) {
    return { ok: false, code: "PAIRING_USED", message: "Dispositivo già abbinato" };
  }
  const token = await createDeviceToken({ deviceId: device.id, tenantId: device.tenantId });
  await devicesRepo.markPaired(device.id, hashToken(token), Date.now());
  return { ok: true, token, tenantId: device.tenantId };
}

/** Operatori PIN attivi del tenant del dispositivo (per la lock screen). */
export async function listOperators(tenantId: string) {
  const rows = await userTenantsRepo.listOperatorsByTenant(tenantId);
  return rows.map((o) => ({
    userId: o.userId,
    displayName: o.displayName,
    role: o.role,
    scopeType: o.scopeType,
    scopeLocationIdsJson: o.scopeLocationIdsJson,
  }));
}

export async function unlockOperator(input: {
  deviceId: string;
  tenantId: string;
  staffUserId: string;
  pin: string;
}): Promise<{ ok: true; token: string; role: string; redirectTo: string } | Fail> {
  const device = await devicesRepo.findById(input.deviceId);
  if (!device || device.revokedAt != null || device.tenantId !== input.tenantId) {
    return { ok: false, code: "DEVICE_INVALID", message: "Dispositivo non valido" };
  }
  const rl = checkRateLimit(`pin:${input.deviceId}:${input.staffUserId}`, RATE_LIMITS.pinUnlock);
  if (!rl.allowed) {
    return { ok: false, code: "RATE_LIMITED", message: `Troppi tentativi. Riprova tra ${rl.retryAfterSeconds}s.` };
  }
  const membership = await userTenantsRepo.findActiveMembership(input.tenantId, input.staffUserId);
  const user = await usersRepo.findById(input.staffUserId);
  if (!membership || !user || user.accountType !== "pin" || !user.pinHash) {
    return { ok: false, code: "NOT_FOUND", message: "Operatore non trovato" };
  }
  if (user.lockedUntil && user.lockedUntil > Date.now()) {
    return { ok: false, code: "AUTH_LOCKED", message: "Operatore temporaneamente bloccato. Riprova più tardi." };
  }
  const valid = await compare(input.pin, user.pinHash);
  if (!valid) {
    await usersRepo.incrementFailedLogin(input.staffUserId);
    await recordLogin(input.staffUserId, "pin", { success: false });
    return { ok: false, code: "INVALID_PIN", message: "PIN errato" };
  }
  await usersRepo.resetFailedLoginAndSetLastLogin(input.staffUserId);
  await devicesRepo.touchLastSeen(input.deviceId, Date.now());
  await recordLogin(input.staffUserId, "pin", { success: true });
  const tenant = await tenantsRepo.findById(input.tenantId);
  const slug = tenant?.slug ?? "";
  const token = await createSessionToken({
    uid: user.id,
    email: user.email,
    name: user.displayName,
    tenantId: input.tenantId,
    role: membership.role,
    via: "pin",
    deviceId: input.deviceId,
  });
  await recordTenantEvent({
    tenantId: input.tenantId,
    actorUserId: user.id,
    action: "rbac.operator_unlock",
    entityType: "membership",
    entityId: user.id,
    meta: { deviceId: input.deviceId },
  });
  return { ok: true, token, role: membership.role, redirectTo: operatorLandingPath(membership.role, slug) };
}
