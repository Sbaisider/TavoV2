/**
 * Audit log viewer (F8 I.4): lista tenant-scoped paginata, filtri per azione
 * e tipo entità, actor join, isolamento cross-tenant.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { listAuditLogForTenant } from "@/services/audit-log.service";
import { seedTenantLocationsOpenEventAndVenueTables } from "./reservations-domain.fixtures";

const now = () => new Date().toISOString();

async function seedUser(displayName: string): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(schema.users).values({
    id,
    email: `int-${id.slice(0, 8)}@test.local`,
    passwordHash: "x",
    displayName,
    createdAt: now(),
  });
  return id;
}

async function insertAudit(input: {
  tenantId: string;
  actorUserId: string | null;
  action: string;
  entityType: string;
  createdAt?: string;
  metaJson?: string;
}): Promise<void> {
  await db.insert(schema.auditLog).values({
    id: crypto.randomUUID(),
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    action: input.action,
    entityType: input.entityType,
    entityId: crypto.randomUUID(),
    metaJson: input.metaJson ?? "{}",
    createdAt: input.createdAt ?? now(),
  });
}

describe("audit log viewer (integration)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  it("lista per tenant con filtri, actor join e ordinamento per data desc", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const otherFx = await seedTenantLocationsOpenEventAndVenueTables();
    const actorId = await seedUser("Mario Audit");

    await insertAudit({
      tenantId: fx.tenantId,
      actorUserId: actorId,
      action: "pr_entry.approved",
      entityType: "pr_list_entry",
      createdAt: "2026-06-01T10:00:00.000Z",
    });
    await insertAudit({
      tenantId: fx.tenantId,
      actorUserId: actorId,
      action: "event.created",
      entityType: "event",
      createdAt: "2026-06-02T10:00:00.000Z",
      metaJson: JSON.stringify({ name: "Serata audit" }),
    });
    await insertAudit({
      tenantId: fx.tenantId,
      actorUserId: null,
      action: "pr_entry.approved",
      entityType: "pr_list_entry",
      createdAt: "2026-06-03T10:00:00.000Z",
    });
    // Rumore di un altro tenant: non deve comparire.
    await insertAudit({
      tenantId: otherFx.tenantId,
      actorUserId: actorId,
      action: "event.created",
      entityType: "event",
    });

    const all = await listAuditLogForTenant(fx.tenantId);
    expect(all.total).toBe(3);
    expect(all.rows.length).toBe(3);
    // Desc per data: il più recente prima.
    expect(all.rows[0]?.createdAt).toBe("2026-06-03T10:00:00.000Z");
    expect(all.rows[0]?.actorDisplayName).toBeNull(); // actor null = sistema
    expect(all.rows[2]?.actorDisplayName).toBe("Mario Audit");
    // Filtri popolati dal tenant, non globali.
    expect(all.actions.sort()).toEqual(["event.created", "pr_entry.approved"]);
    expect(all.entityTypes.sort()).toEqual(["event", "pr_list_entry"]);

    const filtered = await listAuditLogForTenant(fx.tenantId, { action: "event.created" });
    expect(filtered.total).toBe(1);
    expect(filtered.rows[0]?.metaJson).toContain("Serata audit");

    const byEntity = await listAuditLogForTenant(fx.tenantId, { entityType: "pr_list_entry" });
    expect(byEntity.total).toBe(2);
  });

  it("paginazione: pageSize rispettato, total invariato", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const actorId = await seedUser("Paginator");
    for (let i = 0; i < 7; i++) {
      await insertAudit({
        tenantId: fx.tenantId,
        actorUserId: actorId,
        action: "event.created",
        entityType: "event",
        createdAt: `2026-06-0${(i % 9) + 1}T0${i}:00:00.000Z`,
      });
    }

    const page1 = await listAuditLogForTenant(fx.tenantId, { page: 1, pageSize: 3 });
    const page3 = await listAuditLogForTenant(fx.tenantId, { page: 3, pageSize: 3 });
    expect(page1.total).toBe(7);
    expect(page1.rows.length).toBe(3);
    expect(page3.rows.length).toBe(1);
    // Nessuna sovrapposizione fra pagine.
    const ids1 = new Set(page1.rows.map((r) => r.id));
    expect(page3.rows.some((r) => ids1.has(r.id))).toBe(false);
  });
});
