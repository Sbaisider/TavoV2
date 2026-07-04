/**
 * T1 — No-show automatico (sweep all'apertura serata). Verifica che le prenotazioni
 * RESERVED oltre la deadline (date_start + grace) diventino NO_SHOW, che le SEATED
 * NON vengano toccate, che prima della deadline / a serata non aperta non succeda nulla,
 * e che venga scritta una entry audit per ogni riga marcata.
 */

import { describe, it, expect, beforeAll } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, tableReservations } from "@/db/schema";
import * as reservationsService from "@/services/reservations.service";
import * as eventsRepo from "@/repos/events.repo";
import * as tableReservationsRepo from "@/repos/table-reservations.repo";
import { seedTenantLocationsOpenEventAndVenueTables } from "./reservations-domain.fixtures";

const HOURS = 60 * 60 * 1000;

describe("auto no-show sweep (integration)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  it("RESERVED scaduta → NO_SHOW; SEATED invariata; audit scritto", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const event = await eventsRepo.getById(fx.eventOpenId);
    expect(event).toBeTruthy();
    if (!event) return;

    const reserved = await reservationsService.createReservation(
      fx.tenantId,
      { venueTableId: fx.venueTableAId, eventId: fx.eventOpenId, guestName: "Tardivo", pax: 2 },
      null
    );
    expect(reserved.ok).toBe(true);
    if (!reserved.ok) return;

    const toSeat = await reservationsService.createReservation(
      fx.tenantId,
      { venueTableId: fx.venueTableA2Id, eventId: fx.eventOpenId, guestName: "Arrivato", pax: 2 },
      null
    );
    expect(toSeat.ok).toBe(true);
    if (!toSeat.ok) return;
    const seated = await reservationsService.transitionReservationStatus(
      fx.tenantId,
      toSeat.reservation.id,
      "SEATED",
      toSeat.reservation.updatedAt,
      null
    );
    expect(seated.ok).toBe(true);

    // now = date_start + 2h → oltre la grace di 90'
    const futureNow = new Date(Date.parse(event.dateStart) + 2 * HOURS).toISOString();
    const sweep = await reservationsService.autoNoShowOverdueReservations(fx.tenantId, event, {
      now: futureNow,
      actorUserId: null,
    });

    expect(sweep.swept).toBe(1);
    expect(sweep.reservationIds).toEqual([reserved.reservation.id]);

    const afterReserved = await tableReservationsRepo.getByIdAndTenantId(
      reserved.reservation.id,
      fx.tenantId
    );
    expect(afterReserved?.status).toBe("NO_SHOW");

    const afterSeated = await tableReservationsRepo.getByIdAndTenantId(
      toSeat.reservation.id,
      fx.tenantId
    );
    expect(afterSeated?.status).toBe("SEATED");

    const audits = await db
      .select()
      .from(auditLog)
      .where(
        and(
          eq(auditLog.action, "reservation.auto_no_show"),
          eq(auditLog.entityId, reserved.reservation.id)
        )
      );
    expect(audits.length).toBe(1);
  });

  it("creata DOPO la deadline (prenotazione a serata avviata) → NON diventa no-show", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const event = await eventsRepo.getById(fx.eventOpenId);
    if (!event) return;

    const reserved = await reservationsService.createReservation(
      fx.tenantId,
      { venueTableId: fx.venueTableAId, eventId: fx.eventOpenId, guestName: "Walk-in", pax: 2 },
      null
    );
    expect(reserved.ok).toBe(true);
    if (!reserved.ok) return;

    // Simula una prenotazione inserita a serata già avviata: created_at oltre la
    // deadline (date_start + grace). now della sweep ancora più avanti.
    const createdAfterDeadline = new Date(Date.parse(event.dateStart) + 2 * HOURS).toISOString();
    await db
      .update(tableReservations)
      .set({ createdAt: createdAfterDeadline })
      .where(eq(tableReservations.id, reserved.reservation.id));

    const sweepNow = new Date(Date.parse(event.dateStart) + 3 * HOURS).toISOString();
    const sweep = await reservationsService.autoNoShowOverdueReservations(fx.tenantId, event, {
      now: sweepNow,
    });
    expect(sweep.swept).toBe(0);

    const after = await tableReservationsRepo.getByIdAndTenantId(reserved.reservation.id, fx.tenantId);
    expect(after?.status).toBe("RESERVED");
  });

  it("prima della deadline → nessuna modifica", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const event = await eventsRepo.getById(fx.eventOpenId);
    if (!event) return;

    const reserved = await reservationsService.createReservation(
      fx.tenantId,
      { venueTableId: fx.venueTableAId, eventId: fx.eventOpenId, pax: 1 },
      null
    );
    expect(reserved.ok).toBe(true);
    if (!reserved.ok) return;

    // now = date_start + 10' → sotto la grace di 90'
    const earlyNow = new Date(Date.parse(event.dateStart) + 10 * 60 * 1000).toISOString();
    const sweep = await reservationsService.autoNoShowOverdueReservations(fx.tenantId, event, {
      now: earlyNow,
    });
    expect(sweep.swept).toBe(0);

    const after = await tableReservationsRepo.getByIdAndTenantId(reserved.reservation.id, fx.tenantId);
    expect(after?.status).toBe("RESERVED");
  });

  it("serata non aperta → nessuna modifica (guard di stato)", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const event = await eventsRepo.getById(fx.eventOpenId);
    if (!event) return;

    const reserved = await reservationsService.createReservation(
      fx.tenantId,
      { venueTableId: fx.venueTableAId, eventId: fx.eventOpenId, pax: 1 },
      null
    );
    expect(reserved.ok).toBe(true);
    if (!reserved.ok) return;

    const futureNow = new Date(Date.parse(event.dateStart) + 5 * HOURS).toISOString();
    const sweep = await reservationsService.autoNoShowOverdueReservations(
      fx.tenantId,
      { ...event, status: "closed" },
      { now: futureNow }
    );
    expect(sweep.swept).toBe(0);

    const after = await tableReservationsRepo.getByIdAndTenantId(reserved.reservation.id, fx.tenantId);
    expect(after?.status).toBe("RESERVED");
  });
});
