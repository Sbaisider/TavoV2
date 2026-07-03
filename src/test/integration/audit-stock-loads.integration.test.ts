/**
 * Audit magazzino — carichi (A2): assert una riga audit_log per ogni mutazione
 * di stock-loads (createLoad → "stock_load.created", deleteLoad → "stock_load.deleted").
 * Le query su audit_log sono SEMPRE scoped al tenantId del test (righe condivise nel DB).
 */
import { describe, it, expect, beforeAll } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { createLoad, deleteLoad } from "@/services/stock-loads.service";
import { seedTenantLocationsOpenEventAndVenueTables } from "./reservations-domain.fixtures";

const now = () => new Date().toISOString();

async function seedUser(): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(schema.users).values({
    id,
    email: `int-stockload-${id.slice(0, 8)}@test.local`,
    passwordHash: "x",
    displayName: "Stock Load Tester",
    createdAt: now(),
  });
  return id;
}

async function findAudit(tenantId: string, action: string) {
  return db.query.auditLog.findFirst({
    where: and(eq(schema.auditLog.tenantId, tenantId), eq(schema.auditLog.action, action)),
  });
}

describe("audit stock-loads (integration)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  it("createLoad → audit stock_load.created; deleteLoad → audit stock_load.deleted", async () => {
    // La fixture fornisce un tenant con almeno una sede (serve per il magazzino centrale).
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();

    // Riga "new": createLoad crea categoria + prodotto inline → niente seed prodotti.
    const productName = `Prodotto carico ${crypto.randomUUID().slice(0, 8)}`;
    const created = await createLoad(fx.tenantId, userId, {
      supplierName: "Fornitore Test",
      documentRef: "BOLLA-001",
      notes: null,
      lines: [
        {
          kind: "new",
          quantity: 6,
          newProduct: {
            name: productName,
            category: `Cat-${crypto.randomUUID().slice(0, 8)}`,
          },
        },
      ],
    });
    expect(created.ok).toBe(true);
    if (!created.ok) throw new Error(`createLoad failed: ${created.message}`);
    const loadId = created.data.id;

    const createdAudit = await findAudit(fx.tenantId, "stock_load.created");
    expect(createdAudit).toBeDefined();
    expect(createdAudit?.entityType).toBe("stock_load");
    expect(createdAudit?.entityId).toBe(loadId);
    expect(createdAudit?.actorUserId).toBe(userId);
    const createdMeta = JSON.parse(createdAudit?.metaJson ?? "{}");
    expect(createdMeta.totalQuantity).toBe(6);
    expect(createdMeta.lineCount).toBe(1);

    // Reverse op: nessuna unità smistata → deleteLoad riesce e audita.
    const deleted = await deleteLoad(fx.tenantId, loadId, userId);
    expect(deleted.ok).toBe(true);

    const deletedAudit = await findAudit(fx.tenantId, "stock_load.deleted");
    expect(deletedAudit).toBeDefined();
    expect(deletedAudit?.entityType).toBe("stock_load");
    expect(deletedAudit?.entityId).toBe(loadId);
    expect(deletedAudit?.actorUserId).toBe(userId);
    const deletedMeta = JSON.parse(deletedAudit?.metaJson ?? "{}");
    expect(deletedMeta.emptyLoad).toBe(false);
    expect(deletedMeta.productCount).toBe(1);
    expect(deletedMeta.totalQuantityRemoved).toBe(6);
  });
});
