import "server-only";
import { db } from "@/db";
import { formats } from "@/db/schema";
import { eq, asc, and } from "drizzle-orm";
import type { Format } from "@/db/schema";

export type InsertFormat = Pick<Format, "id" | "tenantId" | "name" | "description" | "createdAt">;

/** List all formats for a tenant (for Serate create form / club config). Ordered by name ASC. */
export async function listByTenantId(tenantId: string): Promise<Format[]> {
  return db
    .select()
    .from(formats)
    .where(eq(formats.tenantId, tenantId))
    .orderBy(asc(formats.name));
}

/** Get format by id. Returns null if not found. */
export async function getById(id: string): Promise<Format | null> {
  const row = await db.query.formats.findFirst({
    where: eq(formats.id, id),
  });
  return row ?? null;
}

/** Find format by tenant and name (for duplicate check before create). Returns null if not found. */
export async function findByNameAndTenantId(tenantId: string, name: string): Promise<{ id: string } | null> {
  const row = await db.query.formats.findFirst({
    where: and(eq(formats.tenantId, tenantId), eq(formats.name, name)),
    columns: { id: true },
  });
  return row ?? null;
}

/** Create a format (tenant-scoped). */
export async function create(data: InsertFormat): Promise<void> {
  await db.insert(formats).values(data);
}
