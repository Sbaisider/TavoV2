/**
 * Step 7 — At most one operational hold per (eventId, venueTableId).
 * Uses real DB + services; conflict uses enrichment + venueTableIdHeldByOperationalReservation only.
 */

import { describe, it, expect, beforeAll } from "vitest";
import * as reservationsService from "@/services/reservations.service";
import { VENUE_TABLE_ALREADY_HELD_CODE } from "@/services/club-tables-audit.service";
import {
  seedTenantLocationsOpenEventAndVenueTables,
  moveVenueTableToLocation,
  insertClosedEventOnLocation,
  insertRawReservation,
  setReservationStatus,
  deleteReservationById,
} from "./reservations-domain.fixtures";

describe("Step 7 — operational hold conflict (integration)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Run via pnpm run test:integration (vitest-setup clones data/sqlite.db).");
    }
  });

  it("Test 1 — second create on same event + table → VENUE_TABLE_ALREADY_HELD", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();

    const first = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      pax: 1,
    }, "audit-actor-test");
    expect(first.ok).toBe(true);

    const second = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      pax: 2,
    }, "audit-actor-test");
    expect(second.ok).toBe(false);
    if (second.ok) return;
    expect(second.code).toBe(VENUE_TABLE_ALREADY_HELD_CODE);
    expect(second.message).toContain(fx.eventOpenId);
    expect(second.message).toContain(fx.venueTableAId);
  });

  it("Test 2 — CANCELLED releases hold; second create allowed", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();

    const first = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      pax: 1,
    }, "audit-actor-test");
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    await setReservationStatus(first.reservation.id, "CANCELLED");

    const second = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      pax: 2,
    }, "audit-actor-test");
    expect(second.ok).toBe(true);
  });

  it("Test 3 — HISTORICAL does not block hold check; new create after cleanup + restore", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();

    const first = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      pax: 1,
    }, "audit-actor-test");
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    await moveVenueTableToLocation(fx.venueTableAId, fx.locationBId);

    const conflictWhileHistorical = await reservationsService.findOperationalVenueTableHoldConflict({
      tenantId: fx.tenantId,
      eventId: fx.eventOpenId,
      venueTableId: fx.venueTableAId,
    });
    expect(conflictWhileHistorical.conflict).toBe(false);

    await deleteReservationById(first.reservation.id);
    await moveVenueTableToLocation(fx.venueTableAId, fx.locationAId);

    const second = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      pax: 2,
    }, "audit-actor-test");
    expect(second.ok).toBe(true);
  });

  it("Test 4 — different tables same event OK; different event same table OK", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();

    const onA = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      pax: 1,
    }, "audit-actor-test");
    const onB = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableA2Id,
      eventId: fx.eventOpenId,
      pax: 1,
    }, "audit-actor-test");
    expect(onA.ok).toBe(true);
    expect(onB.ok).toBe(true);

    const fx2 = await seedTenantLocationsOpenEventAndVenueTables();
    const closedEventId = await insertClosedEventOnLocation({
      tenantId: fx2.tenantId,
      locationId: fx2.locationAId,
    });
    await insertRawReservation({
      tenantId: fx2.tenantId,
      eventId: closedEventId,
      venueTableId: fx2.venueTableAId,
      status: "RESERVED",
    });

    const onOpenOtherEvent = await reservationsService.createReservation(fx2.tenantId, {
      venueTableId: fx2.venueTableAId,
      eventId: fx2.eventOpenId,
      pax: 1,
    }, "audit-actor-test");
    expect(onOpenOtherEvent.ok).toBe(true);
  });
});
