import "server-only";
import { db } from "@/db";
import { loginHistory } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import type { NewLoginHistoryEntry } from "@/db/schema";

export async function record(entry: NewLoginHistoryEntry) {
  await db.insert(loginHistory).values(entry);
}

/** Last N entries per l'utente, ordinati piu' recenti per primi. Default 20. */
export async function findRecentForUser(userId: string, limit = 20) {
  return db.query.loginHistory.findMany({
    where: eq(loginHistory.userId, userId),
    orderBy: [desc(loginHistory.loggedInAt)],
    limit,
  });
}
