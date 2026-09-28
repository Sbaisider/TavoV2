/**
 * TS-1.1 — Entitlement: servizio, layout club e primo enforcement.
 *
 * Copre i criteri di accettazione dell'epica (l'enforcement su TUTTE le API
 * arriva col codemod di TS-1.2):
 *   - modulo club disattivato → requireModule('club') = MODULE_NOT_ACTIVE e il
 *     layout mostra "Modulo non incluso nel piano";
 *   - tenant suspended → TENANT_SUSPENDED e il layout mostra "Account sospeso";
 *   - locations.max raggiunto → POST /api/locations risponde 409 LIMIT_REACHED;
 *   - feature di piano e override per tenant (club.ocr_bolle sulla route OCR).
 */
import { describe, it, expect, beforeAll, vi } from "vitest";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { createSessionToken, getCookieName } from "@/lib/auth";
import {
  requireModule,
  requireFeature,
  checkLimit,
} from "@/modules/core/entitlements/entitlements.service";

// Il layout usa requireSession (cookie store di Next) e requireMembership:
// per testarlo come funzione li mockiamo; tenant ed entitlement restano REALI.
vi.mock("@/lib/auth", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/lib/auth")>();
  return {
    ...mod,
    requireSession: vi.fn(async () => ({
      uid: "layout-user",
      email: "layout@test.local",
      name: "Layout",
      tenantId: "x",
      role: "owner",
    })),
  };
});
vi.mock("@/lib/rbac", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/lib/rbac")>();
  return {
    ...mod,
    requireMembership: vi.fn(async () => ({
      membership: { id: "m", role: "owner", tenantId: "x", scope: { scopeType: "ALL" } },
    })),
  };
});

import ClubSlugLayout from "@/app/app/club/[clubSlug]/layout";
import { POST as locationsPOST } from "@/app/api/locations/route";

const now = () => new Date().toISOString();

async function seedTenant(opts?: {
  status?: "trial" | "active" | "past_due" | "suspended" | "cancelled";
  plan?: string;
  withClubModule?: boolean;
}): Promise<{ tenantId: string; slug: string }> {
  const tenantId = crypto.randomUUID();
  const slug = `ent-${tenantId.replace(/-/g, "").slice(0, 12)}`;
  await db.insert(schema.tenants).values({
    id: tenantId,
    name: "Entitlements Club",
    slug,
    type: "club",
    status: opts?.status ?? "active",
    plan: opts?.plan ?? "pilot",
    createdAt: now(),
  });
  if (opts?.withClubModule !== false) {
    for (const moduleKey of ["core", "club"] as const) {
      await db.insert(schema.tenantModules).values({
        id: crypto.randomUUID(),
        tenantId,
        moduleKey,
        status: "active",
        activatedAt: now(),
        source: "manual",
        createdAt: now(),
        updatedAt: now(),
      });
    }
  }
  return { tenantId, slug };
}

async function seedOwnerWithSession(tenantId: string): Promise<string> {
  const userId = crypto.randomUUID();
  await db.insert(schema.users).values({
    id: userId,
    email: `ent-${userId.slice(0, 8)}@test.local`,
    passwordHash: "x",
    displayName: "Ent Owner",
    createdAt: now(),
  });
  await db.insert(schema.memberships).values({
    id: crypto.randomUUID(),
    tenantId,
    userId,
    role: "owner",
    scopeType: "ALL",
    scopeLocationIdsJson: null,
    createdAt: now(),
    revokedAt: null,
  });
  const token = await createSessionToken({
    uid: userId,
    userId,
    email: `ent-${userId.slice(0, 8)}@test.local`,
    name: "Ent Owner",
    tenantId,
    role: "owner",
  });
  return `${getCookieName()}=${encodeURIComponent(token)}`;
}

async function renderLayout(slug: string): Promise<string> {
  const el = await ClubSlugLayout({
    children: null,
    params: Promise.resolve({ clubSlug: slug }),
  });
  return renderToStaticMarkup(el as React.ReactElement);
}

describe("Entitlements (TS-1.1)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  it("il seed della migrazione ha creato il piano pilot con moduli e feature", async () => {
    const plan = await db.query.plans.findFirst({ where: (p, { eq }) => eq(p.code, "pilot") });
    expect(plan).toBeDefined();
    const features = await db.query.planFeatures.findMany({
      where: (f, { eq }) => eq(f.planId, plan!.id),
    });
    const keys = features.map((f) => f.featureKey).sort();
    // TS-2.1 aggiunge le chiavi AI al pilot (0002_ai_gateway).
    expect(keys).toEqual([
      "ai.enabled",
      "ai.monthly_budget_cents",
      "ai.provider.anthropic",
      "club.floorplan",
      "club.ocr_bolle",
      "core.analytics.export",
    ]);
  });

  it("modulo club non attivo → MODULE_NOT_ACTIVE 403", async () => {
    const { tenantId } = await seedTenant({ withClubModule: false });
    const res = await requireModule(tenantId, "club");
    expect(res).toMatchObject({ ok: false, code: "MODULE_NOT_ACTIVE", httpStatus: 403 });
  });

  it("tenant suspended → TENANT_SUSPENDED 423 (vince sul modulo attivo)", async () => {
    const { tenantId } = await seedTenant({ status: "suspended" });
    const res = await requireModule(tenantId, "club");
    expect(res).toMatchObject({ ok: false, code: "TENANT_SUSPENDED", httpStatus: 423 });
    const limit = await checkLimit(tenantId, "locations.max", 0);
    expect(limit).toMatchObject({ ok: false, code: "TENANT_SUSPENDED" });
  });

  it("piano pilot: club.floorplan e club.ocr_bolle incluse; override disabilita", async () => {
    const { tenantId } = await seedTenant();
    expect((await requireFeature(tenantId, "club.floorplan")).ok).toBe(true);
    expect((await requireFeature(tenantId, "club.ocr_bolle")).ok).toBe(true);

    await db.insert(schema.tenantFeatureOverrides).values({
      id: crypto.randomUUID(),
      tenantId,
      featureKey: "club.ocr_bolle",
      enabled: false,
      reason: "test",
      createdAt: now(),
      updatedAt: now(),
    });
    const denied = await requireFeature(tenantId, "club.ocr_bolle");
    expect(denied).toMatchObject({ ok: false, code: "FEATURE_NOT_INCLUDED", httpStatus: 403 });
  });

  it("piano sconosciuto: moduli da tenant_modules, feature non incluse, limiti illimitati", async () => {
    const { tenantId } = await seedTenant({ plan: "test" });
    expect((await requireModule(tenantId, "club")).ok).toBe(true);
    expect((await requireFeature(tenantId, "club.floorplan")).ok).toBe(false);
    expect((await checkLimit(tenantId, "reservations.monthly_max", 10_000)).ok).toBe(true);
  });

  it("layout club: modulo non attivo → pagina 'Modulo non incluso nel piano'", async () => {
    const { slug } = await seedTenant({ withClubModule: false });
    const html = await renderLayout(slug);
    expect(html).toContain("Modulo non incluso nel piano");
  });

  it("layout club: tenant suspended → pagina 'Account sospeso'", async () => {
    const { slug } = await seedTenant({ status: "suspended" });
    const html = await renderLayout(slug);
    expect(html).toContain("Account sospeso");
  });

  it("locations.max raggiunto → POST /api/locations risponde 409 LIMIT_REACHED", async () => {
    const { tenantId } = await seedTenant();
    const cookie = await seedOwnerWithSession(tenantId);
    await db.insert(schema.tenantFeatureOverrides).values({
      id: crypto.randomUUID(),
      tenantId,
      featureKey: "locations.max",
      limitValue: 1,
      reason: "test limite sedi",
      createdAt: now(),
      updatedAt: now(),
    });
    await db.insert(schema.locations).values({
      id: crypto.randomUUID(),
      tenantId,
      name: "Sede Uno",
      slug: `sede-${tenantId.slice(0, 8)}`,
      timezone: "Europe/Rome",
      isActive: true,
      createdAt: now(),
      updatedAt: now(),
    });

    const headers = new Headers({ "content-type": "application/json", cookie });
    const res = await locationsPOST(
      new NextRequest("http://localhost/api/locations", {
        method: "POST",
        headers,
        body: JSON.stringify({ tenantId, name: "Sede Due" }),
      }),
      { params: Promise.resolve({}) }
    );
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error.code).toBe("LIMIT_REACHED");
  });
});
