/**
 * Add a user as platform admin by email.
 * Usage: pnpm tsx scripts/make-platform-admin.ts <email>
 */
import { db } from "@/db";
import { users, platformAdmins } from "@/db/schema";
import { eq } from "drizzle-orm";

async function main() {
  const email = process.argv[2]?.trim()?.toLowerCase();
  if (!email) {
    console.error("Usage: pnpm tsx scripts/make-platform-admin.ts <email>");
    process.exit(1);
  }

  const user = await db.query.users.findFirst({
    where: eq(users.email, email),
    columns: { id: true },
  });

  if (!user) {
    console.error(`User not found: ${email}`);
    process.exit(1);
  }

  const existing = await db.query.platformAdmins.findFirst({
    where: eq(platformAdmins.userId, user.id),
    columns: { userId: true },
  });

  if (existing) {
    console.log(`Already a platform admin: ${email}`);
    process.exit(0);
  }

  const now = new Date().toISOString();
  await db.insert(platformAdmins).values({
    userId: user.id,
    createdAt: now,
  });

  console.log(`Added platform admin: ${email}`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
