import { db } from "@/db";
import { tenants } from "@/db/schema";
import { eq } from "drizzle-orm";
import type { NewTenant } from "@/db/schema";

export async function createTenant(data: NewTenant) {
  await db.insert(tenants).values(data);
}

export async function findBySlug(slug: string) {
  return db.query.tenants.findFirst({
    where: eq(tenants.slug, slug),
    columns: { id: true, name: true, slug: true, type: true, createdAt: true },
  });
}

export async function findById(id: string) {
  return db.query.tenants.findFirst({
    where: eq(tenants.id, id),
    columns: { id: true, name: true, slug: true, type: true, createdAt: true },
  });
}
