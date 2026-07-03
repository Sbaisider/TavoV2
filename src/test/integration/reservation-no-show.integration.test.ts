/**
 * NO_SHOW (mancata presentazione) end-to-end sul DB reale: la transizione rilascia il tavolo,
 * azzera lo stato live, resta terminale, e l'analytics di serata la conta separata dalle attive.
 */

import { describe, it, expect, beforeAll } from "vitest";
import * as reservationsService from "@/services/reservations.service";
import * as liveTableService from "@/services/live-table.service";
import { getEventAnalytics } from "@/services/event-analytics.service";
import { RESERVATION_STATUS_TRANSITION_INVALID_CODE } from "@/services/reservation-status-machine";
import {
  seedTenantLocationsOpenEventAndVenueTables,
  setReservationStatus,
} from "./reservations-domain.fixtures";
import * as tableReservationsRepo from "@/repos/table-reservations.repo";

describe("NO_SHOW reservation lifecycle (integration)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  it("RESERVED → NO_SHOW: rilascia il tavolo, live FREE, stato NO_SHOW, matter non operativo", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();

    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      guestName: "NoShow",
      pax: 3,
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const noShow = await reservationsService.transitionReservationStatus(
      fx.tenantId,
      created.reservation.id,
      "NO_SHOW",
      created.reservation.updatedAt,
      "audit-actor-test"
    );
    expect(noShow.ok).toBe(true);
    if (!noShow.ok) return;

    expect(noShow.reservation.status).toBe("NO_SHOW");
    expect(noShow.reservation.operationalMatter).toBe("CANCELLED");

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

    // Tavolo libero: una nuova prenotazione operativa è ammessa.
    const next = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      pax: 2,
    }, "audit-actor-test");
    expect(next.ok).toBe(true);
  });

  it("SEATED → NO_SHOW consentito", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();

    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      pax: 2,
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

    const noShow = await reservationsService.transitionReservationStatus(
      fx.tenantId,
      created.reservation.id,
      "NO_SHOW",
      seated.reservation.updatedAt,
      "audit-actor-test"
    );
    expect(noShow.ok).toBe(true);
    if (!noShow.ok) return;
    expect(noShow.reservation.status).toBe("NO_SHOW");
  });

  it("NO_SHOW è terminale: → SEATED rifiutato", async () => {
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
      "NO_SHOW",
      created.reservation.updatedAt,
      "audit-actor-test"
    );

    const after = await tableReservationsRepo.getByIdAndTenantId(created.reservation.id, fx.tenantId);
    expect(after?.status).toBe("NO_SHOW");
    if (!after) return;

    const back = await reservationsService.transitionReservationStatus(
      fx.tenantId,
      created.reservation.id,
      "SEATED",
      after.updatedAt,
      "audit-actor-test"
    );
    expect(back.ok).toBe(false);
    if (back.ok) return;
    expect(back.code).toBe(RESERVATION_STATUS_TRANSITION_INVALID_CODE);
  });

  it("analytics: NO_SHOW contata in noShow, esclusa dalle attive", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();

    const active = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      pax: 4,
    }, "audit-actor-test");
    expect(active.ok).toBe(true);
    const ns = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableA2Id,
      eventId: fx.eventOpenId,
      pax: 2,
    }, "audit-actor-test");
    expect(ns.ok).toBe(true);
    if (!ns.ok) return;
    // Forza lo stato no-show direttamente (la transizione richiede il token; qui interessa solo l'aggregato).
    await setReservationStatus(ns.reservation.id, "NO_SHOW");

    const a = await getEventAnalytics(fx.tenantId, fx.eventOpenId);
    expect(a.reservations.total).toBe(2);
    expect(a.reservations.active).toBe(1);
    expect(a.reservations.noShow).toBe(1);
    expect(a.reservations.cancelled).toBe(0);
    expect(a.reservations.paxActive).toBe(4);
  });
});
