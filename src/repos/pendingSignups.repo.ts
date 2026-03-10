import { db } from "@/db";
import { pendingSignups } from "@/db/schema";
import { eq } from "drizzle-orm";
import type { NewPendingSignup } from "@/db/schema";

export async function createPendingSignup(data: NewPendingSignup) {
  await db.insert(pendingSignups).values(data);
}

export async function findByEmail(email: string) {
  return db.query.pendingSignups.findFirst({
    where: eq(pendingSignups.email, email),
  });
}

export async function findByTokenHash(tokenHash: string) {
  return db.query.pendingSignups.findFirst({
    where: eq(pendingSignups.tokenHash, tokenHash),
  });
}

export async function updateToken(id: string, tokenHash: string, expiresAt: number) {
  await db
    .update(pendingSignups)
    .set({ tokenHash, expiresAt })
    .where(eq(pendingSignups.id, id));
}

export async function markConsumed(id: string) {
  await db
    .update(pendingSignups)
    .set({ consumedAt: Date.now() })
    .where(eq(pendingSignups.id, id));
}
