import "server-only";
import { db } from "@/db";
import { globalFloorplanLayouts } from "@/db/schema";
import { asc, eq } from "drizzle-orm";
import type { NewGlobalFloorplanLayout } from "@/db/schema";

export async function listAll() {
  return db
    .select()
    .from(globalFloorplanLayouts)
    .orderBy(asc(globalFloorplanLayouts.name));
}

export async function getById(id: string) {
  const rows = await db
    .select()
    .from(globalFloorplanLayouts)
    .where(eq(globalFloorplanLayouts.id, id))
    .limit(1);
  return rows[0] ?? null;
}

export async function create(data: NewGlobalFloorplanLayout) {
  await db.insert(globalFloorplanLayouts).values(data);
}

export async function updateById(
  id: string,
  patch: Partial<Pick<NewGlobalFloorplanLayout, "name" | "data" | "updatedAt">>
) {
  await db.update(globalFloorplanLayouts).set(patch).where(eq(globalFloorplanLayouts.id, id));
}

export async function deleteById(id: string) {
  await db.delete(globalFloorplanLayouts).where(eq(globalFloorplanLayouts.id, id));
}
