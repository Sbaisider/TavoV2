import { db } from "@/lib/db";
import { emailTokens, users } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import crypto from "crypto";

export type TokenType = "verify" | "reset";

const TOKEN_TTL_MIN = 60; // 60 minuti

export function newTokenString() {
  return crypto.randomBytes(32).toString("hex");
}


export function randomToken(len = 48) {
  return crypto.randomBytes(len).toString("hex");
}

export async function createEmailToken(userId: string, type: TokenType) {
  const token = newTokenString();
  const expires = new Date(Date.now() + TOKEN_TTL_MIN * 60_000);

  await db.insert(emailTokens).values({
    userId,
    token,
    type,
    expiresAt: expires,
  });

  return { token, expiresAt: expires };
}

export async function consumeEmailToken(token: string, type: TokenType) {
  const [row] = await db
    .select()
    .from(emailTokens)
    .where(eq(emailTokens.token, token));

  if (!row) return { ok: false as const, error: "TOKEN_NOT_FOUND" };
  if (row.type !== type) return { ok: false as const, error: "TOKEN_WRONG_TYPE" };
  if (row.usedAt) return { ok: false as const, error: "TOKEN_ALREADY_USED" };
  if (row.expiresAt.getTime() < Date.now()) return { ok: false as const, error: "TOKEN_EXPIRED" };

  // Mark used
  await db.update(emailTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(emailTokens.id, row.id)));

  return { ok: true as const, userId: row.userId };
}
