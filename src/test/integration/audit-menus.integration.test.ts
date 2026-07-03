/**
 * Audit menù (A4): ogni mutazione di stato del menù scrive una riga audit_log
 * (entity_type "menu"). Copre create / activate / deactivate / archive a livello
 * service. Le query audit sono sempre scoped al tenantId del test (le righe si
 * accumulano nel DB condiviso).
 */
import { describe, it, expect, beforeAll } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import {
  createMenu,
  activateMenu,
  deactivateMenu,
  archiveMenu,
} from "@/services/menus.service";

const url = process.env.DATABASE_URL ?? "";
if (!url.includes("tavo-reservations-integration")) {
  throw new Error("Expected DATABASE_URL from vitest-setup (clone of data/sqlite.db).");
}

const nowIso = () => new Date().toISOString();

async function seedTenant(): Promise<string> {
  const tenantId = crypto.randomUUID();
  const slug = `int-menus-${tenantId.replace(/-/g, "").slice(0, 12)}`;
  await db.insert(schema.tenants).values({
    id: tenantId,
    name: "Menus Audit Club",
    slug,
    type: "club",
    status: "active",
    plan: "test",
    createdAt: nowIso(),
  });
  return tenantId;
}

async function seedUser(): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(schema.users).values({
    id,
    email: `int-menus-${id.slice(0, 8)}@test.local`,
    passwordHash: "x",
    displayName: "Menus Tester",
    createdAt: nowIso(),
  });
  return id;
}

async function findAudit(tenantId: string, action: string) {
  return db.query.auditLog.findFirst({
    where: and(eq(schema.auditLog.tenantId, tenantId), eq(schema.auditLog.action, action)),
  });
}

describe("Audit menù: create / activate / deactivate / archive", () => {
  beforeAll(() => {
    if (!(process.env.DATABASE_URL ?? "").includes("tavo-reservations-integration")) {
      throw new Error("Wrong DATABASE_URL for integration test");
    }
  });

  it("createMenu → audit menu.created", async () => {
    const tenantId = await seedTenant();
    const actorId = await seedUser();

    const res = await createMenu(tenantId, { name: "Cocktail", description: "Lista drink" }, actorId);
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error("createMenu failed");

    const audit = await findAudit(tenantId, "menu.created");
    expect(audit).toBeDefined();
    expect(audit?.entityType).toBe("menu");
    expect(audit?.entityId).toBe(res.data.id);
    expect(audit?.actorUserId).toBe(actorId);
  });

  it("activateMenu → audit menu.activated", async () => {
    const tenantId = await seedTenant();
    const actorId = await seedUser();

    const created = await createMenu(tenantId, { name: "Carta vini" }, actorId);
    if (!created.ok) throw new Error("createMenu failed");

    const res = await activateMenu(tenantId, created.data.id, actorId);
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error("activateMenu failed");
    expect(res.data.isActive).toBe(true);

    const audit = await findAudit(tenantId, "menu.activated");
    expect(audit).toBeDefined();
    expect(audit?.entityId).toBe(created.data.id);
    expect(audit?.actorUserId).toBe(actorId);
  });

  it("deactivateMenu → audit menu.deactivated", async () => {
    const tenantId = await seedTenant();
    const actorId = await seedUser();

    const created = await createMenu(tenantId, { name: "Aperitivi" }, actorId);
    if (!created.ok) throw new Error("createMenu failed");
    const act = await activateMenu(tenantId, created.data.id, actorId);
    if (!act.ok) throw new Error("activateMenu failed");

    const res = await deactivateMenu(tenantId, created.data.id, actorId);
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error("deactivateMenu failed");
    expect(res.data.isActive).toBe(false);

    const audit = await findAudit(tenantId, "menu.deactivated");
    expect(audit).toBeDefined();
    expect(audit?.entityId).toBe(created.data.id);
    expect(audit?.actorUserId).toBe(actorId);
  });

  it("archiveMenu → audit menu.archived", async () => {
    const tenantId = await seedTenant();
    const actorId = await seedUser();

    // Non si può archiviare un menù attivo: creo (inattivo di default) e archivio.
    const created = await createMenu(tenantId, { name: "Stagionale" }, actorId);
    if (!created.ok) throw new Error("createMenu failed");

    const res = await archiveMenu(tenantId, created.data.id, actorId);
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error("archiveMenu failed");
    expect(res.data.archivedAt).not.toBeNull();

    const audit = await findAudit(tenantId, "menu.archived");
    expect(audit).toBeDefined();
    expect(audit?.entityId).toBe(created.data.id);
    expect(audit?.actorUserId).toBe(actorId);
  });
});
