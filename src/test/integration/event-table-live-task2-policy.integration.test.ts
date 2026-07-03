/**
 * Task 2/3/4 — `event_table_live` policy, bootstrap, enforcement smoke (real SQLite + services).
 * Bootstrap: compensazione applicativa — policy §H. Legacy senza live row: §I.
 * Mapping test ↔ garanzie: policy §K.
 */

import { describe, it, expect, beforeAll, vi } from "vitest";
import { db } from "@/db";
import * as schema from "@/db/schema";
import * as liveTableService from "@/services/live-table.service";
import * as reservationsService from "@/services/reservations.service";
import * as eventTableLiveRepo from "@/repos/event-table-live.repo";
import * as eventTableLiveWrites from "@/repos/event-table-live-writes.internal";
import * as venueTablesRepo from "@/repos/venue-tables.repo";
import {
  seedTenantLocationsOpenEventAndVenueTables,
  moveVenueTableToLocation,
} from "./reservations-domain.fixtures";

async function insertOrphanLiveEventVenueTable(
  fx: Awaited<ReturnType<typeof seedTenantLocationsOpenEventAndVenueTables>>
): Promise<string> {
  const orphanId = crypto.randomUUID();
  const t = new Date().toISOString();
  await db.insert(schema.venueTables).values({
    id: orphanId,
    tenantId: fx.tenantId,
    locationId: fx.locationAId,
    floorplanId: null,
    floorplanObjectId: null,
    code: `L-ORPH-${orphanId.slice(0, 8)}`,
    name: "Orphan live_event",
    capacity: 4,
    zone: null,
    sortOrder: 999,
    isActive: true,
    tableKind: "live_event",
    createdForEventId: fx.eventOpenId,
    createdAt: t,
    updatedAt: t,
  });
  return orphanId;
}

describe("event_table_live — policy / Task 4 reliability (integration)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup integration clone.");
    }
  });

  it("canonical: updateLiveState mutates existing live row (post-reservation)", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      guestName: "Policy",
      pax: 2,
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const before = await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, fx.venueTableAId);
    expect(before).not.toBeNull();

    const upd = await liveTableService.updateLiveState(fx.tenantId, fx.eventOpenId, fx.venueTableAId, {
      expectedUpdatedAt: before!.updatedAt,
      peopleCount: 9,
    });
    expect(upd.ok).toBe(true);
    if (!upd.ok) return;

    const after = await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, fx.venueTableAId);
    expect(after?.peopleCount).toBe(9);
  });

  it("ALLOWED_EXCEPTION purge: drift row removed by purgeStaleEventTableLiveRowsForTenant", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      guestName: "Drift",
      pax: 1,
    }, "audit-actor-test");
    expect(created.ok).toBe(true);

    await moveVenueTableToLocation(fx.venueTableAId, fx.locationBId);

    const beforePurge = await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, fx.venueTableAId);
    expect(beforePurge).not.toBeNull();

    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const result = await liveTableService.purgeStaleEventTableLiveRowsForTenant(fx.tenantId);
    expect(result.deletedLocationDrift + result.deletedOrphanVenueReferences).toBeGreaterThan(0);

    const purgeLog = infoSpy.mock.calls
      .map((c) => c[0])
      .find((x): x is string => typeof x === "string" && x.includes("LIVE_EVENT_PURGE_EXECUTED"));
    expect(purgeLog).toBeDefined();
    const payload = JSON.parse(purgeLog!) as {
      code: string;
      tenantId: string;
      eventId: string;
      afterLiveRowCount: number;
      deletedCount: number;
      purgeVenueTableIds: string[];
    };
    expect(payload.code).toBe("LIVE_EVENT_PURGE_EXECUTED");
    expect(payload.tenantId).toBe(fx.tenantId);
    expect(payload.eventId).toBe(fx.eventOpenId);
    expect(payload.afterLiveRowCount).toBe(0);
    expect(payload.deletedCount).toBeGreaterThanOrEqual(1);
    expect(payload.purgeVenueTableIds).toContain(fx.venueTableAId);
    infoSpy.mockRestore();

    const afterPurge = await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, fx.venueTableAId);
    expect(afterPurge).toBeNull();
  });

  it("ALLOWED_EXCEPTION lifecycle: deleteAllLiveRowsForVenueTable clears rows for that table", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      guestName: "Del",
      pax: 1,
    }, "audit-actor-test");
    expect(created.ok).toBe(true);

    await liveTableService.deleteAllLiveRowsForVenueTable(fx.tenantId, fx.venueTableAId);

    const row = await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, fx.venueTableAId);
    expect(row).toBeNull();
  });

  it("public event-table-live repo is read-only (no write exports)", () => {
    const keys = Object.keys(eventTableLiveRepo).sort();
    expect(keys).toEqual(["getByEventAndVenueTable", "getById", "listByEventId"].sort());
  });

  it("Task 3: createLiveEventVenueTable creates event_table_live with expected defaults", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();

    const created = await liveTableService.createLiveEventVenueTable(fx.tenantId, fx.eventOpenId, {
      name: "Extra live_event table",
      capacity: 4,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const vtId = created.venueTable.id;
    const live = await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, vtId);
    expect(live).not.toBeNull();
    if (!live) return;
    expect(live.tenantId).toBe(fx.tenantId);
    expect(live.liveStatus).toBe("FREE");
    expect(live.peopleCount).toBe(0);
    expect(live.payersCount).toBe(0);
    expect(live.paymentSummary).toBeNull();
    expect(live.prName).toBeNull();
    expect(live.notes).toBeNull();
    expect(live.guestName).toBeNull();
    expect(live.mapCanvasX).toBeNull();
    expect(live.mapCanvasY).toBeNull();
    expect(live.mapCanvasW).toBeNull();
    expect(live.mapCanvasH).toBeNull();
    expect(live.mapCanvasRotation).toBe(0);
  });

  it("Task 3: createLiveEventVenueTable rolls back venue when live bootstrap fails (no extra live_event row)", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const beforeVenues = await venueTablesRepo.listLiveEventByCreatedForEventId(fx.tenantId, fx.eventOpenId);
    const spy = vi.spyOn(eventTableLiveWrites, "createVenueRow").mockRejectedValueOnce(new Error("simulated"));
    try {
      const result = await liveTableService.createLiveEventVenueTable(fx.tenantId, fx.eventOpenId, {
        name: "Should rollback",
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.code).toBe("LIVE_ROW_BOOTSTRAP_FAILED");
      }
    } finally {
      spy.mockRestore();
    }
    const afterVenues = await venueTablesRepo.listLiveEventByCreatedForEventId(fx.tenantId, fx.eventOpenId);
    expect(afterVenues.length).toBe(beforeVenues.length);
  });

  it("Task 3: map-only PATCH succeeds for new live_event table (no LIVE_ROW_MISSING)", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const created = await liveTableService.createLiveEventVenueTable(fx.tenantId, fx.eventOpenId, {
      name: "Mappa only",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const vtId = created.venueTable.id;
    const liveBeforeMap = await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, vtId);
    expect(liveBeforeMap).not.toBeNull();
    const map = await liveTableService.updateLiveState(fx.tenantId, fx.eventOpenId, vtId, {
      expectedUpdatedAt: liveBeforeMap!.updatedAt,
      mapCanvasX: 10,
      mapCanvasY: 20,
      mapCanvasW: 100,
      mapCanvasH: 80,
      mapCanvasRotation: 0,
    });
    expect(map.ok).toBe(true);
    if (!map.ok) return;
    expect(map.row.mapCanvasX).toBe(10);
  });

  it("Task 4: LIVE_ROW_MISSING — tavolo sede senza riga live, solo geometria: DB invariato", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const before = await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, fx.venueTableA2Id);
    expect(before).toBeNull();

    const res = await liveTableService.updateLiveState(fx.tenantId, fx.eventOpenId, fx.venueTableA2Id, {
      mapCanvasX: 1,
      mapCanvasY: 2,
      mapCanvasW: 3,
      mapCanvasH: 4,
    });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.code).toBe("LIVE_ROW_MISSING");

    const after = await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, fx.venueTableA2Id);
    expect(after).toBeNull();
  });

  it("Task 4: purgeStale idempotent — seconda esecuzione su stesso tenant non rimuove altre righe coerenti", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      guestName: "Idem",
      pax: 1,
    }, "audit-actor-test");
    await moveVenueTableToLocation(fx.venueTableAId, fx.locationBId);

    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const first = await liveTableService.purgeStaleEventTableLiveRowsForTenant(fx.tenantId);
    expect(first.deletedLocationDrift + first.deletedOrphanVenueReferences).toBeGreaterThan(0);
    expect(await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, fx.venueTableAId)).toBeNull();

    const firstPurgeLogs = infoSpy.mock.calls.filter(
      (c) => typeof c[0] === "string" && (c[0] as string).includes("LIVE_EVENT_PURGE_EXECUTED")
    ).length;
    expect(firstPurgeLogs).toBeGreaterThanOrEqual(1);

    infoSpy.mockClear();
    const second = await liveTableService.purgeStaleEventTableLiveRowsForTenant(fx.tenantId);
    expect(second.deletedLocationDrift + second.deletedOrphanVenueReferences).toBe(0);
    const secondPurgeLogs = infoSpy.mock.calls.filter(
      (c) => typeof c[0] === "string" && (c[0] as string).includes("LIVE_EVENT_PURGE_EXECUTED")
    ).length;
    expect(secondPurgeLogs).toBe(0);
    infoSpy.mockRestore();
  });

  it("Purge observability: orphanVenueTableIdsBefore include venue live_event senza riga; venue orfano resta", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const orphanVenueId = await insertOrphanLiveEventVenueTable(fx);
    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      guestName: "Purge obs orphan",
      pax: 1,
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    await moveVenueTableToLocation(fx.venueTableAId, fx.locationBId);

    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    await liveTableService.purgeStaleEventTableLiveRowsForTenant(fx.tenantId);
    const line = infoSpy.mock.calls
      .map((c) => c[0])
      .find((x): x is string => typeof x === "string" && x.includes("LIVE_EVENT_PURGE_EXECUTED"));
    expect(line).toBeDefined();
    const p = JSON.parse(line!) as { orphanVenueTableIdsBefore: string[] };
    expect(p.orphanVenueTableIdsBefore).toContain(orphanVenueId);
    infoSpy.mockRestore();

    const orphansAfter = await liveTableService.detectOrphanLiveEventTables(fx.tenantId, fx.eventOpenId);
    expect(orphansAfter.some((o) => o.id === orphanVenueId)).toBe(true);
  });

  it("Task 4: updateLiveState idempotente — due PATCH stesso peopleCount, DB coerente", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      guestName: "Idem2",
      pax: 3,
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const b0 = await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, fx.venueTableAId);
    expect(b0).not.toBeNull();
    const r1 = await liveTableService.updateLiveState(fx.tenantId, fx.eventOpenId, fx.venueTableAId, {
      expectedUpdatedAt: b0!.updatedAt,
      peopleCount: 5,
    });
    const b1 = await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, fx.venueTableAId);
    expect(b1).not.toBeNull();
    const r2 = await liveTableService.updateLiveState(fx.tenantId, fx.eventOpenId, fx.venueTableAId, {
      expectedUpdatedAt: b1!.updatedAt,
      peopleCount: 5,
    });
    expect(r1.ok && r2.ok).toBe(true);
    if (r1.ok) expect(r1.noOp).toBeFalsy();
    if (r2.ok) expect(r2.noOp).toBe(true);
    const row = await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, fx.venueTableAId);
    expect(row?.peopleCount).toBe(5);
    expect(row?.updatedAt).toBe(b1!.updatedAt);
  });

  it("Task 4 / 4B.1: compensazione fallita — venue resta senza live row; log strutturato orfano", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const beforeCount = (await venueTablesRepo.listLiveEventByCreatedForEventId(fx.tenantId, fx.eventOpenId))
      .length;

    const spyCreate = vi.spyOn(eventTableLiveWrites, "createVenueRow").mockRejectedValueOnce(new Error("sim"));
    const spyRemove = vi.spyOn(venueTablesRepo, "removeById").mockRejectedValueOnce(new Error("sim remove"));
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    let result: Awaited<ReturnType<typeof liveTableService.createLiveEventVenueTable>>;
    try {
      result = await liveTableService.createLiveEventVenueTable(fx.tenantId, fx.eventOpenId, {
        name: "Double fail",
      });
    } finally {
      spyCreate.mockRestore();
      spyRemove.mockRestore();
    }

    expect(result!.ok).toBe(false);
    if (result!.ok) return;
    expect(result!.code).toBe("LIVE_ROW_BOOTSTRAP_FAILED");

    const jsonLog = errSpy.mock.calls
      .map((c) => c[0])
      .find((x): x is string => typeof x === "string" && x.includes("LIVE_EVENT_VENUE_WITHOUT_LIVE_ROW"));
    expect(jsonLog).toBeDefined();
    const payload = JSON.parse(jsonLog!) as { context: string; orphanVenueTableIds: string[] };
    expect(payload.context).toBe("createLiveEventVenueTable.LIVE_ROW_BOOTSTRAP_FAILED_venue_stuck");
    expect(payload.orphanVenueTableIds.length).toBeGreaterThanOrEqual(1);
    errSpy.mockRestore();

    const afterLiveEvents = await venueTablesRepo.listLiveEventByCreatedForEventId(fx.tenantId, fx.eventOpenId);
    expect(afterLiveEvents.length).toBe(beforeCount + 1);
    const orphan = afterLiveEvents.find((v) => v.name === "Double fail");
    expect(orphan).toBeDefined();
    const live = await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, orphan!.id);
    expect(live).toBeNull();
  });

  it("Task 4: deleteAllLiveRowsForVenueTable idempotente — seconda chiamata, ancora zero righe", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      guestName: "Zap",
      pax: 1,
    }, "audit-actor-test");
    await liveTableService.deleteAllLiveRowsForVenueTable(fx.tenantId, fx.venueTableAId);
    await liveTableService.deleteAllLiveRowsForVenueTable(fx.tenantId, fx.venueTableAId);
    expect(await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, fx.venueTableAId)).toBeNull();
  });

  it("Task 4B.1: detectOrphanLiveEventTables trova venue live_event senza event_table_live", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const orphanId = await insertOrphanLiveEventVenueTable(fx);
    const orphans = await liveTableService.detectOrphanLiveEventTables(fx.tenantId, fx.eventOpenId);
    expect(orphans.some((o) => o.id === orphanId)).toBe(true);
    expect(await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, orphanId)).toBeNull();
  });

  it("Task 4B.1: reconcileLiveRowForReservation — log strutturato se ci sono orfani; nessuna riga live per l’orfano", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const orphanId = await insertOrphanLiveEventVenueTable(fx);

    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      guestName: "Reconcile orphan probe",
      pax: 1,
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    await liveTableService.reconcileLiveRowForReservation(fx.tenantId, created.reservation);
    const jsonLog = errSpy.mock.calls
      .map((c) => c[0])
      .find((x): x is string => typeof x === "string" && x.includes("LIVE_EVENT_VENUE_WITHOUT_LIVE_ROW"));
    expect(jsonLog).toBeDefined();
    const payload = JSON.parse(jsonLog!) as { orphanVenueTableIds: string[] };
    expect(payload.orphanVenueTableIds).toContain(orphanId);

    expect(await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, orphanId)).toBeNull();
    errSpy.mockRestore();
  });

  it("Task 4B.1: updateLiveState — log strutturato prima dell’upsert implicito; poi riga live presente (comportamento invariato)", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const orphanId = await insertOrphanLiveEventVenueTable(fx);

    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const upd = await liveTableService.updateLiveState(fx.tenantId, fx.eventOpenId, orphanId, {
      peopleCount: 2,
    });

    expect(upd.ok).toBe(true);
    const jsonLog = errSpy.mock.calls
      .map((c) => c[0])
      .find((x): x is string => typeof x === "string" && x.includes("LIVE_EVENT_VENUE_WITHOUT_LIVE_ROW"));
    expect(jsonLog).toBeDefined();
    const payload = JSON.parse(jsonLog!) as { orphanVenueTableIds: string[]; context: string };
    expect(payload.orphanVenueTableIds).toEqual([orphanId]);
    expect(payload.context).toBe("updateLiveState.before_implicit_upsert");

    const live = await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, orphanId);
    expect(live).not.toBeNull();
    expect(live!.peopleCount).toBe(2);
    errSpy.mockRestore();
  });

  it("§L legacy remediation: repair orphan eligibile + log + report", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const orphanId = await insertOrphanLiveEventVenueTable(fx);

    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const report = await liveTableService.remediateLegacyOrphanLiveEventTables(fx.tenantId, fx.eventOpenId);
    expect(report.scanned).toBe(1);
    expect(report.eligible).toBe(1);
    expect(report.repaired).toBe(1);
    expect(report.skipped).toBe(0);

    const repairedLog = infoSpy.mock.calls
      .map((c) => c[0])
      .find((x): x is string => typeof x === "string" && x.includes("LIVE_EVENT_LEGACY_ORPHAN_REPAIRED"));
    expect(repairedLog).toBeDefined();
    const p = JSON.parse(repairedLog!) as { venueTableId: string; eventId: string };
    expect(p.venueTableId).toBe(orphanId);
    expect(p.eventId).toBe(fx.eventOpenId);

    const completed = infoSpy.mock.calls
      .map((c) => c[0])
      .find((x): x is string => typeof x === "string" && x.includes("LIVE_EVENT_LEGACY_REMEDIATION_COMPLETED"));
    expect(completed).toBeDefined();
    expect(JSON.parse(completed!).repaired).toBe(1);

    expect(await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, orphanId)).not.toBeNull();

    infoSpy.mockRestore();
    warnSpy.mockRestore();
  });

  it("§L legacy remediation: skip EVENT_TENANT_MISMATCH (FK impedisce evento inesistente)", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const otherTenantId = crypto.randomUUID();
    const otherLocId = crypto.randomUUID();
    const otherEventId = crypto.randomUUID();
    const vid = crypto.randomUUID();
    const t = new Date().toISOString();

    await db.insert(schema.tenants).values({
      id: otherTenantId,
      name: "Other tenant",
      slug: `o-${otherTenantId.replace(/-/g, "").slice(0, 12)}`,
      type: "club",
      status: "active",
      plan: "test",
      createdAt: t,
    });
    await db.insert(schema.locations).values({
      id: otherLocId,
      tenantId: otherTenantId,
      name: "Other loc",
      slug: `ol-${otherTenantId.slice(0, 8)}`,
      timezone: "Europe/Rome",
      isActive: true,
      createdAt: t,
      updatedAt: t,
    });
    await db.insert(schema.events).values({
      id: otherEventId,
      tenantId: otherTenantId,
      formatId: null,
      locationId: otherLocId,
      name: "Other serata",
      dateStart: t,
      dateEnd: t,
      status: "scheduled",
      visibility: "PRIVATE",
      currency: "EUR",
      createdAt: t,
    });

    await db.insert(schema.venueTables).values({
      id: vid,
      tenantId: fx.tenantId,
      locationId: fx.locationAId,
      floorplanId: null,
      floorplanObjectId: null,
      code: `TX-${vid.slice(0, 6)}`,
      name: "Cross-tenant ref",
      capacity: 2,
      zone: null,
      sortOrder: 1000,
      isActive: true,
      tableKind: "live_event",
      createdForEventId: otherEventId,
      createdAt: t,
      updatedAt: t,
    });

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const report = await liveTableService.remediateLegacyOrphanLiveEventTables(fx.tenantId, otherEventId);
    expect(report.scanned).toBe(1);
    expect(report.repaired).toBe(0);
    expect(report.skipped).toBe(1);
    expect(report.eligible).toBe(0);

    const skipLog = warnSpy.mock.calls
      .map((c) => c[0])
      .find((x): x is string => typeof x === "string" && x.includes("LIVE_EVENT_LEGACY_ORPHAN_SKIPPED"));
    expect(skipLog).toBeDefined();
    expect(JSON.parse(skipLog!).reason).toBe("EVENT_TENANT_MISMATCH");

    expect(await eventTableLiveRepo.getByEventAndVenueTable(otherEventId, vid)).toBeNull();
    warnSpy.mockRestore();
    infoSpy.mockRestore();
  });

  it("§L legacy remediation: skip LOCATION_MISMATCH", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const vid = crypto.randomUUID();
    const t = new Date().toISOString();
    await db.insert(schema.venueTables).values({
      id: vid,
      tenantId: fx.tenantId,
      locationId: fx.locationBId,
      floorplanId: null,
      floorplanObjectId: null,
      code: `LM-${vid.slice(0, 6)}`,
      name: "Wrong loc",
      capacity: 2,
      zone: null,
      sortOrder: 1001,
      isActive: true,
      tableKind: "live_event",
      createdForEventId: fx.eventOpenId,
      createdAt: t,
      updatedAt: t,
    });

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const report = await liveTableService.remediateLegacyOrphanLiveEventTables(fx.tenantId, fx.eventOpenId);
    expect(report.scanned).toBe(1);
    expect(report.repaired).toBe(0);
    expect(report.skipped).toBe(1);

    const skipLog = warnSpy.mock.calls
      .map((c) => c[0])
      .find((x): x is string => typeof x === "string" && x.includes("LIVE_EVENT_LEGACY_ORPHAN_SKIPPED"));
    expect(JSON.parse(skipLog!).reason).toBe("LOCATION_MISMATCH");

    expect(await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, vid)).toBeNull();
    warnSpy.mockRestore();
    infoSpy.mockRestore();
  });

  it("§L legacy remediation: idempotenza (seconda run)", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    await insertOrphanLiveEventVenueTable(fx);

    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r1 = await liveTableService.remediateLegacyOrphanLiveEventTables(fx.tenantId, fx.eventOpenId);
    expect(r1.repaired).toBe(1);

    infoSpy.mockClear();
    warnSpy.mockClear();

    const r2 = await liveTableService.remediateLegacyOrphanLiveEventTables(fx.tenantId, fx.eventOpenId);
    expect(r2.scanned).toBe(0);
    expect(r2.repaired).toBe(0);
    expect(r2.eligible).toBe(0);
    expect(r2.skipped).toBe(0);

    const repairedSecond = infoSpy.mock.calls.filter(
      (c) => typeof c[0] === "string" && (c[0] as string).includes("LIVE_EVENT_LEGACY_ORPHAN_REPAIRED")
    ).length;
    expect(repairedSecond).toBe(0);

    infoSpy.mockRestore();
    warnSpy.mockRestore();
  });

  it("§L legacy remediation: batch misto tenant-wide", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const goodId = await insertOrphanLiveEventVenueTable(fx);
    const otherTenantId = crypto.randomUUID();
    const otherLocId = crypto.randomUUID();
    const otherEventId = crypto.randomUUID();
    const badVid = crypto.randomUUID();
    const t = new Date().toISOString();

    await db.insert(schema.tenants).values({
      id: otherTenantId,
      name: "Other2",
      slug: `o2-${otherTenantId.replace(/-/g, "").slice(0, 12)}`,
      type: "club",
      status: "active",
      plan: "test",
      createdAt: t,
    });
    await db.insert(schema.locations).values({
      id: otherLocId,
      tenantId: otherTenantId,
      name: "L2",
      slug: `l2-${otherTenantId.slice(0, 8)}`,
      timezone: "Europe/Rome",
      isActive: true,
      createdAt: t,
      updatedAt: t,
    });
    await db.insert(schema.events).values({
      id: otherEventId,
      tenantId: otherTenantId,
      formatId: null,
      locationId: otherLocId,
      name: "E2",
      dateStart: t,
      dateEnd: t,
      status: "scheduled",
      visibility: "PRIVATE",
      currency: "EUR",
      createdAt: t,
    });

    await db.insert(schema.venueTables).values({
      id: badVid,
      tenantId: fx.tenantId,
      locationId: fx.locationAId,
      floorplanId: null,
      floorplanObjectId: null,
      code: `BAD-${badVid.slice(0, 4)}`,
      name: "Tenant mismatch",
      capacity: 2,
      zone: null,
      sortOrder: 1002,
      isActive: true,
      tableKind: "live_event",
      createdForEventId: otherEventId,
      createdAt: t,
      updatedAt: t,
    });

    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const report = await liveTableService.remediateLegacyOrphanLiveEventTables(fx.tenantId);
    expect(report.scanned).toBe(2);
    expect(report.eligible).toBe(1);
    expect(report.repaired).toBe(1);
    expect(report.skipped).toBe(1);

    expect(await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, goodId)).not.toBeNull();
    expect(await eventTableLiveRepo.getByEventAndVenueTable(otherEventId, badVid)).toBeNull();

    const sum = infoSpy.mock.calls
      .map((c) => c[0])
      .find((x): x is string => typeof x === "string" && x.includes("LIVE_EVENT_LEGACY_REMEDIATION_COMPLETED"));
    expect(sum).toBeDefined();
    expect(JSON.parse(sum!).eventId).toBeNull();

    infoSpy.mockRestore();
    warnSpy.mockRestore();
  });
});
