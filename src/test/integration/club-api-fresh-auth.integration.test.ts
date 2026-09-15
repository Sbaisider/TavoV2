/**
 * TS-0.1 — Sessione fresca sulle API club (falla 4 del §3.2).
 *
 * Le 75 route /api/club/[clubSlug]/** usano requireFreshAuth (o resolveClubApprover,
 * che lo incorpora): un JWT emesso prima di users.tokens_valid_after o una sessione
 * PIN su un device revocato ricevono 401, anche se il token non è scaduto.
 *
 * Copre i criteri di accettazione dell'epica:
 *   - JWT revocato (tokens_valid_after successivo all'emissione) → 401 su live-tables;
 *   - device PIN revocato → 401 su live-tables;
 *   - controlli positivi (token fresco e device valido → non 401);
 *   - serata-stream rifiuta la connessione con sessione revocata;
 *   - resolveClubApprover (route team/devices) rifiuta la sessione revocata;
 *   - guardia statica: nessuna route club usa più requireAuth puro.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { NextRequest } from "next/server";
import { execFileSync } from "node:child_process";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { eq } from "drizzle-orm";
import { createSessionToken, getCookieName } from "@/lib/auth";
import { seedTenantLocationsOpenEventAndVenueTables } from "./reservations-domain.fixtures";
import { GET as liveTablesGET } from "@/app/api/club/[clubSlug]/live-tables/route";
import { GET as serataStreamGET } from "@/app/api/club/[clubSlug]/serata-stream/route";
import { GET as devicesGET } from "@/app/api/club/[clubSlug]/devices/route";
import { GET as eventRevenueGET } from "@/app/api/club/[clubSlug]/event-revenue/route";
import { GET as receiptGET } from "@/app/api/club/[clubSlug]/reservations/[reservationId]/receipt/route";

const now = () => new Date().toISOString();

async function seedMember(
  tenantId: string,
  role: "owner" | "manager" | "staff" | "pr" | "cassa"
): Promise<{ userId: string; email: string }> {
  const userId = crypto.randomUUID();
  const email = `fresh-${userId.slice(0, 8)}@test.local`;
  await db.insert(schema.users).values({
    id: userId,
    email,
    passwordHash: "x",
    displayName: "Fresh Auth User",
    createdAt: now(),
  });
  await db.insert(schema.memberships).values({
    id: crypto.randomUUID(),
    tenantId,
    userId,
    role,
    scopeType: "ALL",
    scopeLocationIdsJson: null,
    createdAt: now(),
    revokedAt: null,
  });
  return { userId, email };
}

async function seedDevice(tenantId: string, createdByUserId: string, revoked: boolean): Promise<string> {
  const deviceId = crypto.randomUUID();
  await db.insert(schema.devices).values({
    id: deviceId,
    tenantId,
    name: "Kiosk Test",
    createdByUserId,
    createdAt: Date.now(),
    revokedAt: revoked ? Date.now() : null,
  });
  return deviceId;
}

async function cookieFor(
  userId: string,
  email: string,
  tenantId: string,
  role: string,
  opts?: { via?: "pin"; deviceId?: string }
): Promise<string> {
  const token = await createSessionToken({
    uid: userId,
    userId,
    email,
    name: "Fresh Auth User",
    tenantId,
    role,
    ...(opts?.via ? { via: opts.via } : {}),
    ...(opts?.deviceId ? { deviceId: opts.deviceId } : {}),
  });
  return `${getCookieName()}=${encodeURIComponent(token)}`;
}

/** Sposta il taglio di revoca nel futuro: ogni token già emesso diventa invalido. */
async function revokeAllTokens(userId: string): Promise<void> {
  await db
    .update(schema.users)
    .set({ tokensValidAfter: Date.now() + 60_000 })
    .where(eq(schema.users.id, userId));
}

function req(path: string, cookie: string, eventId?: string): NextRequest {
  const qs = eventId ? `?eventId=${encodeURIComponent(eventId)}` : "";
  const headers = new Headers();
  headers.set("cookie", cookie);
  return new NextRequest(`http://localhost${path}${qs}`, { headers });
}

function ctx(slug: string): { params: Promise<{ clubSlug: string }> } {
  return { params: Promise.resolve({ clubSlug: slug }) };
}

describe("Club API fresh auth (TS-0.1)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  it("token fresco → live-tables non risponde 401 (controllo positivo)", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const { userId, email } = await seedMember(fx.tenantId, "owner");
    const cookie = await cookieFor(userId, email, fx.tenantId, "owner");
    const res = await liveTablesGET(req(`/api/club/${fx.clubSlug}/live-tables`, cookie, fx.eventOpenId), ctx(fx.clubSlug));
    expect(res.status).not.toBe(401);
  });

  it("JWT revocato (tokens_valid_after nel futuro) → 401 su live-tables", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const { userId, email } = await seedMember(fx.tenantId, "owner");
    const cookie = await cookieFor(userId, email, fx.tenantId, "owner");
    await revokeAllTokens(userId);
    const res = await liveTablesGET(req(`/api/club/${fx.clubSlug}/live-tables`, cookie, fx.eventOpenId), ctx(fx.clubSlug));
    expect(res.status).toBe(401);
  });

  it("sessione PIN su device valido → non 401; su device revocato → 401", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const { userId, email } = await seedMember(fx.tenantId, "owner");

    const okDevice = await seedDevice(fx.tenantId, userId, false);
    const okCookie = await cookieFor(userId, email, fx.tenantId, "owner", { via: "pin", deviceId: okDevice });
    const okRes = await liveTablesGET(req(`/api/club/${fx.clubSlug}/live-tables`, okCookie, fx.eventOpenId), ctx(fx.clubSlug));
    expect(okRes.status).not.toBe(401);

    const badDevice = await seedDevice(fx.tenantId, userId, true);
    const badCookie = await cookieFor(userId, email, fx.tenantId, "owner", { via: "pin", deviceId: badDevice });
    const badRes = await liveTablesGET(req(`/api/club/${fx.clubSlug}/live-tables`, badCookie, fx.eventOpenId), ctx(fx.clubSlug));
    expect(badRes.status).toBe(401);
  });

  it("serata-stream rifiuta la connessione con sessione revocata → 401", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const { userId, email } = await seedMember(fx.tenantId, "staff");
    const cookie = await cookieFor(userId, email, fx.tenantId, "staff");
    await revokeAllTokens(userId);
    const res = await serataStreamGET(req(`/api/club/${fx.clubSlug}/serata-stream`, cookie, fx.eventOpenId), ctx(fx.clubSlug));
    expect(res.status).toBe(401);
  });

  it("resolveClubApprover (route devices) rifiuta la sessione revocata → 401", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const { userId, email } = await seedMember(fx.tenantId, "owner");
    const cookie = await cookieFor(userId, email, fx.tenantId, "owner");
    await revokeAllTokens(userId);
    const res = await devicesGET(req(`/api/club/${fx.clubSlug}/devices`, cookie), ctx(fx.clubSlug));
    expect(res.status).toBe(401);
  });

  it("dati finanziari: pr e cassa → 403 su event-revenue; manager → non 403 (FINANCE_READ_ROLES)", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();

    const pr = await seedMember(fx.tenantId, "pr");
    const prCookie = await cookieFor(pr.userId, pr.email, fx.tenantId, "pr");
    const prRes = await eventRevenueGET(
      req(`/api/club/${fx.clubSlug}/event-revenue`, prCookie, fx.eventOpenId),
      ctx(fx.clubSlug)
    );
    expect(prRes.status).toBe(403);

    // Composizione iniziale della roadmap: cassa esclusa, da validare col pilota.
    const cassa = await seedMember(fx.tenantId, "cassa");
    const cassaCookie = await cookieFor(cassa.userId, cassa.email, fx.tenantId, "cassa");
    const cassaRes = await eventRevenueGET(
      req(`/api/club/${fx.clubSlug}/event-revenue`, cassaCookie, fx.eventOpenId),
      ctx(fx.clubSlug)
    );
    expect(cassaRes.status).toBe(403);

    const manager = await seedMember(fx.tenantId, "manager");
    const managerCookie = await cookieFor(manager.userId, manager.email, fx.tenantId, "manager");
    const managerRes = await eventRevenueGET(
      req(`/api/club/${fx.clubSlug}/event-revenue`, managerCookie, fx.eventOpenId),
      ctx(fx.clubSlug)
    );
    expect(managerRes.status).not.toBe(403);
    expect(managerRes.status).not.toBe(401);
  });

  it("ricevuta prenotazione: pr → 403; cassa supera il gate di ruolo (poi 404 su id inesistente)", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const fakeReservationId = crypto.randomUUID();
    const receiptCtx = { params: Promise.resolve({ clubSlug: fx.clubSlug, reservationId: fakeReservationId }) };

    const pr = await seedMember(fx.tenantId, "pr");
    const prCookie = await cookieFor(pr.userId, pr.email, fx.tenantId, "pr");
    const prRes = await receiptGET(
      req(`/api/club/${fx.clubSlug}/reservations/${fakeReservationId}/receipt`, prCookie),
      receiptCtx
    );
    expect(prRes.status).toBe(403);

    // cassa incassa il cover al tavolo: supera il gate (FINANCE_READ_ROLES + cassa)
    // e arriva al 404 della risorsa inesistente, non a un 403 di ruolo.
    const cassa = await seedMember(fx.tenantId, "cassa");
    const cassaCookie = await cookieFor(cassa.userId, cassa.email, fx.tenantId, "cassa");
    const cassaRes = await receiptGET(
      req(`/api/club/${fx.clubSlug}/reservations/${fakeReservationId}/receipt`, cassaCookie),
      receiptCtx
    );
    expect(cassaRes.status).toBe(404);
  });

  it("guardia statica: nessuna route club usa più requireAuth puro", () => {
    // -w: parola intera, così requireFreshAuth non fa match. Exit code 1 = zero occorrenze.
    let out = "";
    try {
      out = execFileSync("git", ["grep", "-nw", "requireAuth", "--", "src/app/api/club"], {
        cwd: process.cwd(),
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch {
      out = "";
    }
    expect(out.trim()).toBe("");
  });
});
