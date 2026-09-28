import "server-only";
import { db } from "@/db";
import { emailVerificationTokens } from "@/db/schema";
import { eq } from "drizzle-orm";

export async function createToken(params: {
  id: string;
  pendingUserId: string;
  tokenHash: string;
  expiresAt: number;
  createdAt: number;
  usedAt: number | null;
}) {
  const { id, pendingUserId, tokenHash, expiresAt, createdAt, usedAt } = params;
  await db.insert(emailVerificationTokens).values({
    id,
    pendingUserId,
    tokenHash,
    expiresAt,
    createdAt,
    usedAt,
  });
}

export async function findByTokenHash(tokenHash: string) {
  return db.query.emailVerificationTokens.findFirst({
    where: eq(emailVerificationTokens.tokenHash, tokenHash),
  });
}

export async function markUsed(id: string, usedAt: number) {
  await db
    .update(emailVerificationTokens)
    .set({ usedAt })
    .where(eq(emailVerificationTokens.id, id));
}

