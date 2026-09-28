/**
 * SC6 — Member location-scope (RBAC) enforcement.
 *
 * Covers: a LIMITED member scoped to a location OTHER than the event's location
 * sees nothing (lists empty) and is blocked (403 LOCATION_SCOPE_FORBIDDEN) on writes,
 * while a LIMITED member scoped to the event's location operates normally; plus the
 * invite→accept scope propagation, role-change scope edit + audit, and the
 * resolveScopeForWrite validation.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { and, eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { createSessionToken, getCookieName } from "@/lib/auth";
import * as reservationsService from "@/services/reservations.service";
import * as eventOrdersService from "@/services/event-orders.service";
import { createInvite, acceptInvite } from "@/services/invites.service";
import { changeMemberRole, resolveScopeForWrite } from "@/services/members.service";
import { createList, createEntry, approveEntry, checkinByCode } from "@/services/pr.service";
import { EVENT_ORDER_SOURCE_UI } from "@/lib/orders/order-source";
import { seedTenantLocationsOpenEventAndVenueTables } from "./reservations-domain.fixtures";

import { GET as reservationsGET } from "@/app/api/club/[clubSlug]/reservations/route";
import { PATCH as reservationPATCH } from "@/app/api/club/[clubSlug]/reservations/[reservationId]/route";
import { GET as eventOrdersGET } from "@/app/api/club/[clubSlug]/event-orders/route";
import { GET as eventOrderGET } from "@/app/api/club/[clubSlug]/event-orders/[orderId]/route";
import { POST as walkinPOST } from "@/app/api/club/[clubSlug]/event-orders/walkin/route";
import { GET as liveTablesGET } from "@/app/api/club/[clubSlug]/live-tables/route";
import { PATCH as liveTablePATCH } from "@/app/api/club/[clubSlug]/live-tables/[venueTableId]/route";
import { GET as eventsListGET } from "@/app/api/events/route";
import { GET as analyticsGET } from "@/app/api/club/[clubSlug]/event-analytics/route";

const now = () => new Date().toISOString();

async function seedUser(label: string): Promise<{ id: string; email: string; name: string }> {
  const id = crypto.randomUUID();
  const email = `${label}.${id.slice(0, 8)}@scope.local`;
  const name = `User ${label}`;
  await db.insert(schema.users).values({
    id,
    email,
    passwordHash: "not-a-real-hash",
    displayName: name,
    createdAt: now(),
  });
  return { id, email, name };
}

async function seedMembership(
  tenantId: string,
  userId: string,
  role: string,
  scopeType: "ALL" | "LIMITED",
  scopeLocationIds: string[] | null
): Promise<void> {
  await db.insert(schema.memberships).values({
    id: crypto.randomUUID(),
    tenantId,
    userId,
    role: role as schema.NewMembership["role"],
    scopeType,
    scopeLocationIdsJson: scopeLocationIds ? JSON.stringify(scopeLocationIds) : null,
    createdAt: now(),
    revokedAt: null,
  });
}

async function tokenFor(
  user: { id: string; email: string; name: string },
  tenantId: string,
  role: string
): Promise<string> {
  const t = await createSessionToken({
    uid: user.id,
    email: user.email,
    name: user.name,
    tenantId,
    role,
  });
  return `${getCookieName()}=${encodeURIComponent(t)}`;
}

function getReq(path: string, cookie: string): NextRequest {
  return new NextRequest(`http://localhost${path}`, {
    method: "GET",
    headers: { Cookie: cookie, "x-request-id": "int-scope" },
  });
}

function jsonReq(path: string, cookie: string, method: string, body: unknown): NextRequest {
  return new NextRequest(`http://localhost${path}`, {
    method,
    headers: { Cookie: cookie, "Content-Type": "application/json", "x-request-id": "int-scope" },
    body: JSON.stringify(body),
  });
}

const params = <E extends Record<string, string>>(clubSlug: string, extra: E = {} as E) => ({
  params: Promise.resolve({ clubSlug, ...extra }),
});

async function setup() {
  const fx = await seedTenantLocationsOpenEventAndVenueTables();
  const owner = await seedUser("owner");
  const limitedA = await seedUser("limA");
  const limitedB = await seedUser("limB");
  await seedMembership(fx.tenantId, owner.id, "manager", "ALL", null);
  await seedMembership(fx.tenantId, limitedA.id, "manager", "LIMITED", [fx.locationAId]);
  await seedMembership(fx.tenantId, limitedB.id, "manager", "LIMITED", [fx.locationBId]);
  return {
    fx,
    owner,
    limitedA,
    limitedB,
    cookieOwner: await tokenFor(owner, fx.tenantId, "manager"),
    cookieLimitedA: await tokenFor(limitedA, fx.tenantId, "manager"),
    cookieLimitedB: await tokenFor(limitedB, fx.tenantId, "manager"),
  };
}

describe("SC6 — member location-scope enforcement", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error(
        "Expected DATABASE_URL from vitest-setup (clone of data/sqlite.db → tavo-reservations-integration.db)."
      );
    }
  });

  it("GET reservations: LIMITED out-of-scope → empty; ALL and in-scope LIMITED → see it", async () => {
    const s = await setup();
    const created = await reservationsService.createReservation(s.fx.tenantId, {
      venueTableId: s.fx.venueTableAId,
      eventId: s.fx.eventOpenId,
      guestName: "Scope guest",
      pax: 2,
    }, "audit-actor-test");
    expect(created.ok).toBe(true);

    const path = `/api/club/${encodeURIComponent(s.fx.clubSlug)}/reservations?eventId=${s.fx.eventOpenId}`;

    const resAll = await reservationsGET(getReq(path, s.cookieOwner), params(s.fx.clubSlug));
    const jsonAll = (await resAll.json()) as { ok: boolean; data: { reservations: unknown[] } };
    expect(jsonAll.ok).toBe(true);
    expect(jsonAll.data.reservations.length).toBe(1);

    const resInScope = await reservationsGET(getReq(path, s.cookieLimitedA), params(s.fx.clubSlug));
    const jsonInScope = (await resInScope.json()) as { data: { reservations: unknown[] } };
    expect(jsonInScope.data.reservations.length).toBe(1);

    const resOut = await reservationsGET(getReq(path, s.cookieLimitedB), params(s.fx.clubSlug));
    const jsonOut = (await resOut.json()) as { ok: boolean; data: { reservations: unknown[] } };
    expect(jsonOut.ok).toBe(true);
    expect(jsonOut.data.reservations.length).toBe(0);
  });

  it("GET event-orders: LIMITED out-of-scope → empty; ALL → sees order", async () => {
    const s = await setup();
    const order = await eventOrdersService.createWalkinDraftOrder({
      tenantId: s.fx.tenantId,
      userId: s.owner.id,
      eventId: s.fx.eventOpenId,
      sourceUi: EVENT_ORDER_SOURCE_UI.CAMBUSA_ORDINI_SERATA,
    });
    expect(order.ok).toBe(true);

    const path = `/api/club/${encodeURIComponent(s.fx.clubSlug)}/event-orders?eventId=${s.fx.eventOpenId}`;

    const resAll = await eventOrdersGET(getReq(path, s.cookieOwner), params(s.fx.clubSlug));
    const jsonAll = (await resAll.json()) as { data: { orders: unknown[] } };
    expect(jsonAll.data.orders.length).toBe(1);

    const resOut = await eventOrdersGET(getReq(path, s.cookieLimitedB), params(s.fx.clubSlug));
    const jsonOut = (await resOut.json()) as { ok: boolean; data: { orders: unknown[] } };
    expect(jsonOut.ok).toBe(true);
    expect(jsonOut.data.orders.length).toBe(0);
  });

  it("GET live-tables: LIMITED out-of-scope → empty liveRows", async () => {
    const s = await setup();
    const path = `/api/club/${encodeURIComponent(s.fx.clubSlug)}/live-tables?eventId=${s.fx.eventOpenId}`;

    const resOut = await liveTablesGET(getReq(path, s.cookieLimitedB), params(s.fx.clubSlug));
    const jsonOut = (await resOut.json()) as { ok: boolean; data: { liveRows: unknown[] } };
    expect(jsonOut.ok).toBe(true);
    expect(jsonOut.data.liveRows.length).toBe(0);
  });

  it("POST walk-in order: LIMITED out-of-scope → 403; in-scope → ok", async () => {
    const s = await setup();
    const path = `/api/club/${encodeURIComponent(s.fx.clubSlug)}/event-orders/walkin`;

    const resOut = await walkinPOST(
      jsonReq(path, s.cookieLimitedB, "POST", { eventId: s.fx.eventOpenId }),
      params(s.fx.clubSlug)
    );
    expect(resOut.status).toBe(403);
    const jsonOut = (await resOut.json()) as { ok: boolean; error: { code: string } };
    expect(jsonOut.ok).toBe(false);
    expect(jsonOut.error.code).toBe("LOCATION_SCOPE_FORBIDDEN");

    const resIn = await walkinPOST(
      jsonReq(path, s.cookieLimitedA, "POST", { eventId: s.fx.eventOpenId }),
      params(s.fx.clubSlug)
    );
    expect(resIn.status).toBe(200);
    const jsonIn = (await resIn.json()) as { ok: boolean };
    expect(jsonIn.ok).toBe(true);
  });

  it("PATCH reservation: LIMITED out-of-scope → 403 LOCATION_SCOPE_FORBIDDEN", async () => {
    const s = await setup();
    const created = await reservationsService.createReservation(s.fx.tenantId, {
      venueTableId: s.fx.venueTableAId,
      eventId: s.fx.eventOpenId,
      guestName: "Patch guest",
      pax: 1,
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const path = `/api/club/${encodeURIComponent(s.fx.clubSlug)}/reservations/${created.reservation.id}`;
    const res = await reservationPATCH(
      jsonReq(path, s.cookieLimitedB, "PATCH", {
        status: "CANCELLED",
        expectedUpdatedAt: created.reservation.updatedAt,
      }),
      params(s.fx.clubSlug, { reservationId: created.reservation.id })
    );
    expect(res.status).toBe(403);
    const json = (await res.json()) as { ok: boolean; error: { code: string } };
    expect(json.error.code).toBe("LOCATION_SCOPE_FORBIDDEN");
  });

  it("invite → accept: a LIMITED invite produces a LIMITED membership scoped to the chosen location", async () => {
    const s = await setup();
    const newUser = await seedUser("invited");
    const created = await createInvite(
      {
        tenantId: s.fx.tenantId,
        email: newUser.email,
        role: "staff",
        createdByUserId: s.owner.id,
        scopeType: "LIMITED",
        scopeLocationIdsJson: JSON.stringify([s.fx.locationAId]),
      },
      "http://localhost"
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const accepted = await acceptInvite({
      token: created.token,
      userId: newUser.id,
      userEmail: newUser.email,
      emailVerified: true,
    });
    expect(accepted.ok).toBe(true);

    const membership = await db.query.memberships.findFirst({
      where: and(
        eq(schema.memberships.tenantId, s.fx.tenantId),
        eq(schema.memberships.userId, newUser.id)
      ),
    });
    expect(membership?.scopeType).toBe("LIMITED");
    expect(JSON.parse(membership!.scopeLocationIdsJson!)).toContain(s.fx.locationAId);
  });

  it("changeMemberRole: scope-only edit updates scope and writes rbac.scope_changed audit", async () => {
    const s = await setup();
    const target = await seedUser("target");
    await seedMembership(s.fx.tenantId, target.id, "manager", "ALL", null);

    const result = await changeMemberRole({
      tenantId: s.fx.tenantId,
      targetUserId: target.id,
      newRole: "manager", // unchanged role → scope-only path
      actorUserId: s.owner.id,
      actorRole: "owner",
      scopeType: "LIMITED",
      scopeLocationIds: [s.fx.locationBId],
    });
    expect(result.ok).toBe(true);

    const membership = await db.query.memberships.findFirst({
      where: and(
        eq(schema.memberships.tenantId, s.fx.tenantId),
        eq(schema.memberships.userId, target.id)
      ),
    });
    expect(membership?.scopeType).toBe("LIMITED");
    expect(JSON.parse(membership!.scopeLocationIdsJson!)).toContain(s.fx.locationBId);

    const audit = await db
      .select()
      .from(schema.auditLog)
      .where(
        and(
          eq(schema.auditLog.tenantId, s.fx.tenantId),
          eq(schema.auditLog.action, "rbac.scope_changed"),
          eq(schema.auditLog.entityId, target.id)
        )
      );
    expect(audit.length).toBeGreaterThanOrEqual(1);
  });

  it("resolveScopeForWrite: validates LIMITED locations belong to the tenant", async () => {
    const s = await setup();

    const ok = await resolveScopeForWrite(s.fx.tenantId, {
      scopeType: "LIMITED",
      scopeLocationIds: [s.fx.locationAId],
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.scope.scopeType).toBe("LIMITED");

    const empty = await resolveScopeForWrite(s.fx.tenantId, {
      scopeType: "LIMITED",
      scopeLocationIds: [],
    });
    expect(empty.ok).toBe(false);

    const foreign = await resolveScopeForWrite(s.fx.tenantId, {
      scopeType: "LIMITED",
      scopeLocationIds: ["not-a-real-location"],
    });
    expect(foreign.ok).toBe(false);

    const all = await resolveScopeForWrite(s.fx.tenantId, { scopeType: "ALL" });
    expect(all.ok).toBe(true);
    if (all.ok) expect(all.scope.scopeType).toBe("ALL");
  });

  // --- Adjacent surfaces closed (events list / analytics / pr-checkin) ---

  it("GET /api/events: LIMITED sees only in-scope sedi (D3 list filter), ALL sees all", async () => {
    const s = await setup();
    const path = `/api/events?tenantId=${encodeURIComponent(s.fx.tenantId)}`;

    const resB = await eventsListGET(getReq(path, s.cookieLimitedB), { params: Promise.resolve({}) });
    const jsonB = (await resB.json()) as { ok: boolean; data: Array<{ id: string }> };
    expect(jsonB.ok).toBe(true);
    expect(jsonB.data.some((e) => e.id === s.fx.eventOpenId)).toBe(false);

    const resA = await eventsListGET(getReq(path, s.cookieLimitedA), { params: Promise.resolve({}) });
    const jsonA = (await resA.json()) as { data: Array<{ id: string }> };
    expect(jsonA.data.some((e) => e.id === s.fx.eventOpenId)).toBe(true);

    const resOwner = await eventsListGET(getReq(path, s.cookieOwner), { params: Promise.resolve({}) });
    const jsonOwner = (await resOwner.json()) as { data: Array<{ id: string }> };
    expect(jsonOwner.data.some((e) => e.id === s.fx.eventOpenId)).toBe(true);
  });

  it("GET event-analytics: LIMITED out-of-scope → 403; in-scope → 200", async () => {
    const s = await setup();
    const path = `/api/club/${encodeURIComponent(s.fx.clubSlug)}/event-analytics?eventId=${encodeURIComponent(s.fx.eventOpenId)}`;

    const resOut = await analyticsGET(getReq(path, s.cookieLimitedB), params(s.fx.clubSlug));
    expect(resOut.status).toBe(403);
    const jsonOut = (await resOut.json()) as { error: { code: string } };
    expect(jsonOut.error.code).toBe("LOCATION_SCOPE_FORBIDDEN");

    const resIn = await analyticsGET(getReq(path, s.cookieLimitedA), params(s.fx.clubSlug));
    expect(resIn.status).toBe(200);
    const jsonIn = (await resIn.json()) as { ok: boolean };
    expect(jsonIn.ok).toBe(true);
  });

  it("checkinByCode: LIMITED out-of-scope serata → LOCATION_SCOPE_FORBIDDEN; in-scope → ok", async () => {
    const s = await setup();
    const customer = await seedUser("pr-cust");
    const list = await createList(s.owner.id, {
      tenantId: s.fx.tenantId,
      locationId: s.fx.locationAId,
      eventId: s.fx.eventOpenId,
      name: "Lista scope",
      visibility: "PUBLIC",
    });
    expect("id" in list).toBe(true);
    if (!("id" in list)) return;
    const entry = await createEntry({ prListId: list.id, userId: customer.id, pax: 1 });
    expect("id" in entry).toBe(true);
    if (!("id" in entry)) return;
    await approveEntry(s.owner.id, entry.id);
    const [row] = await db
      .select()
      .from(schema.prListEntries)
      .where(eq(schema.prListEntries.id, entry.id));
    const code = row!.checkinCode!;

    // Serata is on location A. Scope B → forbidden; scope A → ok.
    const out = await checkinByCode(s.owner.id, s.fx.tenantId, code, {
      type: "LIMITED",
      locationIds: [s.fx.locationBId],
    });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.code).toBe("LOCATION_SCOPE_FORBIDDEN");

    const ok = await checkinByCode(s.owner.id, s.fx.tenantId, code, {
      type: "LIMITED",
      locationIds: [s.fx.locationAId],
    });
    expect(ok.ok).toBe(true);
  });

  // --- SC6 gap-fill: distinct guard helpers not exercised by tests 1-5 ---

  it("PATCH live-tables/[venueTableId]: LIMITED out-of-scope table → 403 (guardVenueTableInScope)", async () => {
    const s = await setup();
    const path = `/api/club/${encodeURIComponent(s.fx.clubSlug)}/live-tables/${s.fx.venueTableAId}`;
    const res = await liveTablePATCH(
      jsonReq(path, s.cookieLimitedB, "PATCH", { liveStatus: "FREE" }),
      params(s.fx.clubSlug, { venueTableId: s.fx.venueTableAId })
    );
    expect(res.status).toBe(403);
    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe("LOCATION_SCOPE_FORBIDDEN");
  });

  it("GET event-orders/[orderId]: LIMITED out-of-scope order → 403 (guardOrderInScope)", async () => {
    const s = await setup();
    // limitedA (in-scope) creates a walk-in order on the event…
    const walkinPath = `/api/club/${encodeURIComponent(s.fx.clubSlug)}/event-orders/walkin`;
    const createRes = await walkinPOST(
      jsonReq(walkinPath, s.cookieLimitedA, "POST", { eventId: s.fx.eventOpenId }),
      params(s.fx.clubSlug)
    );
    expect(createRes.status).toBe(200);
    const created = (await createRes.json()) as { data: { orderId: string } };
    const orderId = created.data.orderId;

    // …limitedB (out-of-scope) cannot read it.
    const path = `/api/club/${encodeURIComponent(s.fx.clubSlug)}/event-orders/${orderId}`;
    const res = await eventOrderGET(getReq(path, s.cookieLimitedB), params(s.fx.clubSlug, { orderId }));
    expect(res.status).toBe(403);
    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe("LOCATION_SCOPE_FORBIDDEN");
  });
});
