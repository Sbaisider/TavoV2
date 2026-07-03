/**
 * Task 5.5 — `event_table_live` no-op write: skip UPDATE se i campi mutabili coincidono.
 */
import { describe, it, expect, beforeAll, vi, afterEach } from "vitest";
import * as liveTableService from "@/services/live-table.service";
import * as reservationsService from "@/services/reservations.service";
import * as eventTableLiveRepo from "@/repos/event-table-live.repo";
import { LIVE_TABLE_STALE_WRITE_CODE } from "@/lib/optimistic-write-codes";
import { seedTenantLocationsOpenEventAndVenueTables } from "./reservations-domain.fixtures";

describe("Task 5.5 — live table no-op write (integration)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup integration clone.");
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("Caso 1: PATCH con stessi dati → noOp, updatedAt invariato", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      guestName: "NoOp",
      pax: 5,
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const b0 = await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, fx.venueTableAId);
    expect(b0).not.toBeNull();
    const t0 = b0!.updatedAt;

    const r1 = await liveTableService.updateLiveState(fx.tenantId, fx.eventOpenId, fx.venueTableAId, {
      expectedUpdatedAt: t0,
      peopleCount: 5,
    });
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    expect(r1.noOp).toBe(true);

    const after = await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, fx.venueTableAId);
    expect(after?.peopleCount).toBe(5);
    expect(after?.updatedAt).toBe(t0);
  });

  it("Caso 2: PATCH con modifica reale → updatedAt cambia", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      pax: 3,
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const b0 = await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, fx.venueTableAId);
    expect(b0).not.toBeNull();
    const t0 = b0!.updatedAt;

    const r1 = await liveTableService.updateLiveState(fx.tenantId, fx.eventOpenId, fx.venueTableAId, {
      expectedUpdatedAt: t0,
      peopleCount: 7,
    });
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    expect(r1.noOp).toBeFalsy();

    const after = await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, fx.venueTableAId);
    expect(after?.peopleCount).toBe(7);
    expect(after?.updatedAt).not.toBe(t0);
  });

  it("Caso 3: PATCH con expectedUpdatedAt vecchio → LIVE_TABLE_STALE_WRITE", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      pax: 1,
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const live = await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, fx.venueTableAId);
    expect(live).not.toBeNull();

    const bad = await liveTableService.updateLiveState(fx.tenantId, fx.eventOpenId, fx.venueTableAId, {
      expectedUpdatedAt: "2000-01-01T00:00:00.000Z",
      peopleCount: 9,
    });
    expect(bad.ok).toBe(false);
    if (bad.ok) return;
    expect(bad.code).toBe(LIVE_TABLE_STALE_WRITE_CODE);
    expect(bad.currentUpdatedAt).toBe(live!.updatedAt);

    const after = await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, fx.venueTableAId);
    expect(after?.peopleCount).not.toBe(9);
  });

  it("debug: no-op log quando si salta la write", async () => {
    const debugSpy = vi.spyOn(console, "debug").mockImplementation(() => {});
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      pax: 2,
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const b0 = await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, fx.venueTableAId);
    await liveTableService.updateLiveState(fx.tenantId, fx.eventOpenId, fx.venueTableAId, {
      expectedUpdatedAt: b0!.updatedAt,
      peopleCount: b0!.peopleCount,
    });

    expect(debugSpy.mock.calls.some((c) => c[0] === "event_table_live no-op write skipped")).toBe(true);
  });
});
