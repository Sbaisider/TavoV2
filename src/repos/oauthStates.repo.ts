import "server-only";
import { db } from "@/db";
import { oauthStates } from "@/db/schema";
import { eq, lt } from "drizzle-orm";
import type { NewOAuthState } from "@/db/schema";

export async function createState(data: NewOAuthState) {
  await db.insert(oauthStates).values(data);
}

export async function findByState(state: string) {
  return db.query.oauthStates.findFirst({
    where: eq(oauthStates.state, state),
  });
}

/** Lo state e' monouso: sempre eliminato dopo il consumo (anche su errore). */
export async function consumeState(state: string) {
  await db.delete(oauthStates).where(eq(oauthStates.state, state));
}

/** Garbage collection: chiamabile periodicamente o all'inizio di /start. */
export async function deleteExpired(now: number) {
  await db.delete(oauthStates).where(lt(oauthStates.expiresAt, now));
}
