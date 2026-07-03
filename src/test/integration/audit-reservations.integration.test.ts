/**
 * Audit coverage (entity_type "reservation"): assert one audit_log row per mutazione
 * sul service prenotazioni — created / status_changed / deleted.
 *
 * IDIOM A (best-effort async): l'audit non blocca il chiamante; qui seminiamo un utente
 * reale come actor così l'insert su audit_log (FK actor_user_id → users.id) va a buon fine.
 * Query audit sempre scoped al tenantId del test (righe accumulate nel DB condiviso).
 */
import { describe, it, expect, beforeAll } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import * as reservationsService from "@/services/reservations.service";
import { seedTenantLocationsOpenEventAndVenueTables } from "./reservations-domain.fixtures";

const nowIso = () => new Date().toISOString();

async function seedUser(email: string): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(schema.users).values({
    id,
    email: email.toLowerCase(),
    passwordHash: "x",
    displayName: email.split("@")[0],
    createdAt: nowIso(),
    emailVerifiedAt: Date.now(),
  });
  return id;
}

async function findAudit(tenantId: string, action: string) {
  return db.query.auditLog.findFirst({
    where: and(eq(schema.auditLog.tenantId, tenantId), eq(schema.auditLog.action, action)),
  });
}

describe("Audit — reservations (integration)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error(
        "Expected DATABASE_URL from vitest-setup (clone of data/sqlite.db → tavo-reservations-integration.db)."
      );
    }
  });

  it("create → status_changed → deleted: one audit row each, scoped to tenant", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const actorUserId = await seedUser(`audit-res-${crypto.randomUUID()}@test.local`);

    // 1) created
    const created = await reservationsService.createReservation(
      fx.tenantId,
      {
        venueTableId: fx.venueTableAId,
        eventId: fx.eventOpenId,
        guestName: "Audit Guest",
        pax: 3,
        prName: "PR Audit",
        zone: "VIP",
      },
      actorUserId
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const createdAudit = await findAudit(fx.tenantId, "reservation.created");
    expect(createdAudit).toBeTruthy();
    expect(createdAudit?.entityType).toBe("reservation");
    expect(createdAudit?.entityId).toBe(created.reservation.id);
    expect(createdAudit?.actorUserId).toBe(actorUserId);

    // 2) status_changed (RESERVED → SEATED è una transizione consentita)
    const seated = await reservationsService.transitionReservationStatus(
      fx.tenantId,
      created.reservation.id,
      "SEATED",
      created.reservation.updatedAt,
      actorUserId
    );
    expect(seated.ok).toBe(true);
    if (!seated.ok) return;

    const statusAudit = await findAudit(fx.tenantId, "reservation.status_changed");
    expect(statusAudit).toBeTruthy();
    expect(statusAudit?.entityId).toBe(created.reservation.id);
    const statusMeta = JSON.parse(statusAudit?.metaJson ?? "{}");
    expect(statusMeta.previousStatus).toBe("RESERVED");
    expect(statusMeta.targetStatus).toBe("SEATED");

    // 3) deleted
    const deleted = await reservationsService.deleteReservation(
      fx.tenantId,
      created.reservation.id,
      actorUserId
    );
    expect(deleted.ok).toBe(true);

    const deletedAudit = await findAudit(fx.tenantId, "reservation.deleted");
    expect(deletedAudit).toBeTruthy();
    expect(deletedAudit?.entityId).toBe(created.reservation.id);
  });
});
