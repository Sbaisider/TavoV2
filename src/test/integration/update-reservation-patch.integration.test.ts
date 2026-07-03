/**
 * Task 5.3: PATCH non distruttiva su `updateReservation` (detailKeys + merge).
 */
import { describe, it, expect, beforeAll } from "vitest";
import * as reservationsService from "@/services/reservations.service";
import * as tableReservationsRepo from "@/repos/table-reservations.repo";
import type { UpdateReservationPatchDetailKey } from "@/services/reservations.service";
import { seedTenantLocationsOpenEventAndVenueTables } from "./reservations-domain.fixtures";

function keys(...k: UpdateReservationPatchDetailKey[]) {
  return new Set(k);
}

describe("updateReservation — PATCH non distruttiva (Task 5.3)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error(
        "Expected DATABASE_URL from vitest-setup (clone → tavo-reservations-integration.db)."
      );
    }
  });

  it("solo guestName: gli altri campi restano invariati", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      guestName: "Orig",
      pax: 2,
      notes: "N1",
      prName: "PR1",
      zone: "VIP",
      paxPaymentMethods: ["carta", "contanti"],
      paxPrices: [5, 7],
      paxPaid: [true, false],
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const id = created.reservation.id;

    const before = await tableReservationsRepo.getByIdAndTenantId(id, fx.tenantId);
    expect(before).toBeDefined();
    if (!before) return;

    const upd = await reservationsService.updateReservation(fx.tenantId, id, {
      venueTableId: fx.venueTableAId,
      expectedUpdatedAt: before.updatedAt,
      detailKeys: keys("guestName"),
      details: { guestName: "SoloNome" },
    });
    expect(upd.ok).toBe(true);
    if (!upd.ok) return;

    const after = await tableReservationsRepo.getByIdAndTenantId(id, fx.tenantId);
    expect(after).toBeDefined();
    if (!after) return;
    expect(after.guestName).toBe("SoloNome");
    expect(after.pax).toBe(2);
    expect(after.notes).toBe("N1");
    expect(after.prName).toBe("PR1");
    expect(after.zone).toBe("VIP");
    expect(after.paxPaymentJson).toBe(before.paxPaymentJson);
    expect(after.paxPricesJson).toBe(before.paxPricesJson);
    expect(after.paxPaidJson).toBe(before.paxPaidJson);
  });

  it("omissione pax: pax e JSON pax non cambiano", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      guestName: "G",
      pax: 3,
      paxPaymentMethods: ["contanti", "carta", "contanti"],
      paxPrices: [1, 2, 3],
      paxPaid: [false, true, false],
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const id = created.reservation.id;
    const before = await tableReservationsRepo.getByIdAndTenantId(id, fx.tenantId);
    expect(before).toBeDefined();
    if (!before) return;

    const upd = await reservationsService.updateReservation(fx.tenantId, id, {
      venueTableId: fx.venueTableAId,
      expectedUpdatedAt: before.updatedAt,
      detailKeys: keys("notes"),
      details: { notes: "Solo note" },
    });
    expect(upd.ok).toBe(true);
    if (!upd.ok) return;

    const after = await tableReservationsRepo.getByIdAndTenantId(id, fx.tenantId);
    expect(after?.pax).toBe(3);
    expect(after?.paxPaymentJson).toBe(before.paxPaymentJson);
    expect(after?.paxPricesJson).toBe(before.paxPricesJson);
    expect(after?.paxPaidJson).toBe(before.paxPaidJson);
  });

  it("pax presente senza breakdown: ridimensiona JSON da esistente", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      guestName: "G",
      pax: 3,
      paxPaymentMethods: ["carta", "contanti", "carta"],
      paxPrices: [10, 20, 30],
      paxPaid: [true, false, true],
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const id = created.reservation.id;
    const beforePax = await tableReservationsRepo.getByIdAndTenantId(id, fx.tenantId);
    expect(beforePax).toBeDefined();
    if (!beforePax) return;

    const upd = await reservationsService.updateReservation(fx.tenantId, id, {
      venueTableId: fx.venueTableAId,
      expectedUpdatedAt: beforePax.updatedAt,
      detailKeys: keys("pax"),
      details: { pax: 2 },
    });
    expect(upd.ok).toBe(true);
    if (!upd.ok) return;

    const after = await tableReservationsRepo.getByIdAndTenantId(id, fx.tenantId);
    expect(after?.pax).toBe(2);
    expect(JSON.parse(after!.paxPaymentJson!)).toEqual(["carta", "contanti"]);
    expect(JSON.parse(after!.paxPricesJson!)).toEqual([10, 20]);
    expect(JSON.parse(after!.paxPaidJson!)).toEqual([true, false]);
  });

  it("omissione paxPaymentMethods/paxPrices con pax invariato: JSON intatti", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      pax: 2,
      paxPaymentMethods: ["carta", "carta"],
      paxPrices: [4, 5],
      paxPaid: [true, true],
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const id = created.reservation.id;
    const before = await tableReservationsRepo.getByIdAndTenantId(id, fx.tenantId);
    expect(before).toBeDefined();
    if (!before) return;

    const upd = await reservationsService.updateReservation(fx.tenantId, id, {
      venueTableId: fx.venueTableAId,
      expectedUpdatedAt: before.updatedAt,
      detailKeys: keys("prName"),
      details: { prName: "NuovoPR" },
    });
    expect(upd.ok).toBe(true);
    if (!upd.ok) return;

    const after = await tableReservationsRepo.getByIdAndTenantId(id, fx.tenantId);
    expect(after?.paxPaymentJson).toBe(before.paxPaymentJson);
    expect(after?.paxPricesJson).toBe(before.paxPricesJson);
    expect(after?.paxPaidJson).toBe(before.paxPaidJson);
  });

  it("guestName null esplicito: azzera il nome", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      guestName: "DaPulire",
      pax: 1,
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const id = created.reservation.id;
    const beforeGuest = await tableReservationsRepo.getByIdAndTenantId(id, fx.tenantId);
    expect(beforeGuest).toBeDefined();
    if (!beforeGuest) return;

    const upd = await reservationsService.updateReservation(fx.tenantId, id, {
      venueTableId: fx.venueTableAId,
      expectedUpdatedAt: beforeGuest.updatedAt,
      detailKeys: keys("guestName"),
      details: { guestName: null },
    });
    expect(upd.ok).toBe(true);
    if (!upd.ok) return;

    const after = await tableReservationsRepo.getByIdAndTenantId(id, fx.tenantId);
    expect(after?.guestName).toBeNull();
  });

  it("pax = 0 esplicito: JSON pax azzerati", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      pax: 2,
      paxPaymentMethods: ["carta", "contanti"],
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const id = created.reservation.id;
    const beforePax0 = await tableReservationsRepo.getByIdAndTenantId(id, fx.tenantId);
    expect(beforePax0).toBeDefined();
    if (!beforePax0) return;

    const upd = await reservationsService.updateReservation(fx.tenantId, id, {
      venueTableId: fx.venueTableAId,
      expectedUpdatedAt: beforePax0.updatedAt,
      detailKeys: keys("pax"),
      details: { pax: 0 },
    });
    expect(upd.ok).toBe(true);
    if (!upd.ok) return;

    const after = await tableReservationsRepo.getByIdAndTenantId(id, fx.tenantId);
    expect(after?.pax).toBe(0);
    expect(after?.paxPaymentJson).toBeNull();
    expect(after?.paxPricesJson).toBeNull();
    expect(after?.paxPaidJson).toBeNull();
  });

  it("form completo: tutte le chiavi come in UI — aggiornamento coerente", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      guestName: "A",
      pax: 2,
      notes: "n",
      prName: "p",
      zone: "z",
      paxPaymentMethods: ["contanti", "contanti"],
      paxPrices: [1, 2],
      paxPaid: [false, true],
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const id = created.reservation.id;
    const beforeFull = await tableReservationsRepo.getByIdAndTenantId(id, fx.tenantId);
    expect(beforeFull).toBeDefined();
    if (!beforeFull) return;

    const fullKeys = keys(
      "guestName",
      "pax",
      "notes",
      "prName",
      "zone",
      "paxPaymentMethods",
      "paxPrices",
      "paxPaid"
    );
    const upd = await reservationsService.updateReservation(fx.tenantId, id, {
      venueTableId: fx.venueTableAId,
      expectedUpdatedAt: beforeFull.updatedAt,
      detailKeys: fullKeys,
      details: {
        guestName: "B",
        pax: 2,
        notes: "n2",
        prName: "p2",
        zone: "z2",
        paxPaymentMethods: ["carta", "contanti"],
        paxPrices: [3, 4],
        paxPaid: [true, false],
      },
    });
    expect(upd.ok).toBe(true);
    if (!upd.ok) return;

    const after = await tableReservationsRepo.getByIdAndTenantId(id, fx.tenantId);
    expect(after?.guestName).toBe("B");
    expect(after?.pax).toBe(2);
    expect(after?.notes).toBe("n2");
    expect(after?.prName).toBe("p2");
    expect(after?.zone).toBe("z2");
    expect(JSON.parse(after!.paxPaymentJson!)).toEqual(["carta", "contanti"]);
    expect(JSON.parse(after!.paxPricesJson!)).toEqual([3, 4]);
    expect(JSON.parse(after!.paxPaidJson!)).toEqual([true, false]);
  });

  it("solo paxPrices: aggiorna prezzi senza toccare metodi se omessi", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      pax: 2,
      paxPaymentMethods: ["carta", "contanti"],
      paxPrices: [1, 1],
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const id = created.reservation.id;
    const before = await tableReservationsRepo.getByIdAndTenantId(id, fx.tenantId);
    expect(before).toBeDefined();
    if (!before) return;

    const upd = await reservationsService.updateReservation(fx.tenantId, id, {
      venueTableId: fx.venueTableAId,
      expectedUpdatedAt: before.updatedAt,
      detailKeys: keys("paxPrices"),
      details: { paxPrices: [9, 9] },
    });
    expect(upd.ok).toBe(true);
    if (!upd.ok) return;

    const after = await tableReservationsRepo.getByIdAndTenantId(id, fx.tenantId);
    expect(after?.paxPaymentJson).toBe(before.paxPaymentJson);
    expect(JSON.parse(after!.paxPricesJson!)).toEqual([9, 9]);
  });
});
