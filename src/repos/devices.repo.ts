import "server-only";
import { db } from "@/db";
import { devices } from "@/db/schema";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { NewDevice } from "@/db/schema";

export async function create(data: NewDevice) {
  await db.insert(devices).values(data);
}

export async function findById(id: string) {
  return db.query.devices.findFirst({ where: eq(devices.id, id) });
}

export async function findByTokenHash(tokenHash: string) {
  return db.query.devices.findFirst({ where: eq(devices.tokenHash, tokenHash) });
}

export async function findByPairingCodeHash(pairingCodeHash: string) {
  return db.query.devices.findFirst({
    where: eq(devices.pairingCodeHash, pairingCodeHash),
  });
}

/** Dispositivi non revocati del tenant (per la tab Dispositivi). */
export async function listByTenant(tenantId: string) {
  return db.query.devices.findMany({
    where: and(eq(devices.tenantId, tenantId), isNull(devices.revokedAt)),
    orderBy: [asc(devices.createdAt)],
  });
}

/** Completa l'abbinamento: salva il token, azzera il pairing code. */
export async function markPaired(id: string, tokenHash: string, atMs: number) {
  await db
    .update(devices)
    .set({
      tokenHash,
      pairedAt: atMs,
      lastSeenAt: atMs,
      pairingCodeHash: null,
      pairingExpiresAt: null,
    })
    .where(eq(devices.id, id));
}

export async function touchLastSeen(id: string, atMs: number) {
  await db.update(devices).set({ lastSeenAt: atMs }).where(eq(devices.id, id));
}

/** Revoca: azzera anche il tokenHash così il cookie device non combacia più. */
export async function revoke(id: string, revokedAt: number) {
  await db.update(devices).set({ revokedAt, tokenHash: null }).where(eq(devices.id, id));
}
