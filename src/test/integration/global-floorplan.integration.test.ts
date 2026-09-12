import { beforeAll, describe, expect, it } from "vitest";
import { db, sqliteDb } from "@/db";
import * as schema from "@/db/schema";
import * as adminAssignment from "@/services/admin-floorplan-assignment.service";
import * as reservationsService from "@/services/reservations.service";
import * as liveTableService from "@/services/live-table.service";
import { getFloorplanMapReadinessForLocation } from "@/services/floorplan-map-readiness.service";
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

  it("2) MULTI-STANZA: secondo layout aggiunge stanza; re-assign stesso layout sostituisce solo il proprio snapshot senza orfani", async () => {
    const fx = await seedClubWithTwoLocations();
    const layoutA = await createGlobalLayout("Replace A", buildDoc({ w: 1000, h: 800, objectCount: 1 }));
    const layoutB = await createGlobalLayout("Replace B", buildDoc({ w: 1400, h: 900, objectCount: 2 }));

    const first = await adminAssignment.assignLayoutToLocation({
      clubSlug: fx.clubSlug,
      locationId: fx.locationAId,
      layoutId: layoutA.id,
    });
    expect(first.ok).toBe(true);
    const rowA1 = await db.query.floorplanAssignments.findFirst({
      where: and(
        eq(schema.floorplanAssignments.tenantId, fx.tenantId),
        eq(schema.floorplanAssignments.locationId, fx.locationAId),
        eq(schema.floorplanAssignments.layoutId, layoutA.id)
      ),
    });
    const oldMat = rowA1?.materializedFloorplanId;
    expect(oldMat).toBeTruthy();

    // Multi-piantina: layoutB sulla stessa sede AGGIUNGE una stanza; quella di layoutA resta.
    const second = await adminAssignment.assignLayoutToLocation({
      clubSlug: fx.clubSlug,
      locationId: fx.locationAId,
      layoutId: layoutB.id,
    });
    expect(second.ok).toBe(true);

    const rowB = await db.query.floorplanAssignments.findFirst({
      where: and(
        eq(schema.floorplanAssignments.tenantId, fx.tenantId),
        eq(schema.floorplanAssignments.locationId, fx.locationAId),
        eq(schema.floorplanAssignments.layoutId, layoutB.id)
      ),
    });
    expect(rowB?.materializedFloorplanId).toBeTruthy();
    expect(rowB?.materializedFloorplanId).not.toBe(oldMat);
    const fpAStill = await db.query.floorplans.findFirst({
      where: eq(schema.floorplans.id, oldMat!),
    });
    expect(fpAStill).toBeDefined();

    // Re-assign di layoutA dopo update del template → rimaterializza SOLO la sua stanza.
    await globalLayoutsRepo.updateById(layoutA.id, {
      updatedAt: new Date(Date.now() + 1000).toISOString(),
      data: documentToJson(buildDoc({ w: 1100, h: 850, objectCount: 3 })),
    });
    const third = await adminAssignment.assignLayoutToLocation({
      clubSlug: fx.clubSlug,
      locationId: fx.locationAId,
      layoutId: layoutA.id,
    });
    expect(third.ok).toBe(true);

    const rowA2 = await db.query.floorplanAssignments.findFirst({
      where: and(
        eq(schema.floorplanAssignments.tenantId, fx.tenantId),
        eq(schema.floorplanAssignments.locationId, fx.locationAId),
        eq(schema.floorplanAssignments.layoutId, layoutA.id)
      ),
    });
    expect(rowA2?.materializedFloorplanId).toBeTruthy();
    expect(rowA2?.materializedFloorplanId).not.toBe(oldMat);

    // Vecchio snapshot di layoutA eliminato senza orfani; stanza di layoutB intatta.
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
      .where(eq(schema.floorplanObjects.floorplanId, rowA2!.materializedFloorplanId!));
    expect(newObjects.length).toBe(3);
    const fpB = await db.query.floorplans.findFirst({
      where: eq(schema.floorplans.id, rowB!.materializedFloorplanId!),
    });
    expect(fpB).toBeDefined();

    assertTenantCoherence(fx.tenantId);
  });

  it("3) UNASSIGN: elimina assignment e snapshot della stanza senza riferimenti residui", async () => {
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
      floorplanId: matId!,
    });
    expect(unassigned.ok).toBe(true);

    // Multi-piantina: l'unassign elimina la riga di assegnazione della stanza (non la disattiva).
    const after = await db.query.floorplanAssignments.findFirst({
      where: and(
        eq(schema.floorplanAssignments.tenantId, fx.tenantId),
        eq(schema.floorplanAssignments.locationId, fx.locationAId)
      ),
    });
    expect(after).toBeFalsy();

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

  it("7) GUARD serata aperta: ASSIGN bloccato (EVENT_OPEN), UNASSIGN consentito (Opzione A)", async () => {
    const fx = await seedClubWithTwoLocations();
    const layout = await createGlobalLayout("Guard serata", buildDoc({ w: 900, h: 600, objectCount: 1 }));

    // Assign sulla sede A PRIMA della serata: consentito. Serve una stanza materializzata
    // per poter poi esercitare l'unassign (che ora richiede floorplanId).
    const okAssignA = await adminAssignment.assignLayoutToLocation({
      clubSlug: fx.clubSlug,
      locationId: fx.locationAId,
      layoutId: layout.id,
    });
    expect(okAssignA.ok).toBe(true);
    const rowA = await db.query.floorplanAssignments.findFirst({
      where: and(
        eq(schema.floorplanAssignments.tenantId, fx.tenantId),
        eq(schema.floorplanAssignments.locationId, fx.locationAId)
      ),
    });
    const matA = rowA?.materializedFloorplanId;
    expect(matA).toBeTruthy();

    // Serata APERTA sulla sede A.
    const now = new Date().toISOString();
    await db.insert(schema.events).values({
      id: crypto.randomUUID(),
      tenantId: fx.tenantId,
      formatId: null,
      locationId: fx.locationAId,
      name: "Serata aperta",
      dateStart: now,
      dateEnd: now,
      status: "open",
      visibility: "PRIVATE",
      currency: "EUR",
      createdAt: now,
    });

    // Assign/reassign sulla sede A (con serata aperta) → bloccato.
    const blockedAssign = await adminAssignment.assignLayoutToLocation({
      clubSlug: fx.clubSlug,
      locationId: fx.locationAId,
      layoutId: layout.id,
    });
    expect(blockedAssign.ok).toBe(false);
    if (!blockedAssign.ok) expect(blockedAssign.code).toBe("EVENT_OPEN");

    // Sede B (nessun evento) → assign consentito: il guard è per-sede, non per-tenant.
    const okAssignB = await adminAssignment.assignLayoutToLocation({
      clubSlug: fx.clubSlug,
      locationId: fx.locationBId,
      layoutId: layout.id,
    });
    expect(okAssignB.ok).toBe(true);

    // Unassign sulla sede A (serata aperta) → CONSENTITO (Opzione A): la rimozione è
    // sicura anche a serata avviata; il guard vale solo per assign/reassign.
    const unassignA = await adminAssignment.unassignLayoutFromLocation({
      clubSlug: fx.clubSlug,
      locationId: fx.locationAId,
      floorplanId: matA!,
    });
    expect(unassignA.ok).toBe(true);

    assertTenantCoherence(fx.tenantId);
  });

  it("8) UNASSIGN ibrido: materializzato senza prenotazioni cancellato, con prenotazioni detach", async () => {
    const fx = await seedClubWithTwoLocations();
    const layout = await createGlobalLayout("Con tavolo", buildDocWithOperationalTable({ w: 800, h: 600 }));

    // Sede A: materializza (1 venue_table dal TABLE object), nessuna prenotazione.
    expect(
      (
        await adminAssignment.assignLayoutToLocation({
          clubSlug: fx.clubSlug,
          locationId: fx.locationAId,
          layoutId: layout.id,
        })
      ).ok
    ).toBe(true);
    const tablesA = sqliteDb
      .prepare(`SELECT id FROM venue_tables WHERE tenant_id = ? AND location_id = ?`)
      .all(fx.tenantId, fx.locationAId) as Array<{ id: string }>;
    expect(tablesA.length).toBe(1);

    // Sede B: materializza + una prenotazione sul tavolo (storico da preservare).
    expect(
      (
        await adminAssignment.assignLayoutToLocation({
          clubSlug: fx.clubSlug,
          locationId: fx.locationBId,
          layoutId: layout.id,
        })
      ).ok
    ).toBe(true);
    const tableB = sqliteDb
      .prepare(`SELECT id FROM venue_tables WHERE tenant_id = ? AND location_id = ?`)
      .get(fx.tenantId, fx.locationBId) as { id: string } | undefined;
    expect(tableB).toBeTruthy();
    const now = new Date().toISOString();
    const eventId = crypto.randomUUID();
    await db.insert(schema.events).values({
      id: eventId,
      tenantId: fx.tenantId,
      formatId: null,
      locationId: fx.locationBId,
      name: "Serata",
      dateStart: now,
      dateEnd: now,
      status: "scheduled",
      visibility: "PRIVATE",
      currency: "EUR",
      createdAt: now,
    });
    await db.insert(schema.tableReservations).values({
      id: crypto.randomUUID(),
      tenantId: fx.tenantId,
      eventId,
      venueTableId: tableB!.id,
      guestName: "Rossi",
      pax: 2,
      status: "RESERVED",
      createdAt: now,
      updatedAt: now,
    });

    // Unassign A → tavolo SENZA prenotazioni cancellato.
    const assignA = await db.query.floorplanAssignments.findFirst({
      where: and(
        eq(schema.floorplanAssignments.tenantId, fx.tenantId),
        eq(schema.floorplanAssignments.locationId, fx.locationAId)
      ),
    });
    expect(assignA?.materializedFloorplanId).toBeTruthy();
    expect(
      (
        await adminAssignment.unassignLayoutFromLocation({
          clubSlug: fx.clubSlug,
          locationId: fx.locationAId,
          floorplanId: assignA!.materializedFloorplanId!,
        })
      ).ok
    ).toBe(true);
    const afterA = sqliteDb
      .prepare(`SELECT id FROM venue_tables WHERE tenant_id = ? AND location_id = ?`)
      .all(fx.tenantId, fx.locationAId);
    expect(afterA.length).toBe(0);

    // Unassign B → tavolo CON prenotazione detach (esiste ancora, floorplan_id/object NULL).
    const assignB = await db.query.floorplanAssignments.findFirst({
      where: and(
        eq(schema.floorplanAssignments.tenantId, fx.tenantId),
        eq(schema.floorplanAssignments.locationId, fx.locationBId)
      ),
    });
    expect(assignB?.materializedFloorplanId).toBeTruthy();
    expect(
      (
        await adminAssignment.unassignLayoutFromLocation({
          clubSlug: fx.clubSlug,
          locationId: fx.locationBId,
          floorplanId: assignB!.materializedFloorplanId!,
        })
      ).ok
    ).toBe(true);
    const afterB = sqliteDb
      .prepare(
        `SELECT id, floorplan_id AS fp, floorplan_object_id AS fo
         FROM venue_tables WHERE tenant_id = ? AND location_id = ?`
      )
      .all(fx.tenantId, fx.locationBId) as Array<{ id: string; fp: string | null; fo: string | null }>;
    expect(afterB.length).toBe(1);
    expect(afterB[0]!.fp).toBeNull();
    expect(afterB[0]!.fo).toBeNull();

    assertTenantCoherence(fx.tenantId);
  });

  it("9) STALE (bridge #1): update template → assegnazione stale; re-assign la riallinea", async () => {
    const fx = await seedClubWithTwoLocations();
    const layout = await createGlobalLayout("V1", buildDoc({ w: 800, h: 600, objectCount: 1 }));
    expect(
      (
        await adminAssignment.assignLayoutToLocation({
          clubSlug: fx.clubSlug,
          locationId: fx.locationAId,
          layoutId: layout.id,
        })
      ).ok
    ).toBe(true);

    const rowA = async () => {
      const snap = await adminAssignment.listLocationsForClub(fx.clubSlug);
      if (!snap.ok) throw new Error("snapshot non ok");
      return snap.snapshot.locations.find((l) => l.id === fx.locationAId)!;
    };

    // Subito dopo l'assegnazione: allineata. Multi-piantina: una sola stanza per la sede.
    const r1 = await rowA();
    expect(r1.rooms).toHaveLength(1);
    expect(r1.rooms[0]!.status).toBe("assigned");
    expect(r1.rooms[0]!.stale).toBe(false);

    // Update del template (updatedAt cambia) → stale.
    await globalLayoutsRepo.updateById(layout.id, {
      updatedAt: new Date(Date.now() + 1000).toISOString(),
    });
    expect((await rowA()).rooms[0]!.stale).toBe(true);

    // Ri-applica (re-assign stesso layout) → riallineata, non più stale.
    expect(
      (
        await adminAssignment.assignLayoutToLocation({
          clubSlug: fx.clubSlug,
          locationId: fx.locationAId,
          layoutId: layout.id,
        })
      ).ok
    ).toBe(true);
    expect((await rowA()).rooms[0]!.stale).toBe(false);

    assertTenantCoherence(fx.tenantId);
  });

  it("10) FLUSSO COMPLETO: crea template → assegna → materializza → readiness → prenota → live", async () => {
    const fx = await seedClubWithTwoLocations();
    const layout = await createGlobalLayout("Sala", buildDocWithOperationalTable({ w: 800, h: 600 }));

    // 1) Assegna → materializza (nessuna serata aperta ancora: assign consentito).
    expect(
      (
        await adminAssignment.assignLayoutToLocation({
          clubSlug: fx.clubSlug,
          locationId: fx.locationAId,
          layoutId: layout.id,
        })
      ).ok
    ).toBe(true);

    // 2) Il tavolo del template è materializzato e collegato 1:1 (floorplan + object).
    const vt = sqliteDb
      .prepare(
        `SELECT id, floorplan_id AS fp, floorplan_object_id AS fo
         FROM venue_tables WHERE tenant_id = ? AND location_id = ?`
      )
      .all(fx.tenantId, fx.locationAId) as Array<{ id: string; fp: string | null; fo: string | null }>;
    expect(vt.length).toBe(1);
    expect(vt[0]!.fp).not.toBeNull();
    expect(vt[0]!.fo).not.toBeNull();
    const venueTableId = vt[0]!.id;

    // 3) Readiness mappa: attiva (1 tavolo 1:1, nessun orfano).
    const readiness = await getFloorplanMapReadinessForLocation(fx.tenantId, fx.locationAId);
    expect(readiness.mapEnabled).toBe(true);
    expect(readiness.tableObjectCount).toBe(1);
    expect(readiness.linkedPairsCount).toBe(1);

    // 4) Serata aperta + prenotazione sul tavolo → riga live riconciliata.
    const now = new Date().toISOString();
    const eventId = crypto.randomUUID();
    await db.insert(schema.events).values({
      id: eventId,
      tenantId: fx.tenantId,
      formatId: null,
      locationId: fx.locationAId,
      name: "Serata",
      dateStart: now,
      dateEnd: now,
      status: "open",
      visibility: "PRIVATE",
      currency: "EUR",
      createdAt: now,
    });
    const created = await reservationsService.createReservation(
      fx.tenantId,
      { venueTableId, eventId, pax: 2 },
      "audit-actor-test"
    );
    expect(created.ok).toBe(true);

    // 5) La vista live vede il tavolo prenotato.
    const live = await liveTableService.getLiveStateForEvent(fx.tenantId, eventId);
    expect(live.ok).toBe(true);
    if (!live.ok) return;
    expect(live.liveRows.some((r) => r.venueTableId === venueTableId)).toBe(true);

    assertTenantCoherence(fx.tenantId);
  });
});
