import "server-only";
import { db } from "@/db";
import { authChallenges } from "@/db/schema";
import { eq, and, lt } from "drizzle-orm";
import type { NewAuthChallenge } from "@/db/schema";

export async function createChallenge(data: NewAuthChallenge) {
  await db.insert(authChallenges).values(data);
}

export async function findById(id: string) {
  return db.query.authChallenges.findFirst({
    where: eq(authChallenges.id, id),
  });
}

export async function consumeChallenge(id: string) {
  await db
    .update(authChallenges)
    .set({ consumedAt: Date.now() })
    .where(eq(authChallenges.id, id));
}

export async function deleteExpired(now: number) {
  await db
    .delete(authChallenges)
    .where(and(eq(authChallenges.type, "2fa"), lt(authChallenges.expiresAt, now)));
}
