import "server-only";
import { db } from "@/db";
import { floorplanTemplates } from "@/db/schema";
import { eq, asc } from "drizzle-orm";
import type { FloorplanTemplate } from "@/db/schema";

export type InsertFloorplanTemplate = Pick<
  FloorplanTemplate,
  "id" | "name" | "status" | "canvasW" | "canvasH" | "documentJson" | "createdAt" | "updatedAt"
>;

export type UpdateFloorplanTemplate = Partial<
  Pick<FloorplanTemplate, "name" | "status" | "canvasW" | "canvasH" | "documentJson" | "updatedAt">
>;

/** List all templates (platform-admin). */
export async function listAll(): Promise<FloorplanTemplate[]> {
  return db
    .select()
    .from(floorplanTemplates)
    .orderBy(asc(floorplanTemplates.name));
}

/** Get template by id. */
export async function getById(id: string): Promise<FloorplanTemplate | null> {
  const row = await db.query.floorplanTemplates.findFirst({
    where: eq(floorplanTemplates.id, id),
  });
  return row ?? null;
}

export async function create(data: InsertFloorplanTemplate): Promise<void> {
  await db.insert(floorplanTemplates).values(data);
}

export async function update(id: string, data: UpdateFloorplanTemplate): Promise<void> {
  await db.update(floorplanTemplates).set(data).where(eq(floorplanTemplates.id, id));
}
