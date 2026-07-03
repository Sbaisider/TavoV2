/**
 * Tavoli extra di serata (table_kind = live_event): POST crea, DELETE elimina (stessi ruoli
 * della creazione). Verifica le guardie nuove: solo live_event eliminabili da qui,
 * blocco se prenotazioni attive, 403 senza ruolo di edit live.
 */

import { describe, it, expect, beforeAll } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { createSessionToken, getCookieName } from "@/lib/auth";
import { POST } from "@/app/api/club/[clubSlug]/live-tables/route";
import { DELETE } from "@/app/api/club/[clubSlug]/live-tables/[venueTableId]/route";
import * as venueTablesRepo from "@/repos/venue-tables.repo";
import {
  seedTenantLocationsOpenEventAndVenueTables,
  insertRawReservation,
} from "./reservations-domain.fixtures";

const now = () => new Date().toISOString();

async function seedMemberUser(tenantId: string, role: string): Promise<string> {
  const userId = crypto.randomUUID();
  await db.insert(schema.users).values({
    id: userId,
    email: `ltx-${userId.slice(0, 8)}@test.local`,
    passwordHash: "x",
    displayName: "LTX Member",
    createdAt: now(),
  });
  await db.insert(schema.memberships).values({
    id: crypto.randomUUID(),
    tenantId,
    userId,
    role: role as "owner",
    scopeType: "ALL",
    scopeLocationIdsJson: null,
    createdAt: now(),
    revokedAt: null,
  });
  return userId;
}

async function cookie(userId: string, tenantId: string): Promise<string> {
  const token = await createSessionToken({
    uid: userId,
    userId,
    email: `${userId.slice(0, 8)}@test.local`,
    name: "LTX",
    tenantId,
    role: "owner",
  });
  return `${getCookieName()}=${encodeURIComponent(token)}`;
}

function postReq(clubSlug: string, ck: string, body: unknown): NextRequest {
  const headers = new Headers({ "content-type": "application/json" });
  headers.set("cookie", ck);
  return new NextRequest(`http://localhost/api/club/${clubSlug}/live-tables`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

function deleteReq(clubSlug: string, venueTableId: string, ck: string): NextRequest {
  const headers = new Headers();
  headers.set("cookie", ck);
  return new NextRequest(
    `http://localhost/api/club/${clubSlug}/live-tables/${venueTableId}`,
    { method: "DELETE", headers }
  );
}

const callPost = (req: NextRequest, clubSlug: string) =>
  POST(req, { params: Promise.resolve({ clubSlug }) });
const callDelete = (req: NextRequest, clubSlug: string, venueTableId: string) =>
  DELETE(req, { params: Promise.resolve({ clubSlug, venueTableId }) });

describe("live-tables extra (live_event) — POST/DELETE route", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  it("POST crea un tavolo extra live_event, DELETE lo elimina", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const owner = await seedMemberUser(fx.tenantId, "owner");
    const ck = await cookie(owner, fx.tenantId);

    const createRes = await callPost(
      postReq(fx.clubSlug, ck, { eventId: fx.eventOpenId, name: "Extra 1", capacity: 6, zone: "Privé" }),
      fx.clubSlug
    );
    expect(createRes.status).toBe(200);
    const createBody = await createRes.json();
    expect(createBody.ok).toBe(true);
    const newId = createBody.data.venueTable.id as string;

    const created = await venueTablesRepo.getByIdAndTenantId(newId, fx.tenantId);
    expect(created?.tableKind).toBe("live_event");
    expect(created?.createdForEventId).toBe(fx.eventOpenId);

    const delRes = await callDelete(deleteReq(fx.clubSlug, newId, ck), fx.clubSlug, newId);
    expect(delRes.status).toBe(200);
    const delBody = await delRes.json();
    expect(delBody.ok).toBe(true);

    const gone = await venueTablesRepo.getByIdAndTenantId(newId, fx.tenantId);
    expect(gone).toBeFalsy();
  });

  it("DELETE rifiuta un tavolo strutturale (NOT_LIVE_EVENT_TABLE)", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const owner = await seedMemberUser(fx.tenantId, "owner");
    const ck = await cookie(owner, fx.tenantId);

    const res = await callDelete(
      deleteReq(fx.clubSlug, fx.venueTableAId, ck),
      fx.clubSlug,
      fx.venueTableAId
    );
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error?.code).toBe("NOT_LIVE_EVENT_TABLE");

    // il tavolo strutturale resta
    const still = await venueTablesRepo.getByIdAndTenantId(fx.venueTableAId, fx.tenantId);
    expect(still).toBeTruthy();
  });

  it("DELETE bloccato se il tavolo extra ha prenotazioni attive (HAS_RESERVATIONS)", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const owner = await seedMemberUser(fx.tenantId, "owner");
    const ck = await cookie(owner, fx.tenantId);

    const createRes = await callPost(
      postReq(fx.clubSlug, ck, { eventId: fx.eventOpenId, name: "Extra res" }),
      fx.clubSlug
    );
    const createBody = await createRes.json();
    const newId = createBody.data.venueTable.id as string;

    await insertRawReservation({
      tenantId: fx.tenantId,
      eventId: fx.eventOpenId,
      venueTableId: newId,
      status: "RESERVED",
    });

    const res = await callDelete(deleteReq(fx.clubSlug, newId, ck), fx.clubSlug, newId);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error?.code).toBe("HAS_RESERVATIONS");
  });

  it("403 senza ruolo di edit live (staff)", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const staff = await seedMemberUser(fx.tenantId, "staff");
    const ck = await cookie(staff, fx.tenantId);

    const res = await callPost(
      postReq(fx.clubSlug, ck, { eventId: fx.eventOpenId, name: "Nope" }),
      fx.clubSlug
    );
    expect(res.status).toBe(403);
  });
});
