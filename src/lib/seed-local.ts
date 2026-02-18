/**
 * Idempotent local bootstrap seed: admin user + Demo Club tenant + membership.
 * Used by scripts/setup-local.ts. Safe to run multiple times.
 */
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { users, tenants, userTenants } from "@/db/schema";
import { and, eq } from "drizzle-orm";

const ADMIN_USERNAME = "admin";
const ADMIN_EMAIL = "admin@local.test";
const DEMO_TENANT_SLUG = "demo-club";
const DEMO_TENANT_NAME = "Demo Club";

export type SeedLocalResult = {
  adminUserId: string;
  adminCreated: boolean;
  tenantId: string;
  tenantCreated: boolean;
  membershipCreated: boolean;
};

export async function runSeedLocal(adminPassword: string): Promise<SeedLocalResult> {
  const result: SeedLocalResult = {
    adminUserId: "",
    adminCreated: false,
    tenantId: "",
    tenantCreated: false,
    membershipCreated: false,
  };

  const hash = await bcrypt.hash(adminPassword, 10);

  const [existingUser] = await db
    .select()
    .from(users)
    .where(eq(users.username, ADMIN_USERNAME))
    .limit(1);

  let adminUserId: string;
  if (existingUser) {
    adminUserId = existingUser.id;
    await db
      .update(users)
      .set({
        email: ADMIN_EMAIL,
        passwordHash: hash,
        isPlatformAdmin: true,
        emailVerifiedAt: existingUser.emailVerifiedAt ?? new Date(),
      })
      .where(eq(users.id, adminUserId));
  } else {
    const [inserted] = await db
      .insert(users)
      .values({
        email: ADMIN_EMAIL,
        username: ADMIN_USERNAME,
        passwordHash: hash,
        isPlatformAdmin: true,
        emailVerifiedAt: new Date(),
      })
      .returning({ id: users.id });
    if (!inserted) throw new Error("Failed to create admin user");
    adminUserId = inserted.id;
    result.adminCreated = true;
  }
  result.adminUserId = adminUserId;

  const [existingTenant] = await db
    .select()
    .from(tenants)
    .where(eq(tenants.slug, DEMO_TENANT_SLUG))
    .limit(1);

  let tenantId: string;
  if (existingTenant) {
    tenantId = existingTenant.id;
    await db
      .update(tenants)
      .set({
        name: DEMO_TENANT_NAME,
        status: "approved",
        ownerUserId: existingTenant.ownerUserId ?? adminUserId,
      })
      .where(eq(tenants.id, tenantId));
  } else {
    const [inserted] = await db
      .insert(tenants)
      .values({
        name: DEMO_TENANT_NAME,
        slug: DEMO_TENANT_SLUG,
        status: "approved",
        ownerUserId: adminUserId,
      })
      .returning({ id: tenants.id });
    if (!inserted) throw new Error("Failed to create Demo tenant");
    tenantId = inserted.id;
    result.tenantCreated = true;
  }
  result.tenantId = tenantId;

  const [existingMembership] = await db
    .select()
    .from(userTenants)
    .where(and(eq(userTenants.userId, adminUserId), eq(userTenants.tenantId, tenantId)))
    .limit(1);

  if (!existingMembership) {
    await db.insert(userTenants).values({
      userId: adminUserId,
      tenantId,
    });
    result.membershipCreated = true;
  }

  return result;
}
