import "server-only";
import { db } from "@/db";
import { invites } from "@/db/schema";
import { and, eq, gt, isNull, desc } from "drizzle-orm";
import type { NewInvite } from "@/db/schema";

export async function createInvite(data: NewInvite) {
  await db.insert(invites).values(data);
}

export async function findByTokenHash(tokenHash: string) {
  return db.query.invites.findFirst({
    where: eq(invites.tokenHash, tokenHash),
  });
}

export async function findById(id: string) {
  return db.query.invites.findFirst({
    where: eq(invites.id, id),
  });
}

/**
 * Inviti non revocati e non scaduti per il tenant (ordinati dal più recente).
 * Il chiamante filtra ancora per usesCount < maxUses (single-use già consumati
 * non sono "pending").
 */
export async function listOpenByTenant(tenantId: string, nowMs: number) {
  return db.query.invites.findMany({
    where: and(
      eq(invites.tenantId, tenantId),
      isNull(invites.revokedAt),
      gt(invites.expiresAt, nowMs)
    ),
    orderBy: [desc(invites.createdAt)],
  });
}

export async function incrementUsesCount(id: string, usesCount: number) {
  await db
    .update(invites)
    .set({ usesCount: usesCount + 1 })
    .where(eq(invites.id, id));
}

export async function revokeInvite(id: string, revokedAt: number) {
  await db.update(invites).set({ revokedAt }).where(eq(invites.id, id));
}
