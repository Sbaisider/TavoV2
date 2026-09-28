import "server-only";
import { db } from "@/db";
import { oauthAccounts } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import type { NewOAuthAccount } from "@/db/schema";

export type OAuthProvider = "google" | "apple" | "microsoft";

export async function findByProviderAndSub(
  provider: OAuthProvider,
  providerAccountId: string
) {
  return db.query.oauthAccounts.findFirst({
    where: and(
      eq(oauthAccounts.provider, provider),
      eq(oauthAccounts.providerAccountId, providerAccountId)
    ),
  });
}

export async function findByUser(userId: string) {
  return db.query.oauthAccounts.findMany({
    where: eq(oauthAccounts.userId, userId),
  });
}

export async function linkAccount(data: NewOAuthAccount) {
  await db.insert(oauthAccounts).values(data);
}

export async function unlinkAccount(id: string) {
  await db.delete(oauthAccounts).where(eq(oauthAccounts.id, id));
}

export async function touchLastUsed(id: string, now: number) {
  await db.update(oauthAccounts).set({ lastUsedAt: now }).where(eq(oauthAccounts.id, id));
}
