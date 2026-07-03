/**
 * Audit trail ordini serata (A5): copertura delle scritture su audit_log per
 * creazione ordine e transizioni di stato. Scoped al tenant del test (le righe
 * si accumulano nel DB condiviso). Vedi event-orders.service.ts.
 *
 * Transizioni esercitate dal test (vedi selfReviewConcerns):
 *   - createWalkinDraftOrder → event_order.created
 *   - markOrderRead (status forzato a INVIATO via repo.updateStatusSync) → event_order.read
 * sendOrder/markOrderDone/cancelOrder restano coperti dalla mappa ma richiedono
 * seed di stock/zona/righe: qui ci limitiamo alle due transizioni a basso costo.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import * as eventOrdersService from "@/services/event-orders.service";
import * as eventOrdersRepo from "@/repos/event-orders.repo";
import { seedTenantLocationsOpenEventAndVenueTables } from "./reservations-domain.fixtures";

const now = () => new Date().toISOString();

async function seedUser(): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(schema.users).values({
    id,
    email: `int-${id.slice(0, 8)}@test.local`,
    passwordHash: "x",
    displayName: "Audit order tester",
    createdAt: now(),
  });
  return id;
}

/** Scoped al tenant: le righe audit si accumulano nel DB condiviso. */
async function findAudit(tenantId: string, action: string) {
  return db.query.auditLog.findFirst({
    where: and(eq(schema.auditLog.tenantId, tenantId), eq(schema.auditLog.action, action)),
  });
}

describe("audit event-orders (integration)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  it("createWalkinDraftOrder scrive event_order.created", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();

    const res = await eventOrdersService.createWalkinDraftOrder({
      tenantId: fx.tenantId,
      userId,
      eventId: fx.eventOpenId,
      sourceUi: "CAMBUSA_ORDINI_SERATA",
    });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error("walkin draft failed");

    const audit = await findAudit(fx.tenantId, "event_order.created");
    expect(audit).toBeDefined();
    expect(audit?.entityType).toBe("event_order");
    expect(audit?.entityId).toBe(res.orderId);
    expect(audit?.actorUserId).toBe(userId);
    const meta = JSON.parse(audit?.metaJson ?? "{}");
    expect(meta.orderType).toBe("WALKIN");
    expect(meta.eventId).toBe(fx.eventOpenId);
  });

  it("markOrderRead scrive event_order.read (status forzato a INVIATO via repo)", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();

    const created = await eventOrdersService.createWalkinDraftOrder({
      tenantId: fx.tenantId,
      userId,
      eventId: fx.eventOpenId,
      sourceUi: "CAMBUSA_ORDINI_SERATA",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) throw new Error("walkin draft failed");
    const orderId = created.orderId;

    // Forzo BOZZA(v1) → INVIATO(v2) direttamente via repo, senza scalo stock.
    const bumped = eventOrdersRepo.updateStatusSync({
      id: orderId,
      newStatus: "INVIATO",
      expectedVersion: 1,
      actorUserId: userId,
      updatedAt: now(),
    });
    expect(bumped).toBe(true);

    const read = await eventOrdersService.markOrderRead({
      tenantId: fx.tenantId,
      orderId,
      expectedVersion: 2,
      actorUserId: userId,
    });
    expect(read.ok).toBe(true);
    if (!read.ok) throw new Error(`markOrderRead failed: ${read.code}`);

    const audit = await findAudit(fx.tenantId, "event_order.read");
    expect(audit).toBeDefined();
    expect(audit?.entityType).toBe("event_order");
    expect(audit?.entityId).toBe(orderId);
    expect(audit?.actorUserId).toBe(userId);
    const meta = JSON.parse(audit?.metaJson ?? "{}");
    expect(meta.fromStatus).toBe("INVIATO");
    expect(meta.toStatus).toBe("LETTO");
    expect(meta.eventId).toBe(fx.eventOpenId);
  });
});
