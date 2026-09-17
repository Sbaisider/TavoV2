/**
 * Floorplan request creation: multiple REJECTED → new PENDING cycles (no stale “only first resubmit” bug).
 */
import { describe, it, expect, beforeAll } from "vitest";
import { db } from "@/db";
import * as schema from "@/db/schema";
import * as floorplanRequestsRepo from "@/repos/floorplan-requests.repo";
import * as floorplanRequestsService from "@/services/floorplan-requests.service";
async function seedClubTenantNoFloorplan(): Promise<{ tenantId: string }> {
  const tenantId = crypto.randomUUID();
  const t = new Date().toISOString();
  await db.insert(schema.tenants).values({
    id: tenantId,
    name: "Integration FP request club",
    slug: `int-fp-${tenantId.replace(/-/g, "").slice(0, 10)}`,
    type: "club",
    status: "active",
    plan: "test",
    createdAt: t,
  });
  return { tenantId };
}

async function seedFixtureUserId(): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(schema.users).values({
    id,
    email: `fx-${id.slice(0, 8)}@test.local`,
    passwordHash: "x",
    displayName: "Fixture User",
    createdAt: new Date().toISOString(),
  });
  return id;
}

describe("floorplan requests resubmit (integration)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error(
        "Expected DATABASE_URL from vitest-setup (clone of data/sqlite.db → tavo-reservations-integration.db)."
      );
    }
  });

  it("REJECTED → nuova richiesta → REJECTED → nuova richiesta ancora consentita", async () => {
    const { tenantId } = await seedClubTenantNoFloorplan();
    // TS-0.2: il DB di test nasce vuoto dalle migrazioni — l'utente si crea qui.
    const userId = await seedFixtureUserId();

    const r1 = await floorplanRequestsService.createRequestForTenant({
      tenantId,
      requestedByUserId: userId,
    });
    expect(r1.ok).toBe(true);

    const row1 = await floorplanRequestsRepo.findLatestByTenantId(tenantId);
    expect(row1?.status).toBe("PENDING");
    await floorplanRequestsRepo.update(row1!.id, {
      status: "REJECTED",
      reviewedAt: new Date().toISOString(),
    });

    const r2 = await floorplanRequestsService.createRequestForTenant({
      tenantId,
      requestedByUserId: userId,
    });
    expect(r2.ok).toBe(true);

    const row2 = await floorplanRequestsRepo.findLatestByTenantId(tenantId);
    expect(row2?.status).toBe("PENDING");
    expect(row2?.id).not.toBe(row1?.id);

    await floorplanRequestsRepo.update(row2!.id, {
      status: "REJECTED",
      reviewedAt: new Date().toISOString(),
    });

    const r3 = await floorplanRequestsService.createRequestForTenant({
      tenantId,
      requestedByUserId: userId,
    });
    expect(r3.ok).toBe(true);

    const row3 = await floorplanRequestsRepo.findLatestByTenantId(tenantId);
    expect(row3?.status).toBe("PENDING");
    expect(row3?.id).not.toBe(row2?.id);
  });

  it("findLatestByTenantId restituisce il createdAt più recente", async () => {
    const { tenantId } = await seedClubTenantNoFloorplan();
    const userId = await seedFixtureUserId();
    const t0 = new Date("2020-01-01T00:00:00.000Z").toISOString();
    const t1 = new Date("2020-01-02T00:00:00.000Z").toISOString();
    const idOld = crypto.randomUUID();
    const idNew = crypto.randomUUID();

    await db.insert(schema.floorplanRequests).values({
      id: idOld,
      tenantId,
      requestedByUserId: userId,
      locationId: null,
      noteFromUser: null,
      status: "REJECTED",
      createdAt: t0,
    });
    await db.insert(schema.floorplanRequests).values({
      id: idNew,
      tenantId,
      requestedByUserId: userId,
      locationId: null,
      noteFromUser: null,
      status: "REJECTED",
      createdAt: t1,
    });

    const latest = await floorplanRequestsRepo.findLatestByTenantId(tenantId);
    expect(latest?.id).toBe(idNew);
  });

  it("blocca creazione solo se ultima richiesta è PENDING", async () => {
    const { tenantId } = await seedClubTenantNoFloorplan();
    const userId = await seedFixtureUserId();

    const ok1 = await floorplanRequestsService.createRequestForTenant({
      tenantId,
      requestedByUserId: userId,
    });
    expect(ok1.ok).toBe(true);

    const dup = await floorplanRequestsService.createRequestForTenant({
      tenantId,
      requestedByUserId: userId,
    });
    expect(dup.ok).toBe(false);
    if (dup.ok) return;
    expect(dup.code).toBe("FLOORPLAN_REQUEST_ALREADY_PENDING");
  });
});
