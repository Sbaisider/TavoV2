/**
 * Device + PIN (POS) auth: createDevice→pair, createPinOperator, unlock (ok / PIN
 * errato / lockout / rate-limit), revoca device → sessione operatore rifiutata,
 * cross-tenant, e operatore PIN non autenticabile via password-login.
 */
import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { and, eq } from "drizzle-orm";

import { db } from "@/db";
import * as schema from "@/db/schema";
import * as membersService from "@/services/members.service";
import * as devicesService from "@/services/devices.service";
import * as authService from "@/services/auth.service";
import { createSessionToken, getCookieName } from "@/lib/auth";
import { requireFreshAuth } from "@/lib/auth-guards";
import * as devicesRepo from "@/repos/devices.repo";
import { resetRateLimits } from "@/lib/rate-limit";

const url = process.env.DATABASE_URL ?? "";
if (!url.includes("tavo-reservations-integration")) {
  throw new Error("Expected DATABASE_URL from vitest-setup (clone of data/sqlite.db).");
}

const nowIso = () => new Date().toISOString();
const uniqEmail = (p: string) => `${p}-${crypto.randomUUID()}@test.local`;

async function seedTenant(): Promise<{ tenantId: string; slug: string }> {
  const tenantId = crypto.randomUUID();
  const slug = `int-dev-${tenantId.replace(/-/g, "").slice(0, 12)}`;
  await db.insert(schema.tenants).values({
    id: tenantId,
    name: "Device Test Club",
    slug,
    type: "club",
    status: "active",
    plan: "test",
    createdAt: nowIso(),
  });
  return { tenantId, slug };
}

async function seedOwner(tenantId: string): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(schema.users).values({
    id,
    email: uniqEmail("owner"),
    passwordHash: "x",
    displayName: "Owner",
    createdAt: nowIso(),
    emailVerifiedAt: Date.now(),
  });
  await db.insert(schema.memberships).values({
    id: crypto.randomUUID(),
    tenantId,
    userId: id,
    role: "owner",
    scopeType: "ALL",
    scopeLocationIdsJson: null,
    createdAt: nowIso(),
    revokedAt: null,
  });
  return id;
}

/** Owner + un operatore PIN; ritorna ids + pin. */
async function seedClubWithOperator(role = "cassa", pin = "1234") {
  const { tenantId, slug } = await seedTenant();
  const ownerId = await seedOwner(tenantId);
  const created = await membersService.createPinOperator({
    tenantId,
    name: "Operatore Test",
    role,
    pin,
    actorUserId: ownerId,
    actorRole: "owner",
  });
  if (!created.ok) throw new Error("createPinOperator failed: " + created.code);
  return { tenantId, slug, ownerId, operatorId: created.userId, pin };
}

async function createDeviceFor(tenantId: string, ownerId: string): Promise<string> {
  const d = await devicesService.createDevice({ tenantId, name: "Cassa 1", actorUserId: ownerId });
  if (!d.ok) throw new Error("createDevice failed");
  return d.deviceId;
}

describe("device + PIN auth", () => {
  beforeAll(() => {
    if (!(process.env.DATABASE_URL ?? "").includes("tavo-reservations-integration")) {
      throw new Error("Wrong DATABASE_URL for integration test");
    }
  });
  beforeEach(() => resetRateLimits());

  it("createPinOperator crea utente account_type='pin' + membership + audit", async () => {
    const { tenantId, operatorId } = await seedClubWithOperator();
    const user = await db.query.users.findFirst({ where: eq(schema.users.id, operatorId) });
    expect(user?.accountType).toBe("pin");
    expect(user?.pinHash).toBeTruthy();
    expect(user?.email.endsWith("@pin.local")).toBe(true);
    const membership = await db.query.memberships.findFirst({
      where: and(eq(schema.memberships.tenantId, tenantId), eq(schema.memberships.userId, operatorId)),
    });
    expect(membership?.role).toBe("cassa");
    const audit = await db.query.auditLog.findFirst({
      where: and(eq(schema.auditLog.tenantId, tenantId), eq(schema.auditLog.action, "rbac.operator_created")),
    });
    expect(audit).toBeDefined();
  });

  it("createDevice → pairDevice: abbina e produce un device token", async () => {
    const { tenantId, ownerId } = await seedClubWithOperator();
    const d = await devicesService.createDevice({ tenantId, name: "Tablet ingresso", actorUserId: ownerId });
    expect(d.ok).toBe(true);
    if (!d.ok) throw new Error();
    const paired = await devicesService.pairDevice(d.pairingCode);
    expect(paired.ok).toBe(true);
    if (!paired.ok) throw new Error();
    expect(paired.tenantId).toBe(tenantId);
    expect(typeof paired.token).toBe("string");
    // Riuso del codice → già abbinato.
    const again = await devicesService.pairDevice(d.pairingCode);
    expect(again.ok).toBe(false);
  });

  it("unlock con PIN corretto → token via='pin', redirect per ruolo, audit", async () => {
    const { tenantId, ownerId, operatorId, pin } = await seedClubWithOperator("cambusa", "4321");
    const deviceId = await createDeviceFor(tenantId, ownerId);
    const res = await devicesService.unlockOperator({ deviceId, tenantId, staffUserId: operatorId, pin });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error();
    expect(res.role).toBe("cambusa");
    expect(res.redirectTo).toContain("/cambusa/ordini-serata");
    expect(typeof res.token).toBe("string");
    const audit = await db.query.auditLog.findFirst({
      where: and(eq(schema.auditLog.tenantId, tenantId), eq(schema.auditLog.action, "rbac.operator_unlock")),
    });
    expect(audit?.actorUserId).toBe(operatorId);
    expect(audit?.metaJson).toContain(deviceId);
  });

  it("unlock con PIN errato → INVALID_PIN", async () => {
    const { tenantId, ownerId, operatorId } = await seedClubWithOperator("cassa", "1234");
    const deviceId = await createDeviceFor(tenantId, ownerId);
    const res = await devicesService.unlockOperator({ deviceId, tenantId, staffUserId: operatorId, pin: "9999" });
    expect(res.ok).toBe(false);
    if (res.ok) throw new Error();
    expect(res.code).toBe("INVALID_PIN");
  });

  it("5 PIN errati → lockout (AUTH_LOCKED anche con PIN giusto)", async () => {
    const { tenantId, ownerId, operatorId, pin } = await seedClubWithOperator("cassa", "1234");
    const deviceId = await createDeviceFor(tenantId, ownerId);
    for (let i = 0; i < 5; i++) {
      const r = await devicesService.unlockOperator({ deviceId, tenantId, staffUserId: operatorId, pin: "0000" });
      expect(r.ok).toBe(false);
    }
    resetRateLimits(); // isola il lockout DB dal rate-limit in-memory
    const locked = await devicesService.unlockOperator({ deviceId, tenantId, staffUserId: operatorId, pin });
    expect(locked.ok).toBe(false);
    if (locked.ok) throw new Error();
    expect(locked.code).toBe("AUTH_LOCKED");
  });

  it("rate-limit: troppi tentativi ravvicinati → RATE_LIMITED", async () => {
    const { tenantId, ownerId, operatorId } = await seedClubWithOperator("cassa", "1234");
    const deviceId = await createDeviceFor(tenantId, ownerId);
    let gotRateLimited = false;
    for (let i = 0; i < 7; i++) {
      const r = await devicesService.unlockOperator({ deviceId, tenantId, staffUserId: operatorId, pin: "0000" });
      if (!r.ok && r.code === "RATE_LIMITED") {
        gotRateLimited = true;
        break;
      }
    }
    expect(gotRateLimited).toBe(true);
  });

  it("device revocato → unlock DEVICE_INVALID e sessione operatore rifiutata da requireFreshAuth", async () => {
    const { tenantId, ownerId, operatorId, pin } = await seedClubWithOperator("cassa", "1234");
    const deviceId = await createDeviceFor(tenantId, ownerId);
    // Sessione operatore valida prima della revoca.
    const operator = await db.query.users.findFirst({ where: eq(schema.users.id, operatorId) });
    const token = await createSessionToken({
      uid: operatorId,
      email: operator!.email,
      name: operator!.displayName,
      tenantId,
      role: "cassa",
      via: "pin",
      deviceId,
    });
    const req = new Request("http://localhost/api/x", { headers: { cookie: `${getCookieName()}=${token}` } });
    const before = await requireFreshAuth(req);
    expect(before.session).not.toBeNull();

    await devicesRepo.revoke(deviceId, Date.now());

    const after = await requireFreshAuth(req);
    expect(after.session).toBeNull();
    const unlock = await devicesService.unlockOperator({ deviceId, tenantId, staffUserId: operatorId, pin });
    expect(unlock.ok).toBe(false);
    if (unlock.ok) throw new Error();
    expect(unlock.code).toBe("DEVICE_INVALID");
  });

  it("cross-tenant: un device di B non può sbloccare un operatore di A", async () => {
    const a = await seedClubWithOperator("cassa", "1234");
    const b = await seedTenant();
    const ownerB = await seedOwner(b.tenantId);
    const deviceB = await createDeviceFor(b.tenantId, ownerB);
    // device di B, tenant di B, ma operatore di A → non membro di B.
    const res = await devicesService.unlockOperator({
      deviceId: deviceB,
      tenantId: b.tenantId,
      staffUserId: a.operatorId,
      pin: a.pin,
    });
    expect(res.ok).toBe(false);
    if (res.ok) throw new Error();
    expect(res.code).toBe("NOT_FOUND");
  });

  it("operatore PIN NON è autenticabile via password-login", async () => {
    const { operatorId, pin } = await seedClubWithOperator("cassa", "1234");
    const operator = await db.query.users.findFirst({ where: eq(schema.users.id, operatorId) });
    // Anche conoscendo l'email sintetica e il PIN, il login password non autentica mai
    // (passwordHash sentinella + eventuale email non verificata): qualsiasi rifiuto va bene.
    await expect(authService.login({ email: operator!.email, password: pin })).rejects.toThrow();
  });
});
