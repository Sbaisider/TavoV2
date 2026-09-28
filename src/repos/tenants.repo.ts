import "server-only";
import { db } from "@/db";
import { tenants } from "@/db/schema";
import { eq, asc } from "drizzle-orm";
import type { NewTenant } from "@/db/schema";

export async function createTenant(data: NewTenant) {
  await db.insert(tenants).values(data);
}

export async function findBySlug(slug: string) {
  return db.query.tenants.findFirst({
    where: eq(tenants.slug, slug),
    columns: { id: true, name: true, slug: true, type: true, status: true, plan: true, createdAt: true },
  });
}

export async function findById(id: string) {
  return db.query.tenants.findFirst({
    where: eq(tenants.id, id),
    columns: { id: true, name: true, slug: true, type: true, status: true, plan: true, createdAt: true },
  });
}

/** List all club tenants ordered by name. */
export async function listClubs() {
  return db
    .select({
      id: tenants.id,
      name: tenants.name,
      slug: tenants.slug,
      type: tenants.type,
      createdAt: tenants.createdAt,
    })
    .from(tenants)
    .where(eq(tenants.type, "club"))
    .orderBy(asc(tenants.name));
}
