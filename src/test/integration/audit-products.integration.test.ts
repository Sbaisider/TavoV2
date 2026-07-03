/**
 * Audit catalogo prodotti (A3): createProduct / updateProduct / archiveProduct
 * scrivono una riga su audit_log (entity_type "product"). Best-effort, ma in
 * happy-path la riga deve esistere. Le query sono sempre scoped al tenantId del
 * test perché audit_log accumula righe nel DB condiviso.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { and, eq } from "drizzle-orm";

import { db } from "@/db";
import * as schema from "@/db/schema";
import * as productsService from "@/services/products.service";

const url = process.env.DATABASE_URL ?? "";
if (!url.includes("tavo-reservations-integration")) {
  throw new Error("Expected DATABASE_URL from vitest-setup (clone of data/sqlite.db).");
}

const nowIso = () => new Date().toISOString();
const uniqEmail = (p: string) => `${p}-${crypto.randomUUID()}@test.local`;

async function seedTenant(): Promise<string> {
  const tenantId = crypto.randomUUID();
  const slug = `int-prodaudit-${tenantId.replace(/-/g, "").slice(0, 12)}`;
  await db.insert(schema.tenants).values({
    id: tenantId,
    name: "Product Audit Club",
    slug,
    type: "club",
    status: "active",
    plan: "test",
    createdAt: nowIso(),
  });
  return tenantId;
}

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

async function seedCategory(tenantId: string, name: string): Promise<void> {
  const t = nowIso();
  await db.insert(schema.productCategories).values({
    id: crypto.randomUUID(),
    tenantId,
    name,
    sortOrder: 0,
    active: true,
    createdAt: t,
    updatedAt: t,
  });
}

async function findAudit(tenantId: string, action: string) {
  return db.query.auditLog.findFirst({
    where: and(eq(schema.auditLog.tenantId, tenantId), eq(schema.auditLog.action, action)),
  });
}

describe("audit catalogo prodotti: create / update / archive", () => {
  beforeAll(() => {
    if (!(process.env.DATABASE_URL ?? "").includes("tavo-reservations-integration")) {
      throw new Error("Wrong DATABASE_URL for integration test");
    }
  });

  it("createProduct → audit product.created", async () => {
    const tenantId = await seedTenant();
    const actorId = await seedUser(uniqEmail("owner"));
    await seedCategory(tenantId, "Distillati");

    const res = await productsService.createProduct(
      tenantId,
      { name: "Gin Tonic", category: "Distillati", defaultPriceCents: 800, packSize: 6 },
      actorId
    );
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error("createProduct failed");

    const row = await findAudit(tenantId, "product.created");
    expect(row).toBeDefined();
    expect(row?.entityType).toBe("product");
    expect(row?.entityId).toBe(res.data.id);
    expect(row?.actorUserId).toBe(actorId);
    const meta = JSON.parse(row?.metaJson ?? "{}");
    expect(meta.name).toBe("Gin Tonic");
    expect(meta.category).toBe("Distillati");
    expect(meta.defaultPriceCents).toBe(800);
  });

  it("updateProduct (name + price) → audit product.updated con before/after", async () => {
    const tenantId = await seedTenant();
    const actorId = await seedUser(uniqEmail("owner"));
    await seedCategory(tenantId, "Birre");

    const created = await productsService.createProduct(
      tenantId,
      { name: "Birra Chiara", category: "Birre", defaultPriceCents: 500 },
      actorId
    );
    if (!created.ok) throw new Error("createProduct failed");

    const upd = await productsService.updateProduct(
      tenantId,
      created.data.id,
      { name: "Birra Bionda", defaultPriceCents: 600 },
      actorId
    );
    expect(upd.ok).toBe(true);
    if (!upd.ok) throw new Error("updateProduct failed");

    const row = await findAudit(tenantId, "product.updated");
    expect(row).toBeDefined();
    expect(row?.entityType).toBe("product");
    expect(row?.entityId).toBe(created.data.id);
    expect(row?.actorUserId).toBe(actorId);
    const meta = JSON.parse(row?.metaJson ?? "{}");
    expect(meta.changedFields).toContain("name");
    expect(meta.changedFields).toContain("defaultPriceCents");
    expect(meta.before.name).toBe("Birra Chiara");
    expect(meta.after.name).toBe("Birra Bionda");
    expect(meta.before.defaultPriceCents).toBe(500);
    expect(meta.after.defaultPriceCents).toBe(600);
  });

  it("archiveProduct → audit product.archived", async () => {
    const tenantId = await seedTenant();
    const actorId = await seedUser(uniqEmail("owner"));
    await seedCategory(tenantId, "Soft");

    const created = await productsService.createProduct(
      tenantId,
      { name: "Acqua Naturale", category: "Soft", defaultPriceCents: 200 },
      actorId
    );
    if (!created.ok) throw new Error("createProduct failed");

    const arch = await productsService.archiveProduct(tenantId, created.data.id, actorId);
    expect(arch.ok).toBe(true);

    const row = await findAudit(tenantId, "product.archived");
    expect(row).toBeDefined();
    expect(row?.entityType).toBe("product");
    expect(row?.entityId).toBe(created.data.id);
    expect(row?.actorUserId).toBe(actorId);
    const meta = JSON.parse(row?.metaJson ?? "{}");
    expect(meta.name).toBe("Acqua Naturale");
    expect(meta.category).toBe("Soft");
  });
});
