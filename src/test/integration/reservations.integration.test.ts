/**
 * Integration tests: reservations + live tables + location integrity (real SQLite, real services).
 *
 * Guarantees:
 * 1) Cross-location create → VENUE_TABLE_LOCATION_MISMATCH (service code; HTTP maps to 409).
 * 2) Happy path → ACTIVE matter, live row, clean location audit.
 * 3) Drifted venue row → INVALID / HISTORICAL, no operational hold, live read excludes cross-location.
 * 4) Unassign clears active layout only (no venue/live purge); idempotent second unassign.
 */

import { describe, it, expect, beforeAll } from "vitest";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { and, eq } from "drizzle-orm";
import * as reservationsService from "@/services/reservations.service";
import * as liveTableService from "@/services/live-table.service";
import { VENUE_TABLE_LOCATION_MISMATCH_CODE } from "@/services/club-tables-audit.service";
import * as adminAssignment from "@/services/admin-floorplan-assignment.service";
import {
  seedTenantLocationsOpenEventAndVenueTables,
  seedMaterializedOperationalTableOnA,
  moveVenueTableToLocation,
} from "./reservations-domain.fixtures";

describe("reservations + live + location integrity (integration)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error(
        "Expected DATABASE_URL from vitest-setup (clone of data/sqlite.db → tavo-reservations-integration.db)."
      );
    }
  });

  it("Test 1 — mismatch location: table B with open event on A → VENUE_TABLE_LOCATION_MISMATCH", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();

    const result = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableBId,
      eventId: fx.eventOpenId,
      guestName: "Guest",
      pax: 2,
    }, "audit-actor-test");

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe(VENUE_TABLE_LOCATION_MISMATCH_CODE);
    // Route layer maps this to HTTP 409; service contract is the stable code above.
  });

  it("Test 2 — happy path: ACTIVE matter, live row, excludedCrossLocationRowCount === 0", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();

    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      guestName: "Happy",
      pax: 3,
    }, "audit-actor-test");

    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.reservation.operationalMatter).toBe("ACTIVE");
    expect(created.reservation.integrityState).toBe("VALID");

    const listed = await reservationsService.listReservations(fx.tenantId, fx.eventOpenId);
    expect(listed.ok).toBe(true);
    if (!listed.ok) return;
    const row = listed.reservations.find((r) => r.id === created.reservation.id);
    expect(row?.operationalMatter).toBe("ACTIVE");
    const holds = reservationsService.getVenueTableIdsWithOperationalReservationHold(listed.reservations);
    expect(holds.has(fx.venueTableAId)).toBe(true);

    const live = await liveTableService.getLiveStateForEvent(fx.tenantId, fx.eventOpenId);
    expect(live.ok).toBe(true);
    if (!live.ok) return;
    expect(live.locationAudit.excludedCrossLocationRowCount).toBe(0);
    expect(live.liveRows.some((r) => r.venueTableId === fx.venueTableAId)).toBe(true);
  });

  it("Test 3 — INVALID / HISTORICAL after moving venue table to wrong location; no hold; live excludes row", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();

    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      pax: 1,
    }, "audit-actor-test");
    expect(created.ok).toBe(true);

    await moveVenueTableToLocation(fx.venueTableAId, fx.locationBId);

    const listed = await reservationsService.listReservations(fx.tenantId, fx.eventOpenId);
    expect(listed.ok).toBe(true);
    if (!listed.ok) return;
    const row = listed.reservations.find((r) => r.venueTableId === fx.venueTableAId);
    expect(row).toBeDefined();
    expect(row?.integrityState).toBe("INVALID");
    expect(row?.operationalMatter).toBe("HISTORICAL");

    const holds = reservationsService.getVenueTableIdsWithOperationalReservationHold(listed.reservations);
    expect(holds.has(fx.venueTableAId)).toBe(false);

    const live = await liveTableService.getLiveStateForEvent(fx.tenantId, fx.eventOpenId);
    expect(live.ok).toBe(true);
    if (!live.ok) return;
    expect(live.liveRows.some((r) => r.venueTableId === fx.venueTableAId)).toBe(false);
    expect(live.locationAudit.excludedCrossLocationRowCount).toBeGreaterThanOrEqual(1);
  });

  it("Test 4 — unassign clears active layout only; venue/live rows untouched; second unassign ok", async () => {
    const base = await seedTenantLocationsOpenEventAndVenueTables();
    const fx = await seedMaterializedOperationalTableOnA(base);

    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.materializedVenueTableId,
      eventId: fx.eventOpenId,
      pax: 2,
    }, "audit-actor-test");
    expect(created.ok).toBe(true);

    const liveBefore = await db
      .select()
      .from(schema.eventTableLive)
      .where(
        and(
          eq(schema.eventTableLive.eventId, fx.eventOpenId),
          eq(schema.eventTableLive.venueTableId, fx.materializedVenueTableId)
        )
      );
    expect(liveBefore.length).toBe(1);

    const unassign1 = await adminAssignment.unassignLayoutFromLocation({
      clubSlug: fx.clubSlug,
      locationId: fx.locationAId,
      floorplanId: fx.floorplanId,
    });
    expect(unassign1.ok).toBe(true);
    if (!unassign1.ok) return;
    expect(unassign1.assignment.status).toBe("not_assigned");
    expect(unassign1.assignment.layoutId).toBeNull();

    const fpActive = await db
      .select()
      .from(schema.floorplans)
      .where(
        and(eq(schema.floorplans.locationId, fx.locationAId), eq(schema.floorplans.isActive, true))
      );
    expect(fpActive.length).toBe(0);

    const vtAfter = await db.query.venueTables.findFirst({
      where: eq(schema.venueTables.id, fx.materializedVenueTableId),
    });
    expect(vtAfter).toBeDefined();

    const liveAfter = await db
      .select()
      .from(schema.eventTableLive)
      .where(eq(schema.eventTableLive.venueTableId, fx.materializedVenueTableId));
    expect(liveAfter.length).toBe(1);

    const unassign2 = await adminAssignment.unassignLayoutFromLocation({
      clubSlug: fx.clubSlug,
      locationId: fx.locationAId,
      floorplanId: fx.floorplanId,
    });
    expect(unassign2.ok).toBe(true);
  });
});
