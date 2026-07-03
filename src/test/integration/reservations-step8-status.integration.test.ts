/**
 * Step 8 — reservation status state machine + live reconcile (real SQLite).
 *
 * Policy: only transitions in `reservation-status-machine` are allowed; hold is defined by
 * `venueTableIdHeldByOperationalReservation` on enriched rows, not by `status` alone.
 */

import { describe, it, expect, beforeAll } from "vitest";
import * as reservationsService from "@/services/reservations.service";
import * as liveTableService from "@/services/live-table.service";
import { VENUE_TABLE_ALREADY_HELD_CODE } from "@/services/club-tables-audit.service";
import {
  RESERVATION_STATUS_TRANSITION_INVALID_CODE,
} from "@/services/reservation-status-machine";
import {
  seedTenantLocationsOpenEventAndVenueTables,
  insertRawReservation,
} from "./reservations-domain.fixtures";
import * as tableReservationsRepo from "@/repos/table-reservations.repo";

describe("Step 8 — reservation status transitions (integration)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error(
        "Expected DATABASE_URL from vitest-setup (clone of data/sqlite.db → tavo-reservations-integration.db)."
      );
    }
  });

  it("Test 1 — RESERVED → SEATED: success, operational hold kept, live ACTIVE", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();

    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      guestName: "Step8",
      pax: 4,
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const seated = await reservationsService.transitionReservationStatus(
      fx.tenantId,
      created.reservation.id,
      "SEATED",
      created.reservation.updatedAt,
      "audit-actor-test"
    );
    expect(seated.ok).toBe(true);
    if (!seated.ok) return;

    expect(seated.reservation.status).toBe("SEATED");
    expect(seated.reservation.operationalMatter).toBe("ACTIVE");
    expect(
      reservationsService.getVenueTableIdsWithOperationalReservationHold([seated.reservation]).has(
        fx.venueTableAId
      )
    ).toBe(true);

    const live = await liveTableService.getLiveStateForEvent(fx.tenantId, fx.eventOpenId);
    expect(live.ok).toBe(true);
    if (!live.ok) return;
    const row = live.liveRows.find((r) => r.venueTableId === fx.venueTableAId);
    expect(row?.liveStatus).toBe("ACTIVE");
    expect(row?.peopleCount).toBe(4);
  });

  it("Test 2 — RESERVED → CANCELLED releases hold; new reservation on same table/event allowed", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();

    const first = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      pax: 2,
    }, "audit-actor-test");
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    const cancelled = await reservationsService.transitionReservationStatus(
      fx.tenantId,
      first.reservation.id,
      "CANCELLED",
      first.reservation.updatedAt,
      "audit-actor-test"
    );
    expect(cancelled.ok).toBe(true);
    if (!cancelled.ok) return;

    const listed = await reservationsService.listReservations(fx.tenantId, fx.eventOpenId);
    expect(listed.ok).toBe(true);
    if (!listed.ok) return;
    const holds = reservationsService.getVenueTableIdsWithOperationalReservationHold(
      listed.reservations
    );
    expect(holds.has(fx.venueTableAId)).toBe(false);

    const live = await liveTableService.getLiveStateForEvent(fx.tenantId, fx.eventOpenId);
    expect(live.ok).toBe(true);
    if (!live.ok) return;
    const row = live.liveRows.find((r) => r.venueTableId === fx.venueTableAId);
    expect(row?.liveStatus).toBe("FREE");

    const second = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      pax: 1,
    }, "audit-actor-test");
    expect(second.ok).toBe(true);
  });

  it("Test 3 — illegal transition from CANCELLED", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();

    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      pax: 1,
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    await reservationsService.transitionReservationStatus(
      fx.tenantId,
      created.reservation.id,
      "CANCELLED",
      created.reservation.updatedAt,
      "audit-actor-test"
    );

    const afterCancel = await tableReservationsRepo.getByIdAndTenantId(
      created.reservation.id,
      fx.tenantId
    );
    expect(afterCancel).toBeDefined();
    if (!afterCancel) return;

    const toSeated = await reservationsService.transitionReservationStatus(
      fx.tenantId,
      created.reservation.id,
      "SEATED",
      afterCancel.updatedAt,
      "audit-actor-test"
    );
    expect(toSeated.ok).toBe(false);
    if (toSeated.ok) return;
    expect(toSeated.code).toBe(RESERVATION_STATUS_TRANSITION_INVALID_CODE);

    const toReserved = await reservationsService.transitionReservationStatus(
      fx.tenantId,
      created.reservation.id,
      "RESERVED",
      afterCancel.updatedAt,
      "audit-actor-test"
    );
    expect(toReserved.ok).toBe(false);
    if (toReserved.ok) return;
    expect(toReserved.code).toBe(RESERVATION_STATUS_TRANSITION_INVALID_CODE);
  });

  it("Test 4 — transition with coexisting CANCELLED row on same table does not false-positive hold conflict", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();

    await insertRawReservation({
      tenantId: fx.tenantId,
      eventId: fx.eventOpenId,
      venueTableId: fx.venueTableAId,
      status: "CANCELLED",
    });

    const active = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      pax: 2,
    }, "audit-actor-test");
    expect(active.ok).toBe(true);
    if (!active.ok) return;

    const seated = await reservationsService.transitionReservationStatus(
      fx.tenantId,
      active.reservation.id,
      "SEATED",
      active.reservation.updatedAt,
      "audit-actor-test"
    );
    expect(seated.ok).toBe(true);
    if (!seated.ok) return;

    const dup = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      pax: 1,
    }, "audit-actor-test");
    expect(dup.ok).toBe(false);
    if (dup.ok) return;
    expect(dup.code).toBe(VENUE_TABLE_ALREADY_HELD_CODE);
  });
});
