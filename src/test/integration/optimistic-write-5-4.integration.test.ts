/**
 * Task 5.4 — optimistic `expectedUpdatedAt` on `updateReservation`, `transitionReservationStatus`, `updateLiveState`.
 */
import { describe, it, expect, beforeAll } from "vitest";
import * as reservationsService from "@/services/reservations.service";
import type { UpdateReservationPatchDetailKey } from "@/services/reservations.service";
import * as liveTableService from "@/services/live-table.service";
import * as tableReservationsRepo from "@/repos/table-reservations.repo";
import * as eventTableLiveRepo from "@/repos/event-table-live.repo";
import {
  RESERVATION_STALE_WRITE_CODE,
  RESERVATION_EXPECTED_UPDATED_AT_REQUIRED_CODE,
  LIVE_TABLE_STALE_WRITE_CODE,
  LIVE_TABLE_EXPECTED_UPDATED_AT_REQUIRED_CODE,
} from "@/lib/optimistic-write-codes";
import { seedTenantLocationsOpenEventAndVenueTables } from "./reservations-domain.fixtures";

function detailKeySet(...keys: UpdateReservationPatchDetailKey[]) {
  return new Set(keys);
}

describe("Task 5.4 — optimistic writes (integration)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup integration clone.");
    }
  });

  it("reservation: expectedUpdatedAt corretto → successo", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      guestName: "A",
      pax: 2,
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const row = await tableReservationsRepo.getByIdAndTenantId(created.reservation.id, fx.tenantId);
    expect(row).toBeDefined();
    if (!row) return;

    const upd = await reservationsService.updateReservation(fx.tenantId, created.reservation.id, {
      venueTableId: fx.venueTableAId,
      expectedUpdatedAt: row.updatedAt,
      detailKeys: detailKeySet("guestName"),
      details: { guestName: "B" },
    });
    expect(upd.ok).toBe(true);
    if (!upd.ok) return;
    expect(upd.reservation.guestName).toBe("B");
  });

  it("reservation: expectedUpdatedAt stale → RESERVATION_STALE_WRITE + currentUpdatedAt", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      guestName: "A",
      pax: 1,
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const fresh = await tableReservationsRepo.getByIdAndTenantId(created.reservation.id, fx.tenantId);
    expect(fresh).toBeDefined();
    if (!fresh) return;

    const stale = await reservationsService.updateReservation(fx.tenantId, created.reservation.id, {
      venueTableId: fx.venueTableAId,
      expectedUpdatedAt: "2000-01-01T00:00:00.000Z",
      detailKeys: detailKeySet("guestName"),
      details: { guestName: "Z" },
    });
    expect(stale.ok).toBe(false);
    if (stale.ok) return;
    expect(stale.code).toBe(RESERVATION_STALE_WRITE_CODE);
    expect(stale.currentUpdatedAt).toBe(fresh.updatedAt);

    const after = await tableReservationsRepo.getByIdAndTenantId(created.reservation.id, fx.tenantId);
    expect(after?.guestName).toBe("A");
  });

  it("reservation: expectedUpdatedAt mancante/vuoto → RESERVATION_EXPECTED_UPDATED_AT_REQUIRED", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      pax: 1,
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const bad = await reservationsService.updateReservation(fx.tenantId, created.reservation.id, {
      venueTableId: fx.venueTableAId,
      expectedUpdatedAt: "  ",
      detailKeys: detailKeySet("notes"),
      details: { notes: "x" },
    });
    expect(bad.ok).toBe(false);
    if (bad.ok) return;
    expect(bad.code).toBe(RESERVATION_EXPECTED_UPDATED_AT_REQUIRED_CODE);
  });

  it("reservation: PATCH no-op (dettagli invariati) → successo senza bump updatedAt", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      guestName: "Same",
      pax: 2,
      notes: "N",
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const before = await tableReservationsRepo.getByIdAndTenantId(created.reservation.id, fx.tenantId);
    expect(before).toBeDefined();
    if (!before) return;

    const upd = await reservationsService.updateReservation(fx.tenantId, created.reservation.id, {
      venueTableId: fx.venueTableAId,
      expectedUpdatedAt: before.updatedAt,
      detailKeys: detailKeySet("guestName", "notes"),
      details: { guestName: "Same", notes: "N" },
    });
    expect(upd.ok).toBe(true);
    if (!upd.ok) return;

    const after = await tableReservationsRepo.getByIdAndTenantId(created.reservation.id, fx.tenantId);
    expect(after?.updatedAt).toBe(before.updatedAt);
  });

  it("live: expectedUpdatedAt corretto su riga esistente → successo", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      pax: 3,
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const live = await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, fx.venueTableAId);
    expect(live).not.toBeNull();

    const upd = await liveTableService.updateLiveState(fx.tenantId, fx.eventOpenId, fx.venueTableAId, {
      expectedUpdatedAt: live!.updatedAt,
      peopleCount: 7,
    });
    expect(upd.ok).toBe(true);
    if (!upd.ok) return;
    expect(upd.row.peopleCount).toBe(7);
  });

  it("live: expectedUpdatedAt stale → LIVE_TABLE_STALE_WRITE + currentUpdatedAt", async () => {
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
      peopleCount: 99,
    });
    expect(bad.ok).toBe(false);
    if (bad.ok) return;
    expect(bad.code).toBe(LIVE_TABLE_STALE_WRITE_CODE);
    expect(bad.currentUpdatedAt).toBe(live!.updatedAt);

    const after = await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, fx.venueTableAId);
    expect(after?.peopleCount).not.toBe(99);
  });

  it("live: riga esistente senza expectedUpdatedAt → LIVE_TABLE_EXPECTED_UPDATED_AT_REQUIRED", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      pax: 1,
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const res = await liveTableService.updateLiveState(fx.tenantId, fx.eventOpenId, fx.venueTableAId, {
      payersCount: 1,
    });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.code).toBe(LIVE_TABLE_EXPECTED_UPDATED_AT_REQUIRED_CODE);
  });

  it("live: solo geometria con token su riga esistente → successo (gating sync resta a livello route)", async () => {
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

    const map = await liveTableService.updateLiveState(fx.tenantId, fx.eventOpenId, fx.venueTableAId, {
      expectedUpdatedAt: live!.updatedAt,
      mapCanvasX: 5,
      mapCanvasY: 6,
      mapCanvasW: 40,
      mapCanvasH: 30,
      mapCanvasRotation: 0,
    });
    expect(map.ok).toBe(true);
    if (!map.ok) return;
    expect(map.row.mapCanvasX).toBe(5);
  });
});
