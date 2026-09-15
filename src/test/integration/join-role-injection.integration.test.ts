/**
 * TS-0.1 — Join e affiliazioni sicuri (anti role-injection, anti cross-tenant).
 *
 * Copre le falle 2 del §3.2 della roadmap:
 *   - createJoinRequest valida il ruolo richiesto (assegnabile e non privilegiato:
 *     owner/admin non si chiedono in self-service) → richiesta rifiutata;
 *   - l'approvazione JOIN_CLUB richiede un ruolo approver sul tenant DELLA richiesta
 *     (un approver di un altro tenant è rifiutato) e applica canManageTargetRole
 *     anche su righe legacy con ruoli privilegiati già in tabella;
 *   - lo scope richiesto viene rispettato (LIMITED con elenco sedi, non più ALL forzato);
 *   - AFFILIATE_CLUB è approvabile solo dal platform admin: il service rifiuta un
 *     approver di tenant e la route /api/admin/affiliations/[id]/approve risponde
 *     403 senza claim `pa` e 200 per il platform admin reale.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { createSessionToken, getCookieName } from "@/lib/auth";
import {
  createJoinRequest,
  createAffiliateRequest,
  approveRequest,
} from "@/services/requests.service";
import { POST as adminApprovePOST } from "@/app/api/admin/affiliations/[id]/approve/route";

const now = () => new Date().toISOString();

async function seedUser(opts?: { platformAdmin?: boolean }): Promise<string> {
  const userId = crypto.randomUUID();
  await db.insert(schema.users).values({
    id: userId,
    email: `jri-${userId.slice(0, 8)}@test.local`,
    passwordHash: "x",
    displayName: "Join Injection User",
    createdAt: now(),
  });
  if (opts?.platformAdmin) {
    await db.insert(schema.platformAdmins).values({ userId, createdAt: now() });
  }
  return userId;
}

async function seedTenant(): Promise<string> {
  const tenantId = crypto.randomUUID();
  await db.insert(schema.tenants).values({
    id: tenantId,
    name: "Join Injection Club",
    slug: `jri-club-${tenantId.replace(/-/g, "").slice(0, 12)}`,
    type: "club",
    status: "active",
    plan: "test",
    createdAt: now(),
  });
  return tenantId;
}

async function seedMembership(
  tenantId: string,
  userId: string,
  role: "owner" | "admin" | "manager" | "staff"
): Promise<void> {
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
}

/** Riga JOIN_CLUB PENDING inserita direttamente (simula dati legacy pre-validazione). */
async function seedLegacyJoinRequest(
  requesterId: string,
  targetTenantId: string,
  requestedRole: string,
  requestedScopeJson: string | null = null
): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(schema.accessRequests).values({
    id,
    type: "JOIN_CLUB",
    status: "PENDING",
    requestedByUserId: requesterId,
    targetTenantId,
    requestedRole,
    requestedScopeJson,
    clubName: null,
    city: null,
    address: null,
    instagram: null,
    contactPhone: null,
    noteFromUser: null,
    noteFromAdmin: null,
    createdAt: now(),
    reviewedAt: null,
    reviewedByUserId: null,
  });
  return id;
}

async function activeMembership(tenantId: string, userId: string) {
  return db.query.memberships.findFirst({
    where: (m, { and, eq, isNull }) => and(eq(m.tenantId, tenantId), eq(m.userId, userId), isNull(m.revokedAt)),
  });
}

async function adminApproveVia(cookieUserId: string, opts: { pa?: boolean; tenantId?: string }, accessRequestId: string) {
  const token = await createSessionToken({
    uid: cookieUserId,
    userId: cookieUserId,
    email: `jri-${cookieUserId.slice(0, 8)}@test.local`,
    name: "Join Injection User",
    tenantId: opts.tenantId ?? "system",
    role: opts.pa ? "admin" : "owner",
    ...(opts.pa ? { pa: true } : {}),
  });
  const headers = new Headers();
  headers.set("cookie", `${getCookieName()}=${encodeURIComponent(token)}`);
  const req = new NextRequest(`http://localhost/api/admin/affiliations/${accessRequestId}/approve`, {
    method: "POST",
    headers,
  });
  return adminApprovePOST(req, { params: Promise.resolve({ id: accessRequestId }) });
}

describe("Join role injection e approvazioni cross-tenant (TS-0.1)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  it("createJoinRequest: ruoli privilegiati o inventati vengono rifiutati", async () => {
    const requester = await seedUser();
    const tenantId = await seedTenant();
    for (const role of ["owner", "admin", "hacker", "customer"]) {
      const res = await createJoinRequest(requester, { targetTenantId: tenantId, requestedRole: role });
      expect(res).toHaveProperty("error");
    }
    const ok = await createJoinRequest(requester, { targetTenantId: tenantId, requestedRole: "staff" });
    expect(ok).toHaveProperty("id");
  });

  it("approveRequest JOIN_CLUB: un approver di un ALTRO tenant è rifiutato", async () => {
    const requester = await seedUser();
    const tenantA = await seedTenant();
    const tenantB = await seedTenant();
    const approverB = await seedUser();
    await seedMembership(tenantB, approverB, "owner");
    const created = await createJoinRequest(requester, { targetTenantId: tenantA, requestedRole: "staff" });
    if (!("id" in created)) throw new Error("createJoinRequest fallita nel setup");
    const res = await approveRequest(approverB, created.id);
    expect(res).toHaveProperty("error");
    expect(await activeMembership(tenantA, requester)).toBeUndefined();
  });

  it("approveRequest JOIN_CLUB: un manager del tenant approva 'staff' e la membership rispetta ruolo e scope", async () => {
    const requester = await seedUser();
    const tenantId = await seedTenant();
    const manager = await seedUser();
    await seedMembership(tenantId, manager, "manager");
    const created = await createJoinRequest(requester, { targetTenantId: tenantId, requestedRole: "staff" });
    if (!("id" in created)) throw new Error("createJoinRequest fallita nel setup");
    const res = await approveRequest(manager, created.id);
    expect(res).toEqual({ ok: true });
    const membership = await activeMembership(tenantId, requester);
    expect(membership?.role).toBe("staff");
    expect(membership?.scopeType).toBe("ALL");
  });

  it("approveRequest JOIN_CLUB: riga legacy con requestedRole 'owner' — manager rifiutato, owner autorizzato", async () => {
    const tenantId = await seedTenant();
    const manager = await seedUser();
    const owner = await seedUser();
    await seedMembership(tenantId, manager, "manager");
    await seedMembership(tenantId, owner, "owner");

    const requester1 = await seedUser();
    const legacy1 = await seedLegacyJoinRequest(requester1, tenantId, "owner");
    const denied = await approveRequest(manager, legacy1);
    expect(denied).toHaveProperty("error");
    expect(await activeMembership(tenantId, requester1)).toBeUndefined();

    const requester2 = await seedUser();
    const legacy2 = await seedLegacyJoinRequest(requester2, tenantId, "owner");
    const allowed = await approveRequest(owner, legacy2);
    expect(allowed).toEqual({ ok: true });
    expect((await activeMembership(tenantId, requester2))?.role).toBe("owner");
  });

  it("approveRequest JOIN_CLUB: lo scope richiesto non viene più forzato ad ALL", async () => {
    const tenantId = await seedTenant();
    const owner = await seedUser();
    await seedMembership(tenantId, owner, "owner");
    const requester = await seedUser();
    const scopeJson = JSON.stringify([crypto.randomUUID()]);
    const reqId = await seedLegacyJoinRequest(requester, tenantId, "pr", scopeJson);
    const res = await approveRequest(owner, reqId);
    expect(res).toEqual({ ok: true });
    const membership = await activeMembership(tenantId, requester);
    expect(membership?.scopeType).toBe("LIMITED");
    expect(membership?.scopeLocationIdsJson).toBe(scopeJson);
  });

  it("approveRequest AFFILIATE_CLUB: un approver di tenant (non platform admin) è rifiutato", async () => {
    const requester = await seedUser();
    const tenantId = await seedTenant();
    const clubOwner = await seedUser();
    await seedMembership(tenantId, clubOwner, "owner");
    const created = await createAffiliateRequest(requester, { clubName: "Nuovo Club Iniettato" });
    if (!("id" in created)) throw new Error("createAffiliateRequest fallita nel setup");
    const res = await approveRequest(clubOwner, created.id);
    expect(res).toHaveProperty("error");
    const row = await db.query.accessRequests.findFirst({
      where: (r, { eq }) => eq(r.id, created.id),
      columns: { status: true, targetTenantId: true },
    });
    expect(row?.status).toBe("PENDING");
    expect(row?.targetTenantId).toBeNull();
  });

  it("route admin approve: approver di un altro tenant → 403; platform admin → 200 e richiesta approvata", async () => {
    const requester = await seedUser();
    const tenantId = await seedTenant();
    const clubOwner = await seedUser();
    await seedMembership(tenantId, clubOwner, "owner");
    const platformAdmin = await seedUser({ platformAdmin: true });
    const created = await createAffiliateRequest(requester, { clubName: "Club Affiliazione Route" });
    if (!("id" in created)) throw new Error("createAffiliateRequest fallita nel setup");

    const forbidden = await adminApproveVia(clubOwner, { tenantId }, created.id);
    expect(forbidden.status).toBe(403);

    const approved = await adminApproveVia(platformAdmin, { pa: true }, created.id);
    expect(approved.status).toBe(200);
    const row = await db.query.accessRequests.findFirst({
      where: (r, { eq }) => eq(r.id, created.id),
      columns: { status: true, targetTenantId: true },
    });
    expect(row?.status).toBe("APPROVED");
    expect(row?.targetTenantId).toBeTruthy();
    const membership = await activeMembership(row!.targetTenantId!, requester);
    expect(membership?.role).toBe("owner");
  });
});
