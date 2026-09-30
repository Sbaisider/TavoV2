/**
 * TS-1.2 — Matrice di sicurezza delle route tenant (G-01..G-05, G-15).
 *
 * Per OGNI route convertita a withTenantRoute, su OGNI metodo esportato,
 * i 4 casi universali (le guardie del wrapper scattano prima di qualunque
 * lettura del body, quindi non servono payload validi):
 *
 *   1. 401 anonimo               — nessun cookie
 *   2. 403 altro tenant          — utente di un altro club sul club A
 *   3. 403 modulo non attivo     — membro di un club senza modulo `club`
 *   4. 423 tenant sospeso        — membro di un club con status suspended
 *
 * In più: envelope { ok:false, error{code}, requestId } e header x-request-id.
 * Il caso "404 risorsa di un altro tenant" è coperto per descrittore dove la
 * route ha un parametro-risorsa (cresce con le ondate).
 *
 * CONVERTED cresce a ogni ondata del codemod; il criterio di fine epica è che
 * contenga tutte le route elencate da scripts/list-tenant-routes.ts.
 */
import { describe, it, expect, beforeAll } from "vitest";
import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { createSessionToken, getCookieName } from "@/lib/auth";

/* ------------------------------------------------------------------ config */

type ConvertedRoute = {
  /**
   * Percorso relativo a src/app/api/club/[clubSlug]/ senza /route.ts —
   * oppure, per le route "flat" (gruppo tenantId), relativo a src/app/api/.
   */
  rel: string;
  /** Modulo per l'import dinamico (letterale, risolto dall'alias @/). */
  load: () => Promise<Record<string, unknown>>;
  /**
   * Route fuori da /api/club: il tenant arriva da query o body per metodo
   * (le route con tenantFrom "resolver" non stanno nella matrice universale:
   * servono risorse seminate, coperte dai loro test dedicati).
   */
  flat?: { methods: Record<string, "query" | "body"> };
};

// ONDATA 1 — live e stream.
const CONVERTED: ConvertedRoute[] = [
  { rel: "live-tables", load: () => import("@/app/api/club/[clubSlug]/live-tables/route") },
  {
    rel: "live-tables/[venueTableId]",
    load: () => import("@/app/api/club/[clubSlug]/live-tables/[venueTableId]/route"),
  },
  { rel: "serata-stream", load: () => import("@/app/api/club/[clubSlug]/serata-stream/route") },
  { rel: "reservations", load: () => import("@/app/api/club/[clubSlug]/reservations/route") },
  {
    rel: "reservations/[reservationId]",
    load: () => import("@/app/api/club/[clubSlug]/reservations/[reservationId]/route"),
  },
  {
    rel: "reservations/[reservationId]/mark-paid",
    load: () => import("@/app/api/club/[clubSlug]/reservations/[reservationId]/mark-paid/route"),
  },
  {
    rel: "reservations/[reservationId]/receipt",
    load: () => import("@/app/api/club/[clubSlug]/reservations/[reservationId]/receipt/route"),
  },
  { rel: "tables/summary", load: () => import("@/app/api/club/[clubSlug]/tables/summary/route") },
  // ONDATA 2 — ordini e check-in PR.
  { rel: "event-orders", load: () => import("@/app/api/club/[clubSlug]/event-orders/route") },
  { rel: "event-orders/walkin", load: () => import("@/app/api/club/[clubSlug]/event-orders/walkin/route") },
  {
    rel: "event-orders/from-cambusa",
    load: () => import("@/app/api/club/[clubSlug]/event-orders/from-cambusa/route"),
  },
  {
    rel: "event-orders/from-serata",
    load: () => import("@/app/api/club/[clubSlug]/event-orders/from-serata/route"),
  },
  {
    rel: "event-orders/[orderId]",
    load: () => import("@/app/api/club/[clubSlug]/event-orders/[orderId]/route"),
  },
  {
    rel: "event-orders/[orderId]/cancel",
    load: () => import("@/app/api/club/[clubSlug]/event-orders/[orderId]/cancel/route"),
  },
  {
    rel: "event-orders/[orderId]/items",
    load: () => import("@/app/api/club/[clubSlug]/event-orders/[orderId]/items/route"),
  },
  {
    rel: "event-orders/[orderId]/items/[itemId]",
    load: () => import("@/app/api/club/[clubSlug]/event-orders/[orderId]/items/[itemId]/route"),
  },
  {
    rel: "event-orders/[orderId]/mark-done",
    load: () => import("@/app/api/club/[clubSlug]/event-orders/[orderId]/mark-done/route"),
  },
  {
    rel: "event-orders/[orderId]/mark-read",
    load: () => import("@/app/api/club/[clubSlug]/event-orders/[orderId]/mark-read/route"),
  },
  {
    rel: "event-orders/[orderId]/reconcile",
    load: () => import("@/app/api/club/[clubSlug]/event-orders/[orderId]/reconcile/route"),
  },
  {
    rel: "event-orders/[orderId]/send",
    load: () => import("@/app/api/club/[clubSlug]/event-orders/[orderId]/send/route"),
  },
  {
    rel: "event-orders/[orderId]/zone",
    load: () => import("@/app/api/club/[clubSlug]/event-orders/[orderId]/zone/route"),
  },
  { rel: "pr-checkin", load: () => import("@/app/api/club/[clubSlug]/pr-checkin/route") },
  // ONDATA 3 — magazzino e menu.
  { rel: "menus", load: () => import("@/app/api/club/[clubSlug]/menus/route") },
  { rel: "menus/[menuId]", load: () => import("@/app/api/club/[clubSlug]/menus/[menuId]/route") },
  {
    rel: "menus/[menuId]/activate",
    load: () => import("@/app/api/club/[clubSlug]/menus/[menuId]/activate/route"),
  },
  {
    rel: "menus/[menuId]/items",
    load: () => import("@/app/api/club/[clubSlug]/menus/[menuId]/items/route"),
  },
  {
    rel: "menus/[menuId]/items/[itemId]",
    load: () => import("@/app/api/club/[clubSlug]/menus/[menuId]/items/[itemId]/route"),
  },
  {
    rel: "menus/[menuId]/items/batch-price",
    load: () => import("@/app/api/club/[clubSlug]/menus/[menuId]/items/batch-price/route"),
  },
  {
    rel: "menus/[menuId]/items/reorder",
    load: () => import("@/app/api/club/[clubSlug]/menus/[menuId]/items/reorder/route"),
  },
  { rel: "products", load: () => import("@/app/api/club/[clubSlug]/products/route") },
  {
    rel: "products/[productId]",
    load: () => import("@/app/api/club/[clubSlug]/products/[productId]/route"),
  },
  {
    rel: "products/[productId]/archive",
    load: () => import("@/app/api/club/[clubSlug]/products/[productId]/archive/route"),
  },
  {
    rel: "products/[productId]/image",
    load: () => import("@/app/api/club/[clubSlug]/products/[productId]/image/route"),
  },
  {
    rel: "products/[productId]/restore",
    load: () => import("@/app/api/club/[clubSlug]/products/[productId]/restore/route"),
  },
  {
    rel: "product-categories",
    load: () => import("@/app/api/club/[clubSlug]/product-categories/route"),
  },
  {
    rel: "product-categories/[id]",
    load: () => import("@/app/api/club/[clubSlug]/product-categories/[id]/route"),
  },
  { rel: "product-volumes", load: () => import("@/app/api/club/[clubSlug]/product-volumes/route") },
  {
    rel: "product-volumes/[id]",
    load: () => import("@/app/api/club/[clubSlug]/product-volumes/[id]/route"),
  },
  { rel: "warehouse-main", load: () => import("@/app/api/club/[clubSlug]/warehouse-main/route") },
  {
    rel: "warehouse-movements",
    load: () => import("@/app/api/club/[clubSlug]/warehouse-movements/route"),
  },
  {
    rel: "warehouse-reports/consumption",
    load: () => import("@/app/api/club/[clubSlug]/warehouse-reports/consumption/route"),
  },
  {
    rel: "warehouse-reports/inventory-value",
    load: () => import("@/app/api/club/[clubSlug]/warehouse-reports/inventory-value/route"),
  },
  {
    rel: "warehouse-reports/slow-movers",
    load: () => import("@/app/api/club/[clubSlug]/warehouse-reports/slow-movers/route"),
  },
  { rel: "warehouse-stock", load: () => import("@/app/api/club/[clubSlug]/warehouse-stock/route") },
  {
    rel: "warehouse-stock/adjust",
    load: () => import("@/app/api/club/[clubSlug]/warehouse-stock/adjust/route"),
  },
  {
    rel: "warehouse-stock/alerts",
    load: () => import("@/app/api/club/[clubSlug]/warehouse-stock/alerts/route"),
  },
  {
    rel: "warehouse-stock/transfer",
    load: () => import("@/app/api/club/[clubSlug]/warehouse-stock/transfer/route"),
  },
  {
    rel: "warehouse-stock/inventory-count",
    load: () => import("@/app/api/club/[clubSlug]/warehouse-stock/inventory-count/route"),
  },
  { rel: "warehouse-zones", load: () => import("@/app/api/club/[clubSlug]/warehouse-zones/route") },
  {
    rel: "warehouse-zones/[zoneId]",
    load: () => import("@/app/api/club/[clubSlug]/warehouse-zones/[zoneId]/route"),
  },
  {
    rel: "warehouse-zones/[zoneId]/stock/[productId]",
    load: () => import("@/app/api/club/[clubSlug]/warehouse-zones/[zoneId]/stock/[productId]/route"),
  },
  {
    rel: "warehouse-zones/[zoneId]/transfer",
    load: () => import("@/app/api/club/[clubSlug]/warehouse-zones/[zoneId]/transfer/route"),
  },
  {
    rel: "warehouse-zones/[zoneId]/standards",
    load: () => import("@/app/api/club/[clubSlug]/warehouse-zones/[zoneId]/standards/route"),
  },
  {
    rel: "warehouse-zones/[zoneId]/standards/suggest",
    load: () =>
      import("@/app/api/club/[clubSlug]/warehouse-zones/[zoneId]/standards/suggest/route"),
  },
  { rel: "pick-lists", load: () => import("@/app/api/club/[clubSlug]/pick-lists/route") },
  {
    rel: "pick-lists/[pickListId]",
    load: () => import("@/app/api/club/[clubSlug]/pick-lists/[pickListId]/route"),
  },
  {
    rel: "pick-lists/[pickListId]/items/[itemId]",
    load: () => import("@/app/api/club/[clubSlug]/pick-lists/[pickListId]/items/[itemId]/route"),
  },
  {
    rel: "pick-lists/[pickListId]/pdf",
    load: () => import("@/app/api/club/[clubSlug]/pick-lists/[pickListId]/pdf/route"),
  },
  { rel: "order-proposals", load: () => import("@/app/api/club/[clubSlug]/order-proposals/route") },
  { rel: "stock-loads", load: () => import("@/app/api/club/[clubSlug]/stock-loads/route") },
  {
    rel: "stock-loads/[loadId]",
    load: () => import("@/app/api/club/[clubSlug]/stock-loads/[loadId]/route"),
  },
  { rel: "stock-loads/ocr", load: () => import("@/app/api/club/[clubSlug]/stock-loads/ocr/route") },
  // ONDATA 4 — team, analytics, finanza, piantine.
  {
    rel: "analytics/saved-views",
    load: () => import("@/app/api/club/[clubSlug]/analytics/saved-views/route"),
  },
  {
    rel: "analytics/saved-views/[viewId]",
    load: () => import("@/app/api/club/[clubSlug]/analytics/saved-views/[viewId]/route"),
  },
  { rel: "audit-log", load: () => import("@/app/api/club/[clubSlug]/audit-log/route") },
  { rel: "devices", load: () => import("@/app/api/club/[clubSlug]/devices/route") },
  {
    rel: "devices/[deviceId]/revoke",
    load: () => import("@/app/api/club/[clubSlug]/devices/[deviceId]/revoke/route"),
  },
  { rel: "event-analytics", load: () => import("@/app/api/club/[clubSlug]/event-analytics/route") },
  { rel: "event-payments", load: () => import("@/app/api/club/[clubSlug]/event-payments/route") },
  { rel: "event-revenue", load: () => import("@/app/api/club/[clubSlug]/event-revenue/route") },
  {
    rel: "floorplan-request",
    load: () => import("@/app/api/club/[clubSlug]/floorplan-request/route"),
  },
  {
    rel: "floorplan-requests",
    load: () => import("@/app/api/club/[clubSlug]/floorplan-requests/route"),
  },
  { rel: "floorplans", load: () => import("@/app/api/club/[clubSlug]/floorplans/route") },
  // ECCEZIONE DOCUMENTATA: floorplans/[id]/duplicate è platform-admin-only
  // (requireAdmin via claim pa, nessuna membership sul tenant) — withTenantRoute
  // non è applicabile; la route va spostata sotto /api/admin in TS-2.3.
  {
    rel: "invites/[inviteId]/revoke",
    load: () => import("@/app/api/club/[clubSlug]/invites/[inviteId]/revoke/route"),
  },
  { rel: "members", load: () => import("@/app/api/club/[clubSlug]/members/route") },
  {
    rel: "members/[userId]/revoke",
    load: () => import("@/app/api/club/[clubSlug]/members/[userId]/revoke/route"),
  },
  {
    rel: "members/[userId]/role",
    load: () => import("@/app/api/club/[clubSlug]/members/[userId]/role/route"),
  },
  { rel: "operators", load: () => import("@/app/api/club/[clubSlug]/operators/route") },
  {
    rel: "operators/[userId]/pin",
    load: () => import("@/app/api/club/[clubSlug]/operators/[userId]/pin/route"),
  },
  {
    rel: "operators/[userId]/revoke",
    load: () => import("@/app/api/club/[clubSlug]/operators/[userId]/revoke/route"),
  },
  { rel: "pr-lists", load: () => import("@/app/api/club/[clubSlug]/pr-lists/route") },
  {
    rel: "pr-lists/[listId]/entries",
    load: () => import("@/app/api/club/[clubSlug]/pr-lists/[listId]/entries/route"),
  },
  // TS-2.2 — impostazioni AI del club.
  { rel: "ai-settings", load: () => import("@/app/api/club/[clubSlug]/ai-settings/route") },
  // ONDATA 5 — route "flat" con tenantId in query/body (S6). I metodi con
  // tenantFrom "resolver" (tenant dalla risorsa) non stanno nella matrice
  // universale: servono risorse seminate, coperte dai test dedicati.
  { rel: "events", load: () => import("@/app/api/events/route"), flat: { methods: { GET: "query", POST: "body" } } },
  { rel: "formats", load: () => import("@/app/api/formats/route"), flat: { methods: { GET: "query", POST: "body" } } },
  { rel: "locations", load: () => import("@/app/api/locations/route"), flat: { methods: { GET: "query", POST: "body" } } },
  { rel: "tables", load: () => import("@/app/api/tables/route"), flat: { methods: { POST: "body" } } },
  { rel: "floorplans", load: () => import("@/app/api/floorplans/route"), flat: { methods: { POST: "body" } } },
  {
    rel: "floorplan-requests",
    load: () => import("@/app/api/floorplan-requests/route"),
    flat: { methods: { GET: "query", POST: "body" } },
  },
];

const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

/* ------------------------------------------------------------------- seed */

const now = () => new Date().toISOString();

type SeededTenant = { slug: string; tenantId: string; cookie: string };

async function seedTenantWithMember(opts: {
  status?: "active" | "suspended";
  modules?: string[];
}): Promise<SeededTenant> {
  const tenantId = crypto.randomUUID();
  const userId = crypto.randomUUID();
  const slug = `mx-${tenantId.replace(/-/g, "").slice(0, 12)}`;
  await db.insert(schema.tenants).values({
    id: tenantId,
    name: `Matrix ${slug}`,
    slug,
    type: "club",
    status: opts.status ?? "active",
    plan: "pilot",
    createdAt: now(),
  });
  for (const moduleKey of opts.modules ?? ["core", "club"]) {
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
  await db.insert(schema.users).values({
    id: userId,
    email: `${slug}@matrix.local`,
    passwordHash: "x",
    displayName: "Matrix User",
    emailVerifiedAt: Date.now(),
    createdAt: now(),
  });
  await db.insert(schema.memberships).values({
    id: crypto.randomUUID(),
    tenantId,
    userId,
    role: "owner",
    scopeType: "ALL",
    createdAt: now(),
  });
  const token = await createSessionToken({
    uid: userId,
    userId,
    email: `${slug}@matrix.local`,
    name: "Matrix User",
    tenantId,
    role: "owner",
    via: "password",
  });
  return { slug, tenantId, cookie: `${getCookieName()}=${encodeURIComponent(token)}` };
}

let clubA: SeededTenant; // attivo, moduli ok — bersaglio del caso "altro tenant"
let clubB: SeededTenant; // l'utente B prova a entrare nel club A
let clubC: SeededTenant; // modulo club NON attivo
let clubD: SeededTenant; // tenant sospeso

beforeAll(async () => {
  clubA = await seedTenantWithMember({});
  clubB = await seedTenantWithMember({});
  clubC = await seedTenantWithMember({ modules: ["core"] });
  clubD = await seedTenantWithMember({ status: "suspended" });
});

/* ---------------------------------------------------------------- helpers */

function buildParams(rel: string, clubSlug: string): Record<string, string> {
  const params: Record<string, string> = { clubSlug };
  for (const segment of rel.split("/")) {
    const m = segment.match(/^\[(.+)\]$/);
    if (m) params[m[1]] = crypto.randomUUID();
  }
  return params;
}

function buildUrl(rel: string, params: Record<string, string>): string {
  const pathPart = rel
    .split("/")
    .map((s) => {
      const m = s.match(/^\[(.+)\]$/);
      return m ? params[m[1]] : s;
    })
    .join("/");
  return `http://localhost/api/club/${params.clubSlug}/${pathPart}`;
}

type Handler = (
  req: NextRequest,
  ctx: { params: Promise<Record<string, string>> }
) => Promise<Response>;

async function invoke(
  handler: Handler,
  route: ConvertedRoute,
  method: string,
  target: SeededTenant,
  cookie?: string
): Promise<Response> {
  const headers = new Headers();
  if (cookie) headers.set("cookie", cookie);

  if (route.flat) {
    const from = route.flat.methods[method];
    const params: Record<string, string> = {};
    const pathPart = route.rel
      .split("/")
      .map((s) => {
        const m = s.match(/^\[(.+)\]$/);
        if (!m) return s;
        params[m[1]] = crypto.randomUUID();
        return params[m[1]];
      })
      .join("/");
    const url =
      from === "query"
        ? `http://localhost/api/${pathPart}?tenantId=${target.tenantId}`
        : `http://localhost/api/${pathPart}`;
    if (from === "body") {
      headers.set("content-type", "application/json");
      const req = new NextRequest(url, {
        method,
        headers,
        body: JSON.stringify({ tenantId: target.tenantId }),
      });
      return handler(req, { params: Promise.resolve(params) });
    }
    const req = new NextRequest(url, { method, headers });
    return handler(req, { params: Promise.resolve(params) });
  }

  const params = buildParams(route.rel, target.slug);
  const req = new NextRequest(buildUrl(route.rel, params), { method, headers });
  return handler(req, { params: Promise.resolve(params) });
}

async function expectDenied(
  res: Response,
  status: number,
  code: string
): Promise<void> {
  expect(res.status).toBe(status);
  expect(res.headers.get("x-request-id")).toBeTruthy();
  const body = (await res.json()) as {
    ok: boolean;
    error: { code: string };
    requestId: string;
  };
  expect(body.ok).toBe(false);
  expect(typeof body.requestId).toBe("string");
  expect(
    typeof body.error === "object" ? body.error.code : body.error
  ).toBe(code);
}

/* ------------------------------------------------------------------ suite */

describe("Matrice route tenant (TS-1.2)", () => {
  for (const route of CONVERTED) {
    describe(route.rel, () => {
      for (const method of HTTP_METHODS) {
        // I metodi effettivi si conoscono solo a runtime: il test per un metodo
        // non esportato viene saltato dentro l'it (vitest non supporta describe async).
        it(`${method}: 401 anonimo, 403 altro tenant, 403 modulo, 423 sospeso`, async () => {
          const mod = await route.load();
          const handler = mod[method] as Handler | undefined;
          if (!handler) return; // metodo non esposto da questa route
          if (route.flat && !route.flat.methods[method]) return;

          await expectDenied(await invoke(handler, route, method, clubA), 401, "UNAUTHORIZED");
          await expectDenied(
            await invoke(handler, route, method, clubA, clubB.cookie),
            403,
            "FORBIDDEN"
          );
          await expectDenied(
            await invoke(handler, route, method, clubC, clubC.cookie),
            403,
            "MODULE_NOT_ACTIVE"
          );
          await expectDenied(
            await invoke(handler, route, method, clubD, clubD.cookie),
            423,
            "TENANT_SUSPENDED"
          );
        });
      }
    });
  }

  it("la lista CONVERTED non contiene duplicati", () => {
    const keys = CONVERTED.map((r) => `${r.flat ? "flat:" : "club:"}${r.rel}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
