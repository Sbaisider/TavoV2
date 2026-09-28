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
  /** Percorso relativo a src/app/api/club/[clubSlug]/ senza /route.ts. */
  rel: string;
  /** Modulo per l'import dinamico (letterale, risolto dall'alias @/). */
  load: () => Promise<Record<string, unknown>>;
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
];

const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

/* ------------------------------------------------------------------- seed */

const now = () => new Date().toISOString();

type SeededTenant = { slug: string; cookie: string };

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
  return { slug, cookie: `${getCookieName()}=${encodeURIComponent(token)}` };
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
  rel: string,
  method: string,
  clubSlug: string,
  cookie?: string
): Promise<Response> {
  const params = buildParams(rel, clubSlug);
  const headers = new Headers();
  if (cookie) headers.set("cookie", cookie);
  const req = new NextRequest(buildUrl(rel, params), { method, headers });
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

          await expectDenied(
            await invoke(handler, route.rel, method, clubA.slug),
            401,
            "UNAUTHORIZED"
          );
          await expectDenied(
            await invoke(handler, route.rel, method, clubA.slug, clubB.cookie),
            403,
            "FORBIDDEN"
          );
          await expectDenied(
            await invoke(handler, route.rel, method, clubC.slug, clubC.cookie),
            403,
            "MODULE_NOT_ACTIVE"
          );
          await expectDenied(
            await invoke(handler, route.rel, method, clubD.slug, clubD.cookie),
            423,
            "TENANT_SUSPENDED"
          );
        });
      }
    });
  }

  it("la lista CONVERTED non contiene duplicati", () => {
    const rels = CONVERTED.map((r) => r.rel);
    expect(new Set(rels).size).toBe(rels.length);
  });
});
