import "server-only";
import { db } from "@/db";
import { passwordResetTokens } from "@/db/schema";
import { eq } from "drizzle-orm";
import type { NewPasswordResetToken } from "@/db/schema";

export async function createToken(data: NewPasswordResetToken) {
  await db.insert(passwordResetTokens).values(data);
}

export async function findByTokenHash(tokenHash: string) {
  return db.query.passwordResetTokens.findFirst({
    where: eq(passwordResetTokens.tokenHash, tokenHash),
  });
}

export async function markUsed(id: string, usedAt: number) {
  await db.update(passwordResetTokens).set({ usedAt }).where(eq(passwordResetTokens.id, id));
}

/**
 * Invalida tutti i token reset di un utente: chiamato dopo password reset
 * andato a buon fine (cosi' eventuali token vecchi non riusabili).
 */
export async function invalidateAllForUser(userId: string, now: number) {
  await db
    .update(passwordResetTokens)
    .set({ usedAt: now })
    .where(eq(passwordResetTokens.userId, userId));
}
