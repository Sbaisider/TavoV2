import { db } from "@/db";
import { invites } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import type { NewInvite } from "@/db/schema";

export async function createInvite(data: NewInvite) {
  await db.insert(invites).values(data);
}

export async function findByTokenHash(tokenHash: string) {
  return db.query.invites.findFirst({
    where: eq(invites.tokenHash, tokenHash),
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
