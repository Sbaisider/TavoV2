/**
 * Audit log viewer (A6): filtri range data (from/to, date-only o ISO) e ricerca
 * operatore (actor, substring case-insensitive sul displayName). Scoped al tenant
 * di test: le righe si accumulano nel DB condiviso.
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
  createdAt: string;
}): Promise<void> {
  await db.insert(schema.auditLog).values({
    id: crypto.randomUUID(),
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    action: input.action,
    entityType: input.entityType,
    entityId: crypto.randomUUID(),
    metaJson: "{}",
    createdAt: input.createdAt,
  });
}

describe("audit log filters (integration)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  it("range data from/to filtra le righe per createdAt (date-only normalizzato)", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const actorId = await seedUser("Range Tester");

    // Tre giorni distinti.
    await insertAudit({
      tenantId: fx.tenantId,
      actorUserId: actorId,
      action: "event.created",
      entityType: "event",
      createdAt: "2026-05-01T09:00:00.000Z",
    });
    await insertAudit({
      tenantId: fx.tenantId,
      actorUserId: actorId,
      action: "event.created",
      entityType: "event",
      createdAt: "2026-05-10T09:00:00.000Z",
    });
    await insertAudit({
      tenantId: fx.tenantId,
      actorUserId: actorId,
      action: "event.created",
      entityType: "event",
      createdAt: "2026-05-20T09:00:00.000Z",
    });

    // Senza filtro: tutte e tre.
    const all = await listAuditLogForTenant(fx.tenantId);
    expect(all.total).toBe(3);

    // from include il giorno indicato (T00:00:00), to include fino a fine giorno.
    const ranged = await listAuditLogForTenant(fx.tenantId, {
      from: "2026-05-05",
      to: "2026-05-15",
    });
    expect(ranged.total).toBe(1);
    expect(ranged.rows.length).toBe(1);
    expect(ranged.rows[0]?.createdAt).toBe("2026-05-10T09:00:00.000Z");

    // Solo from: dal 2026-05-10 in poi (inclusivo, anche un evento alle 09:00).
    const fromOnly = await listAuditLogForTenant(fx.tenantId, { from: "2026-05-10" });
    expect(fromOnly.total).toBe(2);

    // Solo to: fino al 2026-05-10 incluso (fine giorno copre le 09:00).
    const toOnly = await listAuditLogForTenant(fx.tenantId, { to: "2026-05-10" });
    expect(toOnly.total).toBe(2);

    // Range che esclude tutto.
    const empty = await listAuditLogForTenant(fx.tenantId, {
      from: "2026-06-01",
      to: "2026-06-30",
    });
    expect(empty.total).toBe(0);
    expect(empty.rows.length).toBe(0);
  });

  it("actor filtra per displayName (substring, case-insensitive) e aggiorna il total", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const aliceId = await seedUser("Alice Bianchi");
    const bobId = await seedUser("Bob Rossi");

    await insertAudit({
      tenantId: fx.tenantId,
      actorUserId: aliceId,
      action: "event.created",
      entityType: "event",
      createdAt: "2026-05-01T10:00:00.000Z",
    });
    await insertAudit({
      tenantId: fx.tenantId,
      actorUserId: aliceId,
      action: "pr_entry.approved",
      entityType: "pr_list_entry",
      createdAt: "2026-05-02T10:00:00.000Z",
    });
    await insertAudit({
      tenantId: fx.tenantId,
      actorUserId: bobId,
      action: "event.created",
      entityType: "event",
      createdAt: "2026-05-03T10:00:00.000Z",
    });

    // Senza filtro actor: 3 righe.
    const all = await listAuditLogForTenant(fx.tenantId);
    expect(all.total).toBe(3);

    // Substring case-insensitive su "alice" → solo le due di Alice.
    const onlyAlice = await listAuditLogForTenant(fx.tenantId, { actor: "alice" });
    expect(onlyAlice.total).toBe(2);
    expect(onlyAlice.rows.length).toBe(2);
    expect(onlyAlice.rows.every((r) => r.actorDisplayName === "Alice Bianchi")).toBe(true);

    // Match su cognome (substring nel mezzo).
    const byCognome = await listAuditLogForTenant(fx.tenantId, { actor: "rossi" });
    expect(byCognome.total).toBe(1);
    expect(byCognome.rows[0]?.actorDisplayName).toBe("Bob Rossi");

    // Nessun match.
    const noMatch = await listAuditLogForTenant(fx.tenantId, { actor: "zzz-nope" });
    expect(noMatch.total).toBe(0);
    expect(noMatch.rows.length).toBe(0);

    // Combinato actor + range data: solo l'evento di Alice nel range.
    const combined = await listAuditLogForTenant(fx.tenantId, {
      actor: "alice",
      from: "2026-05-02",
      to: "2026-05-02",
    });
    expect(combined.total).toBe(1);
    expect(combined.rows[0]?.action).toBe("pr_entry.approved");
  });
});
