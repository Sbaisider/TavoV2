import "server-only";
import { db } from "@/db";
import { pendingUsers } from "@/db/schema";
import { eq } from "drizzle-orm";
import type { NewPendingUser } from "@/db/schema";
import { randomUUID } from "crypto";

export async function createPendingUser(data: NewPendingUser) {
  await db.insert(pendingUsers).values(data);
}

export async function upsertPendingUserByEmail(
  email: string,
  data: Omit<NewPendingUser, "email" | "id">
): Promise<string> {
  const id = randomUUID();

  await db
    .insert(pendingUsers)
    .values({
      id,
      email,
      passwordHash: data.passwordHash,
      displayName: data.displayName,
      createdAt: data.createdAt,
      marketingOptIn: data.marketingOptIn ?? false,
    })
    .onConflictDoUpdate({
      target: pendingUsers.email,
      set: {
        passwordHash: data.passwordHash,
        displayName: data.displayName,
        marketingOptIn: data.marketingOptIn ?? false,
      },
    });

  const row = await db.query.pendingUsers.findFirst({
    where: eq(pendingUsers.email, email),
    columns: { id: true },
  });

  if (!row) {
    throw new Error("Failed to upsert pending user: id not found after upsert");
  }

  return row.id;
}

export async function findByEmail(email: string) {
  return db.query.pendingUsers.findFirst({
    where: eq(pendingUsers.email, email),
  });
}

export async function findById(id: string) {
  return db.query.pendingUsers.findFirst({
    where: eq(pendingUsers.id, id),
  });
}

