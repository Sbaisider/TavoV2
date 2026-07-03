/**
 * Task 5.8 — Reconcile interno su `event_table_live`: niente bump `updated_at` se i campi
 * mutabili sono già allineati (`eventTableLiveWrites.update` + isLiveMutablePatchNoOp).
 */
import { describe, it, expect, beforeAll } from "vitest";
import * as liveTableService from "@/services/live-table.service";
import * as reservationsService from "@/services/reservations.service";
import * as eventTableLiveRepo from "@/repos/event-table-live.repo";
import * as tableReservationsRepo from "@/repos/table-reservations.repo";
import { seedTenantLocationsOpenEventAndVenueTables } from "./reservations-domain.fixtures";

describe("Task 5.8 — reconcile live internal (no useless bump)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup integration clone.");
    }
  });

  it("reconcileLiveRowForReservation ripetuto senza cambi prenotazione → updatedAt invariato", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      guestName: "ReconcileNoBump",
      pax: 3,
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const resRow = await tableReservationsRepo.getByIdAndTenantId(
      created.reservation.id,
      fx.tenantId
    );
    expect(resRow).not.toBeNull();
    if (!resRow) return;

    const ok1 = await liveTableService.reconcileLiveRowForReservation(fx.tenantId, resRow);
    expect(ok1).toBe(true);
    const live1 = await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, fx.venueTableAId);
    expect(live1).not.toBeNull();
    if (!live1) return;
    const t1 = live1.updatedAt;

    const ok2 = await liveTableService.reconcileLiveRowForReservation(fx.tenantId, resRow);
    expect(ok2).toBe(true);
    const live2 = await eventTableLiveRepo.getByEventAndVenueTable(fx.eventOpenId, fx.venueTableAId);
    expect(live2?.updatedAt).toBe(t1);
  });
});
