import "server-only";
import { db } from "@/db";
import { emailChangeRequests } from "@/db/schema";
import { and, eq, isNull } from "drizzle-orm";
import type { NewEmailChangeRequest } from "@/db/schema";

export async function createRequest(data: NewEmailChangeRequest) {
  await db.insert(emailChangeRequests).values(data);
}

export async function findByTokenHash(tokenHash: string) {
  return db.query.emailChangeRequests.findFirst({
    where: eq(emailChangeRequests.tokenHash, tokenHash),
  });
}

export async function markUsed(id: string, usedAt: number) {
  await db
    .update(emailChangeRequests)
    .set({ usedAt })
    .where(eq(emailChangeRequests.id, id));
}

/** Invalida tutte le richieste pendenti dell'utente (es. dopo cambio andato a buon fine). */
export async function invalidatePendingForUser(userId: string, now: number) {
  await db
    .update(emailChangeRequests)
    .set({ usedAt: now })
    .where(and(eq(emailChangeRequests.userId, userId), isNull(emailChangeRequests.usedAt)));
}
