import { db } from "@/db";
import { platformAdmins } from "@/db/schema";
import { eq } from "drizzle-orm";
import type { NewPlatformAdmin } from "@/db/schema";

export async function isPlatformAdmin(userId: string): Promise<boolean> {
  const row = await db.query.platformAdmins.findFirst({
    where: eq(platformAdmins.userId, userId),
    columns: { userId: true },
  });
  return Boolean(row);
}

export async function addPlatformAdmin(userId: string): Promise<void> {
  const now = new Date().toISOString();
  await db.insert(platformAdmins).values({
    userId,
    createdAt: now,
  });
}
