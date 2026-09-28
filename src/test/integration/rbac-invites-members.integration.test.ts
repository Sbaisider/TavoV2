/**
 * RBAC invite/revoke (R9): create → accept → revoke → role-change a livello service,
 * più i guard di sicurezza (anti-escalation, ultimo owner, cross-tenant) e il gate
 * approver a livello route. Il mailer è mockato per catturare il link d'invito.
 */
import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { and, eq } from "drizzle-orm";

const mailbox = vi.hoisted(() => ({
  calls: [] as Array<{ to: string; inviteLink: string; clubName: string; roleLabel: string }>,
}));
vi.mock("@/lib/mailer", () => ({
  sendInviteEmail: async (a: { to: string; inviteLink: string; clubName: string; roleLabel: string }) => {
    mailbox.calls.push(a);
    return { sent: true };
  },
}));

import { db } from "@/db";
import * as schema from "@/db/schema";
import * as membersService from "@/services/members.service";
import { acceptInvite } from "@/services/invites.service";
import { createSessionToken } from "@/lib/auth";

const url = process.env.DATABASE_URL ?? "";
if (!url.includes("tavo-reservations-integration")) {
  throw new Error("Expected DATABASE_URL from vitest-setup (clone of data/sqlite.db).");
}

const nowIso = () => new Date().toISOString();
const uniqEmail = (p: string) => `${p}-${crypto.randomUUID()}@test.local`;

async function seedTenant(): Promise<{ tenantId: string; slug: string }> {
  const tenantId = crypto.randomUUID();
  const slug = `int-rbac-${tenantId.replace(/-/g, "").slice(0, 12)}`;
  await db.insert(schema.tenants).values({
    id: tenantId,
    name: "RBAC Test Club",
    slug,
    type: "club",
    status: "active",
    plan: "test",
    createdAt: nowIso(),
  });
  // TS-1.2: withTenantRoute richiede il modulo club attivo.
  await db.insert(schema.tenantModules).values(
    ["core", "club"].map((moduleKey) => ({
      id: crypto.randomUUID(),
      tenantId,
      moduleKey,
      status: "active" as const,
      activatedAt: nowIso(),
      source: "manual",
      createdAt: nowIso(),
      updatedAt: nowIso(),
    }))
  );
  return { tenantId, slug };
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

async function seedMember(tenantId: string, userId: string, role: string): Promise<void> {
  await db.insert(schema.memberships).values({
    id: crypto.randomUUID(),
    tenantId,
    userId,
    role: role as typeof schema.memberships.$inferInsert.role,
    scopeType: "ALL",
    scopeLocationIdsJson: null,
    createdAt: nowIso(),
    revokedAt: null,
  });
}

function tokenFromLink(link: string): string {
  const t = new URL(link).searchParams.get("token");
  if (!t) throw new Error("no token in invite link");
  return t;
}

async function findAudit(tenantId: string, action: string) {
  return db.query.auditLog.findFirst({
    where: and(eq(schema.auditLog.tenantId, tenantId), eq(schema.auditLog.action, action)),
  });
}

async function activeMembership(tenantId: string, userId: string) {
  return db.query.memberships.findFirst({
    where: and(eq(schema.memberships.tenantId, tenantId), eq(schema.memberships.userId, userId)),
  });
}

describe("RBAC team service: invite / accept / revoke / role", () => {
  beforeAll(() => {
    if (!(process.env.DATABASE_URL ?? "").includes("tavo-reservations-integration")) {
      throw new Error("Wrong DATABASE_URL for integration test");
    }
  });
  beforeEach(() => {
    mailbox.calls.splice(0);
  });

  it("invite → accept: crea invito+email, membership e audit (create + join)", async () => {
    const { tenantId, slug } = await seedTenant();
    const ownerId = await seedUser(uniqEmail("owner"));
    await seedMember(tenantId, ownerId, "owner");
    const inviteeEmail = uniqEmail("invitee");

    const res = await membersService.inviteMember({
      tenantId,
      clubName: "RBAC Test Club",
      email: inviteeEmail,
      role: "manager",
      actorUserId: ownerId,
      actorRole: "owner",
      baseUrl: "http://localhost:3000",
    });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error("invite failed");
    expect(res.emailSent).toBe(true);
    expect(mailbox.calls.at(-1)?.to).toBe(inviteeEmail.toLowerCase());
    expect(await findAudit(tenantId, "rbac.invite_created")).toBeDefined();

    const inviteeId = await seedUser(inviteeEmail);
    const acc = await acceptInvite({
      token: tokenFromLink(res.inviteLink),
      userId: inviteeId,
      userEmail: inviteeEmail,
      emailVerified: true,
    });
    expect(acc.ok).toBe(true);
    if (!acc.ok) throw new Error("accept failed");
    expect(acc.tenantSlug).toBe(slug);
    expect(acc.role).toBe("manager");

    const m = await activeMembership(tenantId, inviteeId);
    expect(m?.role).toBe("manager");
    expect(m?.revokedAt).toBeNull();
    expect(await findAudit(tenantId, "rbac.member_joined")).toBeDefined();
  });

  it("accept rifiutato se l'email non corrisponde all'invito", async () => {
    const { tenantId } = await seedTenant();
    const ownerId = await seedUser(uniqEmail("owner"));
    await seedMember(tenantId, ownerId, "owner");
    const res = await membersService.inviteMember({
      tenantId,
      clubName: "RBAC Test Club",
      email: uniqEmail("target"),
      role: "staff",
      actorUserId: ownerId,
      actorRole: "owner",
      baseUrl: "http://localhost:3000",
    });
    if (!res.ok) throw new Error("invite failed");
    const otherId = await seedUser(uniqEmail("other"));
    const acc = await acceptInvite({
      token: tokenFromLink(res.inviteLink),
      userId: otherId,
      userEmail: "different@test.local",
      emailVerified: true,
    });
    expect(acc.ok).toBe(false);
    if (acc.ok) throw new Error();
    expect(acc.code).toBe("EMAIL_MISMATCH");
  });

  it("revoke membership: imposta revokedAt + audit", async () => {
    const { tenantId } = await seedTenant();
    const ownerId = await seedUser(uniqEmail("owner"));
    await seedMember(tenantId, ownerId, "owner");
    const staffId = await seedUser(uniqEmail("staff"));
    await seedMember(tenantId, staffId, "staff");

    const r = await membersService.revokeMembership({
      tenantId,
      targetUserId: staffId,
      actorUserId: ownerId,
      actorRole: "owner",
    });
    expect(r.ok).toBe(true);
    const m = await activeMembership(tenantId, staffId);
    expect(m?.revokedAt).not.toBeNull();
    expect(await findAudit(tenantId, "rbac.member_revoked")).toBeDefined();
  });

  it("change role: aggiorna ruolo + audit", async () => {
    const { tenantId } = await seedTenant();
    const ownerId = await seedUser(uniqEmail("owner"));
    await seedMember(tenantId, ownerId, "owner");
    const staffId = await seedUser(uniqEmail("staff"));
    await seedMember(tenantId, staffId, "staff");

    const r = await membersService.changeMemberRole({
      tenantId,
      targetUserId: staffId,
      newRole: "manager",
      actorUserId: ownerId,
      actorRole: "owner",
    });
    expect(r.ok).toBe(true);
    const m = await activeMembership(tenantId, staffId);
    expect(m?.role).toBe("manager");
    expect(await findAudit(tenantId, "rbac.role_changed")).toBeDefined();
  });

  it("protezione ultimo owner: non revocabile né declassabile", async () => {
    const { tenantId } = await seedTenant();
    const ownerId = await seedUser(uniqEmail("owner"));
    await seedMember(tenantId, ownerId, "owner");

    const rev = await membersService.revokeMembership({
      tenantId,
      targetUserId: ownerId,
      actorUserId: ownerId,
      actorRole: "owner",
    });
    expect(rev.ok).toBe(false);
    if (rev.ok) throw new Error();
    expect(rev.code).toBe("LAST_OWNER");

    const dem = await membersService.changeMemberRole({
      tenantId,
      targetUserId: ownerId,
      newRole: "staff",
      actorUserId: ownerId,
      actorRole: "owner",
    });
    expect(dem.ok).toBe(false);
    if (dem.ok) throw new Error();
    expect(dem.code).toBe("LAST_OWNER");
  });

  it("anti-escalation: un manager non può invitare/gestire owner o admin", async () => {
    const { tenantId } = await seedTenant();
    const ownerId = await seedUser(uniqEmail("owner"));
    await seedMember(tenantId, ownerId, "owner");
    const managerId = await seedUser(uniqEmail("manager"));
    await seedMember(tenantId, managerId, "manager");
    const adminId = await seedUser(uniqEmail("admin"));
    await seedMember(tenantId, adminId, "admin");

    const inv = await membersService.inviteMember({
      tenantId,
      clubName: "RBAC Test Club",
      email: uniqEmail("newowner"),
      role: "owner",
      actorUserId: managerId,
      actorRole: "manager",
      baseUrl: "http://localhost:3000",
    });
    expect(inv.ok).toBe(false);
    if (inv.ok) throw new Error();
    expect(inv.code).toBe("FORBIDDEN");

    const rev = await membersService.revokeMembership({
      tenantId,
      targetUserId: adminId,
      actorUserId: managerId,
      actorRole: "manager",
    });
    expect(rev.ok).toBe(false);
    if (rev.ok) throw new Error();
    expect(rev.code).toBe("FORBIDDEN");
  });

  it("invito duplicato e utente già membro vengono respinti", async () => {
    const { tenantId } = await seedTenant();
    const ownerId = await seedUser(uniqEmail("owner"));
    await seedMember(tenantId, ownerId, "owner");

    const email = uniqEmail("dup");
    const first = await membersService.inviteMember({
      tenantId,
      clubName: "RBAC Test Club",
      email,
      role: "staff",
      actorUserId: ownerId,
      actorRole: "owner",
      baseUrl: "http://localhost:3000",
    });
    expect(first.ok).toBe(true);
    const second = await membersService.inviteMember({
      tenantId,
      clubName: "RBAC Test Club",
      email,
      role: "staff",
      actorUserId: ownerId,
      actorRole: "owner",
      baseUrl: "http://localhost:3000",
    });
    expect(second.ok).toBe(false);
    if (second.ok) throw new Error();
    expect(second.code).toBe("INVITE_EXISTS");

    const memberEmail = uniqEmail("already");
    const memberId = await seedUser(memberEmail);
    await seedMember(tenantId, memberId, "staff");
    const already = await membersService.inviteMember({
      tenantId,
      clubName: "RBAC Test Club",
      email: memberEmail,
      role: "staff",
      actorUserId: ownerId,
      actorRole: "owner",
      baseUrl: "http://localhost:3000",
    });
    expect(already.ok).toBe(false);
    if (already.ok) throw new Error();
    expect(already.code).toBe("ALREADY_MEMBER");
  });

  it("cross-tenant: non puoi gestire membri di un altro tenant", async () => {
    const a = await seedTenant();
    const memberA = await seedUser(uniqEmail("member-a"));
    await seedMember(a.tenantId, memberA, "staff");

    const b = await seedTenant();
    const ownerB = await seedUser(uniqEmail("owner-b"));
    await seedMember(b.tenantId, ownerB, "owner");

    const rev = await membersService.revokeMembership({
      tenantId: b.tenantId,
      targetUserId: memberA,
      actorUserId: ownerB,
      actorRole: "owner",
    });
    expect(rev.ok).toBe(false);
    if (rev.ok) throw new Error();
    expect(rev.code).toBe("NOT_FOUND");

    const chg = await membersService.changeMemberRole({
      tenantId: b.tenantId,
      targetUserId: memberA,
      newRole: "manager",
      actorUserId: ownerB,
      actorRole: "owner",
    });
    expect(chg.ok).toBe(false);
    if (chg.ok) throw new Error();
    expect(chg.code).toBe("NOT_FOUND");

    // La membership in A è rimasta intatta.
    const stillA = await activeMembership(a.tenantId, memberA);
    expect(stillA?.role).toBe("staff");
    expect(stillA?.revokedAt).toBeNull();
  });
});

describe("RBAC team route: POST /api/club/[clubSlug]/members gate", () => {
  async function makeReq(slug: string, token: string, body: unknown) {
    const { NextRequest } = await import("next/server");
    return new NextRequest(`http://localhost/api/club/${slug}/members`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: `tavo_session=${token}` },
      body: JSON.stringify(body),
    });
  }

  it("non-approver (staff) → 403", async () => {
    const { POST } = await import("@/app/api/club/[clubSlug]/members/route");
    const { tenantId, slug } = await seedTenant();
    const staffEmail = uniqEmail("staff");
    const staffId = await seedUser(staffEmail);
    await seedMember(tenantId, staffId, "staff");
    const token = await createSessionToken({
      uid: staffId,
      email: staffEmail,
      name: "Staff",
      tenantId,
      role: "staff",
    });
    const req = await makeReq(slug, token, { email: uniqEmail("x"), role: "staff" });
    const res = await POST(req, { params: Promise.resolve({ clubSlug: slug }) });
    expect(res.status).toBe(403);
  });

  it("cross-tenant: approver di un altro club → 403", async () => {
    const { POST } = await import("@/app/api/club/[clubSlug]/members/route");
    const target = await seedTenant();
    const other = await seedTenant();
    const ownerEmail = uniqEmail("owner-other");
    const ownerId = await seedUser(ownerEmail);
    await seedMember(other.tenantId, ownerId, "owner"); // owner di `other`, non di `target`
    const token = await createSessionToken({
      uid: ownerId,
      email: ownerEmail,
      name: "Owner Other",
      tenantId: other.tenantId,
      role: "owner",
    });
    const req = await makeReq(target.slug, token, { email: uniqEmail("x"), role: "staff" });
    const res = await POST(req, { params: Promise.resolve({ clubSlug: target.slug }) });
    expect(res.status).toBe(403);
  });

  it("approver (owner) → 200 e invito creato", async () => {
    const { POST } = await import("@/app/api/club/[clubSlug]/members/route");
    const { tenantId, slug } = await seedTenant();
    const ownerEmail = uniqEmail("owner");
    const ownerId = await seedUser(ownerEmail);
    await seedMember(tenantId, ownerId, "owner");
    const token = await createSessionToken({
      uid: ownerId,
      email: ownerEmail,
      name: "Owner",
      tenantId,
      role: "owner",
    });
    mailbox.calls.splice(0);
    const req = await makeReq(slug, token, { email: uniqEmail("guest"), role: "staff" });
    const res = await POST(req, { params: Promise.resolve({ clubSlug: slug }) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.data.inviteId).toBeTruthy();
    expect(mailbox.calls.length).toBe(1);
  });
});
