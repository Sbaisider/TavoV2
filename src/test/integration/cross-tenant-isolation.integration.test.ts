/**
 * HC5 — Suite di sicurezza cross-tenant.
 *
 * Prova l'isolamento multi-tenant a livello di authorization sui route [clubSlug]:
 * un utente loggato membro del club A NON deve poter leggere/scrivere sul club B, e
 * una richiesta anonima è sempre respinta. Lo stack di guardia è uniforme su tutti i
 * route (requireAuth → findBySlug → requireMembership), quindi la verifica è uniforme:
 *
 *   - 401 senza cookie di sessione (su ogni route);
 *   - 403 quando un membro di A colpisce lo slug di B (lettura E scrittura);
 *   - controllo positivo: lo stesso membro sul PROPRIO club non è 401/403
 *     (evita il falso positivo "tutto 403");
 *   - 403 per utente loggato senza alcuna membership;
 *   - 404 su risorsa di un altro tenant richiesta col proprio slug (no resource leak).
 *
 * Chiama i route handler direttamente con una sessione JWT forgiata (niente server HTTP),
 * stesso pattern di serata-stream.integration.test.ts.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { createSessionToken, getCookieName } from "@/lib/auth";
import { seedTenantLocationsOpenEventAndVenueTables } from "./reservations-domain.fixtures";

import { GET as serataStreamGET } from "@/app/api/club/[clubSlug]/serata-stream/route";
import {
  GET as reservationsGET,
  POST as reservationsPOST,
} from "@/app/api/club/[clubSlug]/reservations/route";
import {
  GET as liveTablesGET,
  POST as liveTablesPOST,
} from "@/app/api/club/[clubSlug]/live-tables/route";
import { GET as eventOrdersGET } from "@/app/api/club/[clubSlug]/event-orders/route";
import { POST as walkinPOST } from "@/app/api/club/[clubSlug]/event-orders/walkin/route";
import { GET as auditLogGET } from "@/app/api/club/[clubSlug]/audit-log/route";

const now = () => new Date().toISOString();

// Alcuni handler (es. walkin, via withApiErrorHandling) possono restituire la response
// in modo sincrono o asincrono → accetta entrambe; il chiamante fa sempre `await`.
type RouteHandler = (
  req: NextRequest,
  ctx: { params: Promise<{ clubSlug: string }> }
) => Promise<Response> | Response;

type RouteCase = {
  name: string;
  handler: RouteHandler;
  method: "GET" | "POST";
  /** Incluso nel controllo positivo (escluso serata-stream: in success apre uno stream). */
  positiveControl: boolean;
};

const ROUTES: RouteCase[] = [
  { name: "GET /serata-stream", handler: serataStreamGET, method: "GET", positiveControl: false },
  { name: "GET /reservations", handler: reservationsGET, method: "GET", positiveControl: true },
  { name: "POST /reservations", handler: reservationsPOST, method: "POST", positiveControl: false },
  { name: "GET /live-tables", handler: liveTablesGET, method: "GET", positiveControl: true },
  { name: "POST /live-tables", handler: liveTablesPOST, method: "POST", positiveControl: false },
  { name: "GET /event-orders", handler: eventOrdersGET, method: "GET", positiveControl: true },
  { name: "POST /event-orders/walkin", handler: walkinPOST, method: "POST", positiveControl: false },
  { name: "GET /audit-log", handler: auditLogGET, method: "GET", positiveControl: true },
];

async function seedOwner(tenantId: string): Promise<string> {
  const userId = crypto.randomUUID();
  await db.insert(schema.users).values({
    id: userId,
    email: `xt-${userId.slice(0, 8)}@test.local`,
    passwordHash: "x",
    displayName: "Cross-Tenant Owner",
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
  return userId;
}

async function seedUserNoMembership(): Promise<string> {
  const userId = crypto.randomUUID();
  await db.insert(schema.users).values({
    id: userId,
    email: `xt-nm-${userId.slice(0, 8)}@test.local`,
    passwordHash: "x",
    displayName: "Cross-Tenant Outsider",
    createdAt: now(),
  });
  return userId;
}

async function sessionCookie(userId: string, tenantId: string): Promise<string> {
  const token = await createSessionToken({
    uid: userId,
    userId,
    email: `${userId.slice(0, 8)}@test.local`,
    name: "XT",
    tenantId,
    role: "owner",
  });
  return `${getCookieName()}=${encodeURIComponent(token)}`;
}

function ctx(slug: string): { params: Promise<{ clubSlug: string }> } {
  return { params: Promise.resolve({ clubSlug: slug }) };
}

function buildReq(
  method: "GET" | "POST",
  slug: string,
  opts: { cookie?: string; eventId?: string; body?: unknown } = {}
): NextRequest {
  const qs = opts.eventId ? `?eventId=${encodeURIComponent(opts.eventId)}` : "";
  const headers = new Headers();
  if (opts.cookie) headers.set("cookie", opts.cookie);
  const init: { method: string; headers: Headers; body?: string } = { method, headers };
  if (opts.body !== undefined) {
    headers.set("content-type", "application/json");
    init.body = JSON.stringify(opts.body);
  }
  return new NextRequest(`http://localhost/api/club/${slug}/__rt${qs}`, init);
}

describe("Cross-tenant isolation (HC5)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  // --- 401: nessuna sessione → respinto su OGNI route, prima di toccare il tenant. ---
  for (const r of ROUTES) {
    it(`${r.name} → 401 senza sessione`, async () => {
      const fxA = await seedTenantLocationsOpenEventAndVenueTables();
      const req = buildReq(r.method, fxA.clubSlug, {
        eventId: fxA.eventOpenId,
        body: r.method === "POST" ? { eventId: fxA.eventOpenId } : undefined,
      });
      const res = await r.handler(req, ctx(fxA.clubSlug));
      expect(res.status).toBe(401);
    });
  }

  // --- 403: membro di A che colpisce lo slug di B → negato (lettura e scrittura). ---
  for (const r of ROUTES) {
    it(`${r.name} → 403 per membro di A sul club B`, async () => {
      const fxA = await seedTenantLocationsOpenEventAndVenueTables();
      const fxB = await seedTenantLocationsOpenEventAndVenueTables();
      const userA = await seedOwner(fxA.tenantId);
      const cookieA = await sessionCookie(userA, fxA.tenantId);
      const req = buildReq(r.method, fxB.clubSlug, {
        cookie: cookieA,
        eventId: fxB.eventOpenId,
        body: r.method === "POST" ? { eventId: fxB.eventOpenId } : undefined,
      });
      const res = await r.handler(req, ctx(fxB.clubSlug));
      expect(res.status).toBe(403);
    });
  }

  // --- Controllo positivo: lo stesso membro sul PROPRIO club non è bloccato dall'auth. ---
  for (const r of ROUTES.filter((x) => x.positiveControl)) {
    it(`${r.name} → membro di A sul proprio club non è 401/403`, async () => {
      const fxA = await seedTenantLocationsOpenEventAndVenueTables();
      const userA = await seedOwner(fxA.tenantId);
      const cookieA = await sessionCookie(userA, fxA.tenantId);
      const req = buildReq(r.method, fxA.clubSlug, {
        cookie: cookieA,
        eventId: fxA.eventOpenId,
      });
      const res = await r.handler(req, ctx(fxA.clubSlug));
      expect(res.status).not.toBe(401);
      expect(res.status).not.toBe(403);
    });
  }

  // --- Utente loggato senza alcuna membership → 403 anche sul club A. ---
  it("utente senza membership → 403 sul club A", async () => {
    const fxA = await seedTenantLocationsOpenEventAndVenueTables();
    const outsider = await seedUserNoMembership();
    const cookie = await sessionCookie(outsider, fxA.tenantId);
    const res = await reservationsGET(
      buildReq("GET", fxA.clubSlug, { cookie, eventId: fxA.eventOpenId }),
      ctx(fxA.clubSlug)
    );
    expect(res.status).toBe(403);
  });

  // --- No resource leak: risorsa di B richiesta col proprio slug A → 404 (tenant mismatch). ---
  it("serata-stream: eventId di B sul club A → 404", async () => {
    const fxA = await seedTenantLocationsOpenEventAndVenueTables();
    const fxB = await seedTenantLocationsOpenEventAndVenueTables();
    const userA = await seedOwner(fxA.tenantId);
    const cookieA = await sessionCookie(userA, fxA.tenantId);
    const res = await serataStreamGET(
      buildReq("GET", fxA.clubSlug, { cookie: cookieA, eventId: fxB.eventOpenId }),
      ctx(fxA.clubSlug)
    );
    expect(res.status).toBe(404);
  });
});
