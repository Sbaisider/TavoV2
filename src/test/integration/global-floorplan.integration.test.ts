import { beforeAll, describe, expect, it } from "vitest";
import { db, sqliteDb } from "@/db";
import * as schema from "@/db/schema";
import * as adminAssignment from "@/services/admin-floorplan-assignment.service";
import * as globalLayoutsRepo from "@/repos/global-floorplan-layouts.repo";
import { and, eq } from "drizzle-orm";
import {
  createEmptyDocument,
  documentToJson,
  type FloorPlanDocument,
} from "@/lib/floorPlanDocument";

type SeededClub = {
  tenantId: string;
  clubSlug: string;
  locationAId: string;
  locationBId: string;
};

function ensureColumn(tableName: string, columnName: string, alterSql: string) {
  const cols = sqliteDb
    .prepare(`PRAGMA table_info('${tableName}')`)
    .all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === columnName)) {
    sqliteDb.exec(alterSql);
  }
}

function buildDoc(input: { w: number; h: number; objectCount: number }) {
  const doc = createEmptyDocument(input.w, input.h);
  doc.objects = Array.from({ length: input.objectCount }).map((_, idx) => ({
    id: crypto.randomUUID(),
    type: "SHAPE" as const,
    kind: "RECT" as const,
    x: 40 + idx * 60,
    y: 50 + idx * 50,
    w: 80,
    h: 60,
    rotation: 0,
  }));
  return doc;
}

function buildDocWithOperationalTable(input: { w: number; h: number }) {
  const doc = createEmptyDocument(input.w, input.h);
  doc.objects = [
    {
      id: crypto.randomUUID(),
      type: "TABLE" as const,
      x: 100,
      y: 200,
      code: "T1",
      w: 60,
      h: 60,
      name: "Table One",
      capacity: 4,
    },
  ];
  return doc;
}

async function seedClubWithTwoLocations(): Promise<SeededClub> {
  const tenantId = crypto.randomUUID();
  const slug = `int-global-${tenantId.replace(/-/g, "").slice(0, 10)}`;
  const locationAId = crypto.randomUUID();
  const locationBId = crypto.randomUUID();
  const now = new Date().toISOString();

  await db.insert(schema.tenants).values({
    id: tenantId,
    name: "Integration Global Floorplan Club",
    slug,
    type: "club",
    status: "active",
    plan: "test",
    createdAt: now,
  });
  await db.insert(schema.locations).values([
    {
      id: locationAId,
      tenantId,
      name: "Location A",
      slug: `loc-a-${tenantId.slice(0, 6)}`,
      kind: null,
      timezone: "Europe/Rome",
      address: null,
      settingsJson: null,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: locationBId,
      tenantId,
      name: "Location B",
      slug: `loc-b-${tenantId.slice(0, 6)}`,
      kind: null,
      timezone: "Europe/Rome",
      address: null,
      settingsJson: null,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  return { tenantId, clubSlug: slug, locationAId, locationBId };
}

async function createGlobalLayout(name: string, doc: FloorPlanDocument) {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await globalLayoutsRepo.create({
    id,
    name,
    data: documentToJson(doc),
    createdAt: now,
    updatedAt: now,
  });
  return { id, updatedAt: now };
}

function countByTenant(query: string, tenantId: string): number {
  const row = sqliteDb.prepare(query).get(tenantId) as { c: number } | undefined;
  return row?.c ?? 0;
}

function assertTenantCoherence(tenantId: string) {
  expect(
    countByTenant(
      `SELECT COUNT(1) as c
       FROM floorplan_objects o
       LEFT JOIN floorplans f ON f.id = o.floorplan_id
       WHERE o.tenant_id = ? AND f.id IS NULL`,
      tenantId
    )
  ).toBe(0);

  expect(
    countByTenant(
      `SELECT COUNT(1) as c
       FROM venue_tables vt
       LEFT JOIN floorplans f ON f.id = vt.floorplan_id
       WHERE vt.tenant_id = ? AND vt.floorplan_id IS NOT NULL AND f.id IS NULL`,
      tenantId
    )
  ).toBe(0);

  expect(
    countByTenant(
      `SELECT COUNT(1) as c
       FROM venue_tables vt
       LEFT JOIN floorplan_objects o ON o.id = vt.floorplan_object_id
       WHERE vt.tenant_id = ? AND vt.floorplan_object_id IS NOT NULL AND o.id IS NULL`,
      tenantId
    )
  ).toBe(0);

  expect(
    countByTenant(
      `SELECT COUNT(1) as c
       FROM event_table_live el
       LEFT JOIN venue_tables vt ON vt.id = el.venue_table_id
       WHERE el.tenant_id = ? AND vt.id IS NULL`,
      tenantId
    )
  ).toBe(0);

  expect(
    countByTenant(
      `SELECT COUNT(1) as c
       FROM table_reservations tr
       LEFT JOIN venue_tables vt ON vt.id = tr.venue_table_id
       WHERE tr.tenant_id = ? AND vt.id IS NULL`,
      tenantId
    )
  ).toBe(0);
}

describe("global floorplan domain (integration)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest setup clone.");
    }

    ensureColumn(
      "global_floorplan_layouts",
      "updated_at",
      "ALTER TABLE global_floorplan_layouts ADD COLUMN updated_at TEXT"
    );
    sqliteDb.exec(
      "UPDATE global_floorplan_layouts SET updated_at = created_at WHERE updated_at IS NULL"
    );
    ensureColumn(
      "floorplan_assignments",
      "source_layout_id",
      "ALTER TABLE floorplan_assignments ADD COLUMN source_layout_id TEXT"
    );
    ensureColumn(
      "floorplan_assignments",
      "source_layout_updated_at",
      "ALTER TABLE floorplan_assignments ADD COLUMN source_layout_updated_at TEXT"
    );
    ensureColumn(
      "floorplan_assignments",
      "materialized_floorplan_id",
      "ALTER TABLE floorplan_assignments ADD COLUMN materialized_floorplan_id TEXT"
    );
  });

  it("1) REUSE: stesso layout globale su sedi diverse crea snapshot runtime distinte", async () => {
    const fx = await seedClubWithTwoLocations();
    const layout = await createGlobalLayout("Reuse L", buildDoc({ w: 1200, h: 900, objectCount: 1 }));

    const a = await adminAssignment.assignLayoutToLocation({
      clubSlug: fx.clubSlug,
      locationId: fx.locationAId,
      layoutId: layout.id,
    });
    const b = await adminAssignment.assignLayoutToLocation({
      clubSlug: fx.clubSlug,
      locationId: fx.locationBId,
      layoutId: layout.id,
    });
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);

    const rowA = await db.query.floorplanAssignments.findFirst({
      where: and(
        eq(schema.floorplanAssignments.tenantId, fx.tenantId),
        eq(schema.floorplanAssignments.locationId, fx.locationAId)
      ),
    });
    const rowB = await db.query.floorplanAssignments.findFirst({
      where: and(
        eq(schema.floorplanAssignments.tenantId, fx.tenantId),
        eq(schema.floorplanAssignments.locationId, fx.locationBId)
      ),
    });

    expect(rowA?.sourceLayoutId).toBe(layout.id);
    expect(rowB?.sourceLayoutId).toBe(layout.id);
    expect(rowA?.materializedFloorplanId).toBeTruthy();
    expect(rowB?.materializedFloorplanId).toBeTruthy();
    expect(rowA?.materializedFloorplanId).not.toBe(rowB?.materializedFloorplanId);

    const fpA = await db.query.floorplans.findFirst({
      where: eq(schema.floorplans.id, rowA!.materializedFloorplanId!),
    });
    const fpB = await db.query.floorplans.findFirst({
      where: eq(schema.floorplans.id, rowB!.materializedFloorplanId!),
    });
    expect(fpA).toBeDefined();
    expect(fpB).toBeDefined();
    expect(fpA?.id).not.toBe(fpB?.id);

    assertTenantCoherence(fx.tenantId);
  });

  it("1b) TABLE nel documento globale crea floorplan_objects e venue_tables legati", async () => {
    const fx = await seedClubWithTwoLocations();
    const layout = await createGlobalLayout(
      "With TABLE",
      buildDocWithOperationalTable({ w: 1000, h: 800 })
    );
    const assign = await adminAssignment.assignLayoutToLocation({
      clubSlug: fx.clubSlug,
      locationId: fx.locationAId,
      layoutId: layout.id,
    });
    expect(assign.ok).toBe(true);

    const rowAssign = await db.query.floorplanAssignments.findFirst({
      where: and(
        eq(schema.floorplanAssignments.tenantId, fx.tenantId),
        eq(schema.floorplanAssignments.locationId, fx.locationAId)
      ),
    });
    const matId = rowAssign?.materializedFloorplanId;
    expect(matId).toBeTruthy();

    const tblObjs = await db
      .select()
      .from(schema.floorplanObjects)
      .where(
        and(eq(schema.floorplanObjects.floorplanId, matId!), eq(schema.floorplanObjects.type, "TABLE"))
      );
    expect(tblObjs.length).toBe(1);

    const vts = await db
      .select()
      .from(schema.venueTables)
      .where(
        and(eq(schema.venueTables.tenantId, fx.tenantId), eq(schema.venueTables.locationId, fx.locationAId))
      );
    expect(vts.length).toBe(1);
    expect(vts[0]?.code).toBe("T1");
    expect(vts[0]?.floorplanId).toBe(matId);
    expect(vts[0]?.floorplanObjectId).toBe(tblObjs[0]!.id);
    expect(vts[0]?.name).toBe("Table One");
    expect(vts[0]?.capacity).toBe(4);

    assertTenantCoherence(fx.tenantId);
  });

  it("2) REPLACE: nuovo assign sulla stessa sede sostituisce snapshot precedente senza orfani", async () => {
    const fx = await seedClubWithTwoLocations();
    const layoutA = await createGlobalLayout("Replace A", buildDoc({ w: 1000, h: 800, objectCount: 1 }));
    const layoutB = await createGlobalLayout("Replace B", buildDoc({ w: 1400, h: 900, objectCount: 2 }));

    const first = await adminAssignment.assignLayoutToLocation({
      clubSlug: fx.clubSlug,
      locationId: fx.locationAId,
      layoutId: layoutA.id,
    });
    expect(first.ok).toBe(true);
    const before = await db.query.floorplanAssignments.findFirst({
      where: and(
        eq(schema.floorplanAssignments.tenantId, fx.tenantId),
        eq(schema.floorplanAssignments.locationId, fx.locationAId)
      ),
    });
    const oldMat = before?.materializedFloorplanId;
    expect(oldMat).toBeTruthy();

    const second = await adminAssignment.assignLayoutToLocation({
      clubSlug: fx.clubSlug,
      locationId: fx.locationAId,
      layoutId: layoutB.id,
    });
    expect(second.ok).toBe(true);

    const after = await db.query.floorplanAssignments.findFirst({
      where: and(
        eq(schema.floorplanAssignments.tenantId, fx.tenantId),
        eq(schema.floorplanAssignments.locationId, fx.locationAId)
      ),
    });
    expect(after?.layoutId).toBe(layoutB.id);
    expect(after?.sourceLayoutId).toBe(layoutB.id);
    expect(after?.materializedFloorplanId).toBeTruthy();
    expect(after?.materializedFloorplanId).not.toBe(oldMat);

    const oldFp = await db.query.floorplans.findFirst({
      where: eq(schema.floorplans.id, oldMat!),
    });
    expect(oldFp).toBeFalsy();
    const oldObjects = await db
      .select()
      .from(schema.floorplanObjects)
      .where(eq(schema.floorplanObjects.floorplanId, oldMat!));
    expect(oldObjects.length).toBe(0);

    const newObjects = await db
      .select()
      .from(schema.floorplanObjects)
      .where(eq(schema.floorplanObjects.floorplanId, after!.materializedFloorplanId!));
    expect(newObjects.length).toBe(2);

    assertTenantCoherence(fx.tenantId);
  });

  it("3) UNASSIGN: disattiva assignment e rimuove/spegne snapshot senza riferimenti residui", async () => {
    const fx = await seedClubWithTwoLocations();
    const layout = await createGlobalLayout("Unassign L", buildDoc({ w: 1100, h: 700, objectCount: 1 }));

    const assigned = await adminAssignment.assignLayoutToLocation({
      clubSlug: fx.clubSlug,
      locationId: fx.locationAId,
      layoutId: layout.id,
    });
    expect(assigned.ok).toBe(true);
    const before = await db.query.floorplanAssignments.findFirst({
      where: and(
        eq(schema.floorplanAssignments.tenantId, fx.tenantId),
        eq(schema.floorplanAssignments.locationId, fx.locationAId)
      ),
    });
    const matId = before?.materializedFloorplanId;
    expect(matId).toBeTruthy();

    const unassigned = await adminAssignment.unassignLayoutFromLocation({
      clubSlug: fx.clubSlug,
      locationId: fx.locationAId,
    });
    expect(unassigned.ok).toBe(true);

    const after = await db.query.floorplanAssignments.findFirst({
      where: and(
        eq(schema.floorplanAssignments.tenantId, fx.tenantId),
        eq(schema.floorplanAssignments.locationId, fx.locationAId)
      ),
    });
    expect(after?.isActive).toBe(false);
    expect(after?.layoutId).toBeNull();
    expect(after?.materializedFloorplanId).toBeNull();

    const oldFp = await db.query.floorplans.findFirst({
      where: eq(schema.floorplans.id, matId!),
    });
    expect(oldFp).toBeFalsy();

    assertTenantCoherence(fx.tenantId);
  });

  it("4) SNAPSHOT ISOLATION: update layout globale non modifica snapshot gia materializzata", async () => {
    const fx = await seedClubWithTwoLocations();
    const layout = await createGlobalLayout("Isolation L", buildDoc({ w: 1000, h: 800, objectCount: 1 }));

    const assigned = await adminAssignment.assignLayoutToLocation({
      clubSlug: fx.clubSlug,
      locationId: fx.locationAId,
      layoutId: layout.id,
    });
    expect(assigned.ok).toBe(true);

    const before = await db.query.floorplanAssignments.findFirst({
      where: and(
        eq(schema.floorplanAssignments.tenantId, fx.tenantId),
        eq(schema.floorplanAssignments.locationId, fx.locationAId)
      ),
    });
    const oldSourceTs = before?.sourceLayoutUpdatedAt;
    const matId = before?.materializedFloorplanId!;
    const fpBefore = await db.query.floorplans.findFirst({ where: eq(schema.floorplans.id, matId) });
    const objBefore = await db
      .select()
      .from(schema.floorplanObjects)
      .where(eq(schema.floorplanObjects.floorplanId, matId));

    const updatedAt = new Date(Date.now() + 1000).toISOString();
    await globalLayoutsRepo.updateById(layout.id, {
      updatedAt,
      data: documentToJson(buildDoc({ w: 1600, h: 1200, objectCount: 3 })),
    });

    const after = await db.query.floorplanAssignments.findFirst({
      where: and(
        eq(schema.floorplanAssignments.tenantId, fx.tenantId),
        eq(schema.floorplanAssignments.locationId, fx.locationAId)
      ),
    });
    const fpAfter = await db.query.floorplans.findFirst({ where: eq(schema.floorplans.id, matId) });
    const objAfter = await db
      .select()
      .from(schema.floorplanObjects)
      .where(eq(schema.floorplanObjects.floorplanId, matId));

    expect(after?.sourceLayoutUpdatedAt).toBe(oldSourceTs);
    expect(fpAfter?.width).toBe(fpBefore?.width);
    expect(fpAfter?.height).toBe(fpBefore?.height);
    expect(objAfter.length).toBe(objBefore.length);

    assertTenantCoherence(fx.tenantId);
  });

  it("5) REASSIGN dopo update: crea nuova snapshot e aggiorna assignment/versione", async () => {
    const fx = await seedClubWithTwoLocations();
    const layout = await createGlobalLayout("Reassign L", buildDoc({ w: 900, h: 700, objectCount: 1 }));

    const first = await adminAssignment.assignLayoutToLocation({
      clubSlug: fx.clubSlug,
      locationId: fx.locationAId,
      layoutId: layout.id,
    });
    expect(first.ok).toBe(true);

    const firstRow = await db.query.floorplanAssignments.findFirst({
      where: and(
        eq(schema.floorplanAssignments.tenantId, fx.tenantId),
        eq(schema.floorplanAssignments.locationId, fx.locationAId)
      ),
    });
    const oldMat = firstRow?.materializedFloorplanId!;

    const updatedAt = new Date(Date.now() + 2000).toISOString();
    await globalLayoutsRepo.updateById(layout.id, {
      updatedAt,
      data: documentToJson(buildDoc({ w: 1500, h: 1000, objectCount: 2 })),
    });

    const second = await adminAssignment.assignLayoutToLocation({
      clubSlug: fx.clubSlug,
      locationId: fx.locationAId,
      layoutId: layout.id,
    });
    expect(second.ok).toBe(true);

    const after = await db.query.floorplanAssignments.findFirst({
      where: and(
        eq(schema.floorplanAssignments.tenantId, fx.tenantId),
        eq(schema.floorplanAssignments.locationId, fx.locationAId)
      ),
    });
    expect(after?.sourceLayoutUpdatedAt).toBe(updatedAt);
    expect(after?.materializedFloorplanId).toBeTruthy();
    expect(after?.materializedFloorplanId).not.toBe(oldMat);

    const newFp = await db.query.floorplans.findFirst({
      where: eq(schema.floorplans.id, after!.materializedFloorplanId!),
    });
    expect(newFp?.width).toBe(1500);
    expect(newFp?.height).toBe(1000);
    const newObjs = await db
      .select()
      .from(schema.floorplanObjects)
      .where(eq(schema.floorplanObjects.floorplanId, after!.materializedFloorplanId!));
    expect(newObjs.length).toBe(2);

    const oldFp = await db.query.floorplans.findFirst({ where: eq(schema.floorplans.id, oldMat) });
    expect(oldFp).toBeFalsy();

    assertTenantCoherence(fx.tenantId);
  });

  it("6) IDEMPOTENZA REALE: stessa assign ripetuta non duplica snapshot", async () => {
    const fx = await seedClubWithTwoLocations();
    const layout = await createGlobalLayout("Idempotent L", buildDoc({ w: 1200, h: 800, objectCount: 1 }));

    const first = await adminAssignment.assignLayoutToLocation({
      clubSlug: fx.clubSlug,
      locationId: fx.locationAId,
      layoutId: layout.id,
    });
    expect(first.ok).toBe(true);

    const before = await db.query.floorplanAssignments.findFirst({
      where: and(
        eq(schema.floorplanAssignments.tenantId, fx.tenantId),
        eq(schema.floorplanAssignments.locationId, fx.locationAId)
      ),
    });
    const matId = before?.materializedFloorplanId!;
    const fpCountBefore = await db
      .select()
      .from(schema.floorplans)
      .where(
        and(eq(schema.floorplans.tenantId, fx.tenantId), eq(schema.floorplans.locationId, fx.locationAId))
      );

    const second = await adminAssignment.assignLayoutToLocation({
      clubSlug: fx.clubSlug,
      locationId: fx.locationAId,
      layoutId: layout.id,
    });
    expect(second.ok).toBe(true);

    const after = await db.query.floorplanAssignments.findFirst({
      where: and(
        eq(schema.floorplanAssignments.tenantId, fx.tenantId),
        eq(schema.floorplanAssignments.locationId, fx.locationAId)
      ),
    });
    const fpCountAfter = await db
      .select()
      .from(schema.floorplans)
      .where(
        and(eq(schema.floorplans.tenantId, fx.tenantId), eq(schema.floorplans.locationId, fx.locationAId))
      );

    expect(after?.materializedFloorplanId).toBe(matId);
    expect(fpCountAfter.length).toBe(fpCountBefore.length);
    expect(fpCountAfter.length).toBe(1);

    assertTenantCoherence(fx.tenantId);
  });
});
