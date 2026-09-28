/**
 * TS-0.1 — Isolamento del platform admin dal ruolo di tenant `admin`.
 *
 * L'area di piattaforma (/app/admin, /api/admin) dipende SOLO dalla claim `pa`
 * del JWT, emessa al login se l'utente è in platform_admins e ricontrollata sul
 * DB dai guard node-side. Il ruolo di membership `admin` di un club NON dà mai
 * accesso all'area di piattaforma.
 *
 * Copre i criteri di accettazione dell'epica:
 *   - membro di club con ruolo `admin` → 403 su /api/admin/* e redirect da /app/admin;
 *   - operatore PIN con ruolo `admin` → 403 su /api/admin/*;
 *   - token "vecchio stile" (role='admin', tenantId='system', senza `pa`) → 403;
 *   - platform admin → accesso consentito (API e middleware);
 *   - utente rimosso da platform_admins con token `pa` ancora valido → 403 (recheck DB);
 *   - login: la claim `pa` è emessa solo per i platform admin;
 *   - cambio password: il platform admin mantiene `pa` e l'accesso; un club admin
 *     non la acquisisce mai.
 *
 * Chiama i route handler e il middleware direttamente con sessioni JWT forgiate,
 * stesso pattern di cross-tenant-isolation.integration.test.ts.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { NextRequest } from "next/server";
import { hash } from "bcryptjs";
import { generate } from "otplib";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { eq } from "drizzle-orm";
import * as usersRepo from "@/repos/users.repo";
import { createSessionToken, getCookieName, verifySessionToken } from "@/lib/auth";
import { middleware } from "@/middleware";
import { login, verify2fa, twoFASetup, twoFAEnable } from "@/services/auth.service";
import { GET as adminPendingGET } from "@/app/api/admin/affiliations/pending/route";
import { POST as passwordChangePOST } from "@/app/api/auth/password/change/route";

const now = () => new Date().toISOString();
const PASSWORD = "Password123!";

async function seedUser(opts?: { platformAdmin?: boolean }): Promise<{ userId: string; email: string }> {
  const userId = crypto.randomUUID();
  const email = `pa-${userId.slice(0, 8)}@test.local`;
  await db.insert(schema.users).values({
    id: userId,
    email,
    passwordHash: await hash(PASSWORD, 4),
    displayName: "PA Isolation User",
    emailVerifiedAt: Date.now(),
    createdAt: now(),
  });
  if (opts?.platformAdmin) {
    await db.insert(schema.platformAdmins).values({ userId, createdAt: now() });
  }
  return { userId, email };
}

async function seedClubWithMembership(
  userId: string,
  role: "owner" | "admin" | "manager"
): Promise<{ tenantId: string }> {
  const tenantId = crypto.randomUUID();
  await db.insert(schema.tenants).values({
    id: tenantId,
    name: "PA Isolation Club",
    slug: `pa-club-${tenantId.replace(/-/g, "").slice(0, 12)}`,
    type: "club",
    status: "active",
    plan: "test",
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
  return { tenantId };
}

type TokenOpts = {
  tenantId: string;
  role: string;
  pa?: boolean;
  via?: "password" | "oauth" | "pin";
  deviceId?: string;
};

async function cookieFor(userId: string, email: string, opts: TokenOpts): Promise<string> {
  const token = await createSessionToken({
    uid: userId,
    userId,
    email,
    name: "PA Isolation User",
    tenantId: opts.tenantId,
    role: opts.role,
    ...(opts.pa ? { pa: true } : {}),
    ...(opts.via ? { via: opts.via } : {}),
    ...(opts.deviceId ? { deviceId: opts.deviceId } : {}),
  });
  return `${getCookieName()}=${encodeURIComponent(token)}`;
}

function adminApiReq(cookie?: string): NextRequest {
  const headers = new Headers();
  if (cookie) headers.set("cookie", cookie);
  return new NextRequest("http://localhost/api/admin/affiliations/pending", { headers });
}

function appAdminPageReq(cookie: string): NextRequest {
  const headers = new Headers();
  headers.set("cookie", cookie);
  return new NextRequest("http://localhost/app/admin", { headers });
}

function passwordChangeReq(cookie: string): NextRequest {
  const headers = new Headers();
  headers.set("cookie", cookie);
  headers.set("content-type", "application/json");
  return new NextRequest("http://localhost/api/auth/password/change", {
    method: "POST",
    headers,
    body: JSON.stringify({ currentPassword: PASSWORD, newPassword: "NuovaPassword456!" }),
  });
}

/** Estrae il valore del cookie tavo_session dal Set-Cookie della response. */
function sessionTokenFromResponse(res: Response): string {
  const setCookie = res.headers.get("set-cookie") ?? "";
  const match = setCookie.match(new RegExp(`${getCookieName()}=([^;]+)`));
  if (!match?.[1]) throw new Error("Set-Cookie tavo_session assente dalla response");
  return decodeURIComponent(match[1]);
}

describe("Platform admin isolation (TS-0.1)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  it("membro di club con ruolo admin → 403 su /api/admin/*", async () => {
    const { userId, email } = await seedUser();
    const { tenantId } = await seedClubWithMembership(userId, "admin");
    const cookie = await cookieFor(userId, email, { tenantId, role: "admin" });
    const res = await adminPendingGET(adminApiReq(cookie));
    expect(res.status).toBe(403);
  });

  it("operatore PIN con ruolo admin → 403 su /api/admin/*", async () => {
    const { userId, email } = await seedUser();
    const { tenantId } = await seedClubWithMembership(userId, "admin");
    // Device valido: la sessione PIN è "fresca" (non 401) ma senza claim pa → 403.
    const deviceId = crypto.randomUUID();
    await db.insert(schema.devices).values({
      id: deviceId,
      tenantId,
      name: "Kiosk PA Isolation",
      createdByUserId: userId,
      createdAt: Date.now(),
      revokedAt: null,
    });
    const cookie = await cookieFor(userId, email, {
      tenantId,
      role: "admin",
      via: "pin",
      deviceId,
    });
    const res = await adminPendingGET(adminApiReq(cookie));
    expect(res.status).toBe(403);
  });

  it("token vecchio stile (role=admin, tenantId=system, senza pa) → 403", async () => {
    const { userId, email } = await seedUser();
    const cookie = await cookieFor(userId, email, { tenantId: "system", role: "admin" });
    const res = await adminPendingGET(adminApiReq(cookie));
    expect(res.status).toBe(403);
  });

  it("middleware: membro di club con ruolo admin viene rediretto da /app/admin a /app", async () => {
    const { userId, email } = await seedUser();
    const { tenantId } = await seedClubWithMembership(userId, "admin");
    const cookie = await cookieFor(userId, email, { tenantId, role: "admin" });
    const res = await middleware(appAdminPageReq(cookie));
    expect(res.status).toBeGreaterThanOrEqual(300);
    expect(res.status).toBeLessThan(400);
    expect(new URL(res.headers.get("location") ?? "", "http://localhost").pathname).toBe("/app");
  });

  it("platform admin con claim pa → accesso a /api/admin/* e middleware passa", async () => {
    const { userId, email } = await seedUser({ platformAdmin: true });
    const cookie = await cookieFor(userId, email, { tenantId: "system", role: "admin", pa: true });
    const apiRes = await adminPendingGET(adminApiReq(cookie));
    expect(apiRes.status).toBe(200);
    const mwRes = await middleware(appAdminPageReq(cookie));
    expect(mwRes.headers.get("location")).toBeNull();
  });

  it("utente rimosso da platform_admins con token pa ancora valido → 403 (recheck DB)", async () => {
    const { userId, email } = await seedUser();
    const cookie = await cookieFor(userId, email, { tenantId: "system", role: "admin", pa: true });
    const res = await adminPendingGET(adminApiReq(cookie));
    expect(res.status).toBe(403);
  });

  it("login: la claim pa è emessa solo per i platform admin", async () => {
    const platform = await seedUser({ platformAdmin: true });
    const clubAdmin = await seedUser();
    await seedClubWithMembership(clubAdmin.userId, "admin");

    const platformResult = await login({ email: platform.email, password: PASSWORD });
    if (!("sessionToken" in platformResult)) throw new Error("Login platform admin senza sessionToken");
    const platformSession = await verifySessionToken(platformResult.sessionToken);
    expect(platformSession?.pa).toBe(true);

    const clubResult = await login({ email: clubAdmin.email, password: PASSWORD });
    if (!("sessionToken" in clubResult)) throw new Error("Login club admin senza sessionToken");
    const clubSession = await verifySessionToken(clubResult.sessionToken);
    expect(clubSession?.role).toBe("admin");
    expect(clubSession?.pa).toBeUndefined();
  });

  it("token pa revocato (tokens_valid_after nel futuro) → 401 su /api/admin/* (G-05)", async () => {
    const { userId, email } = await seedUser({ platformAdmin: true });
    const cookie = await cookieFor(userId, email, { tenantId: "system", role: "admin", pa: true });
    const okRes = await adminPendingGET(adminApiReq(cookie));
    expect(okRes.status).toBe(200);
    await db
      .update(schema.users)
      .set({ tokensValidAfter: Date.now() + 60_000 })
      .where(eq(schema.users.id, userId));
    const revokedRes = await adminPendingGET(adminApiReq(cookie));
    expect(revokedRes.status).toBe(401);
  });

  it("account disabilitato tra password e 2FA: verify2fa rifiuta e non emette la sessione", async () => {
    const { userId, email } = await seedUser({ platformAdmin: true });
    const setup = await twoFASetup(userId);
    await twoFAEnable(userId, await generate({ secret: setup.secret }));
    await usersRepo.setLastTotpStep(userId, 0);

    const loginResult = await login({ email, password: PASSWORD });
    if (!("twoFactorRequired" in loginResult) || loginResult.twoFactorRequired !== true) {
      throw new Error("Atteso challenge 2FA");
    }
    await db
      .update(schema.users)
      .set({ disabledAt: new Date().toISOString() })
      .where(eq(schema.users.id, userId));
    await expect(
      verify2fa({ challengeId: loginResult.challengeId, code: await generate({ secret: setup.secret }) })
    ).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });
  });

  it("platform admin con TOTP attivo: login → challenge 2FA; dopo verify2fa pa e accesso mantenuti", async () => {
    const { userId, email } = await seedUser({ platformAdmin: true });
    const setup = await twoFASetup(userId);
    await twoFAEnable(userId, await generate({ secret: setup.secret }));
    // Anti-replay: twoFAEnable consuma lo step corrente; azzerarlo rende accettabile
    // un nuovo codice dello stesso step senza attendere 30s (stesso pattern di auth-2fa).
    await usersRepo.setLastTotpStep(userId, 0);

    const loginResult = await login({ email, password: PASSWORD });
    if (!("twoFactorRequired" in loginResult) || loginResult.twoFactorRequired !== true) {
      throw new Error("Il login del platform admin con TOTP deve richiedere la 2FA");
    }

    const verifyResult = await verify2fa({
      challengeId: loginResult.challengeId,
      code: await generate({ secret: setup.secret }),
    });
    const session = await verifySessionToken(verifyResult.sessionToken);
    expect(session?.pa).toBe(true);
    expect(verifyResult.redirectTo).toBe("/app/admin");

    const cookie = `${getCookieName()}=${encodeURIComponent(verifyResult.sessionToken)}`;
    const apiRes = await adminPendingGET(adminApiReq(cookie));
    expect(apiRes.status).toBe(200);
  });

  it("login del platform admin che è anche membro di un club: atterra sull'hub /app con pa", async () => {
    const { userId, email } = await seedUser({ platformAdmin: true });
    await seedClubWithMembership(userId, "owner");
    const result = await login({ email, password: PASSWORD });
    if ("challengeId" in result) throw new Error("2FA inattesa");
    expect(result.redirectTo).toBe("/app");
    const session = await verifySessionToken(result.sessionToken);
    expect(session?.pa).toBe(true);
  });

  it("login del platform admin senza membership: resta su /app/admin", async () => {
    const { email } = await seedUser({ platformAdmin: true });
    const result = await login({ email, password: PASSWORD });
    if ("challengeId" in result) throw new Error("2FA inattesa");
    expect(result.redirectTo).toBe("/app/admin");
  });

  it("cambio password: il platform admin mantiene pa e l'accesso a /api/admin/*", async () => {
    const { userId, email } = await seedUser({ platformAdmin: true });
    const cookie = await cookieFor(userId, email, { tenantId: "system", role: "admin", pa: true });
    const res = await passwordChangePOST(passwordChangeReq(cookie));
    expect(res.status).toBe(200);
    const freshToken = sessionTokenFromResponse(res);
    const freshSession = await verifySessionToken(freshToken);
    expect(freshSession?.pa).toBe(true);
    const freshCookie = `${getCookieName()}=${encodeURIComponent(freshToken)}`;
    const apiRes = await adminPendingGET(adminApiReq(freshCookie));
    expect(apiRes.status).toBe(200);
  });

  it("cambio password: un club admin non acquisisce mai pa", async () => {
    const { userId, email } = await seedUser();
    const { tenantId } = await seedClubWithMembership(userId, "admin");
    const cookie = await cookieFor(userId, email, { tenantId, role: "admin" });
    const res = await passwordChangePOST(passwordChangeReq(cookie));
    expect(res.status).toBe(200);
    const freshSession = await verifySessionToken(sessionTokenFromResponse(res));
    expect(freshSession?.pa).toBeUndefined();
    const freshCookie = `${getCookieName()}=${encodeURIComponent(sessionTokenFromResponse(res))}`;
    const apiRes = await adminPendingGET(adminApiReq(freshCookie));
    expect(apiRes.status).toBe(403);
  });
});
