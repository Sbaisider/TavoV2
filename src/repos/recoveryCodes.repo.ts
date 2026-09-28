import "server-only";
import { db } from "@/db";
import { recoveryCodes } from "@/db/schema";
import { and, eq, isNull } from "drizzle-orm";
import type { NewRecoveryCode } from "@/db/schema";

export async function insertBatch(rows: NewRecoveryCode[]) {
  if (rows.length === 0) return;
  await db.insert(recoveryCodes).values(rows);
}

/** Elimina TUTTI i recovery codes (usati e non) dell'utente. Usato in rigenerazione. */
export async function deleteAllForUser(userId: string) {
  await db.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId));
}

/** Cerca codice non ancora usato che matcha l'hash. */
export async function findUnusedByHash(userId: string, codeHash: string) {
  return db.query.recoveryCodes.findFirst({
    where: and(
      eq(recoveryCodes.userId, userId),
      eq(recoveryCodes.codeHash, codeHash),
      isNull(recoveryCodes.usedAt)
    ),
  });
}

export async function markUsed(id: string, usedAt: number) {
  await db.update(recoveryCodes).set({ usedAt }).where(eq(recoveryCodes.id, id));
}

/** Conta quanti codici sono ancora utilizzabili per l'utente (per badge "X/10"). */
export async function countUnused(userId: string): Promise<number> {
  const rows = await db.query.recoveryCodes.findMany({
    where: and(eq(recoveryCodes.userId, userId), isNull(recoveryCodes.usedAt)),
    columns: { id: true },
  });
  return rows.length;
}
