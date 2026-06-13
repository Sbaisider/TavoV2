/**
 * SSE serata-stream (B.9): handshake `connected`, inoltro `sync` su publishSerataSync,
 * gating auth (401/400/404/403) e lifecycle subscribe/unsubscribe del bus in-memory.
 *
 * Testa direttamente il route handler GET con una sessione JWT forgiata e legge il
 * ReadableStream restituito (niente server HTTP reale): copre il wire end-to-end del
 * route, che finora aveva solo i test unit del bus.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { createSessionToken, getCookieName } from "@/lib/auth";
import {
  publishSerataSync,
  countSerataSyncSubscribers,
} from "@/lib/serata-sync-bus";
import { GET } from "@/app/api/club/[clubSlug]/serata-stream/route";
import { seedTenantLocationsOpenEventAndVenueTables } from "./reservations-domain.fixtures";

const now = () => new Date().toISOString();

async function seedMemberUser(
  tenantId: string,
  role: "owner" | "manager" | "staff" = "owner"
): Promise<string> {
  const userId = crypto.randomUUID();
  await db.insert(schema.users).values({
    id: userId,
    email: `sse-${userId.slice(0, 8)}@test.local`,
    passwordHash: "x",
    displayName: "SSE Member",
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
  return userId;
}

async function seedUserNoMembership(): Promise<string> {
  const userId = crypto.randomUUID();
  await db.insert(schema.users).values({
    id: userId,
    email: `sse-nm-${userId.slice(0, 8)}@test.local`,
    passwordHash: "x",
    displayName: "SSE Outsider",
    createdAt: now(),
  });
  return userId;
}

async function sessionCookie(userId: string, tenantId: string): Promise<string> {
  const token = await createSessionToken({
    uid: userId,
    userId,
    email: `${userId.slice(0, 8)}@test.local`,
    name: "SSE",
    tenantId,
    role: "owner",
  });
  return `${getCookieName()}=${encodeURIComponent(token)}`;
}

function makeRequest(
  clubSlug: string,
  opts: { eventId?: string; cookie?: string; signal?: AbortSignal } = {}
): NextRequest {
  const qs = opts.eventId ? `?eventId=${encodeURIComponent(opts.eventId)}` : "";
  const headers = new Headers();
  if (opts.cookie) headers.set("cookie", opts.cookie);
  return new NextRequest(`http://localhost/api/club/${clubSlug}/serata-stream${qs}`, {
    headers,
    signal: opts.signal,
  });
}

const callGet = (req: NextRequest, clubSlug: string) =>
  GET(req, { params: Promise.resolve({ clubSlug }) });

type SseEvent = { event?: string; data?: string; retry?: string };

function parseFrame(raw: string): SseEvent | null {
  const ev: SseEvent = {};
  for (const line of raw.split("\n")) {
    const ci = line.indexOf(":");
    if (ci === -1) continue;
    const field = line.slice(0, ci).trim();
    const val = line.slice(ci + 1).trim();
    if (field === "event") ev.event = val;
    else if (field === "data") ev.data = val;
    else if (field === "retry") ev.retry = val;
  }
  return ev.event || ev.retry || ev.data ? ev : null;
}

/** Legge frame SSE finché `until` è vero o scade `timeoutMs`. */
async function readFrames(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  until: (frames: SseEvent[]) => boolean,
  timeoutMs = 4000
): Promise<SseEvent[]> {
  const decoder = new TextDecoder();
  const frames: SseEvent[] = [];
  let buf = "";
  while (!until(frames)) {
    const { value, done } = await Promise.race([
      reader.read(),
      new Promise<{ value: undefined; done: true }>((resolve) =>
        setTimeout(() => resolve({ value: undefined, done: true }), timeoutMs)
      ),
    ]);
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.indexOf("\n\n")) !== -1) {
      const frame = parseFrame(buf.slice(0, idx));
      buf = buf.slice(idx + 2);
      if (frame) frames.push(frame);
    }
  }
  return frames;
}

describe("SSE serata-stream (B.9)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  it("connected handshake + retry, poi inoltra `sync` su publishSerataSync e pulisce il bus alla chiusura", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedMemberUser(fx.tenantId);
    const cookie = await sessionCookie(userId, fx.tenantId);

    expect(countSerataSyncSubscribers(fx.tenantId, fx.eventOpenId)).toBe(0);

    const res = await callGet(
      makeRequest(fx.clubSlug, { eventId: fx.eventOpenId, cookie }),
      fx.clubSlug
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/event-stream");
    expect(res.headers.get("cache-control")).toContain("no-cache");
    expect(res.body).not.toBeNull();

    // start() del ReadableStream è sincrono → il subscribe è già avvenuto.
    expect(countSerataSyncSubscribers(fx.tenantId, fx.eventOpenId)).toBe(1);

    const reader = res.body!.getReader();

    // Handshake: retry directive + evento connected con l'eventId.
    const handshake = await readFrames(reader, (f) =>
      f.some((x) => x.event === "connected")
    );
    expect(handshake.some((f) => f.retry === "3000")).toBe(true);
    const connected = handshake.find((f) => f.event === "connected")!;
    expect(JSON.parse(connected.data!)).toEqual({ eventId: fx.eventOpenId });

    // Una mutazione pubblica un segnale → arriva come evento `sync`.
    publishSerataSync(fx.tenantId, fx.eventOpenId, ["reservations", "live"]);
    const withSync = await readFrames(reader, (f) =>
      f.some((x) => x.event === "sync")
    );
    const sync = withSync.find((f) => f.event === "sync")!;
    const syncData = JSON.parse(sync.data!);
    expect(syncData.eventId).toBe(fx.eventOpenId);
    expect(syncData.domains).toEqual(["reservations", "live"]);
    expect(typeof syncData.ts).toBe("number");

    // Chiusura client → cancel() dello stream → unsubscribe dal bus.
    await reader.cancel();
    expect(countSerataSyncSubscribers(fx.tenantId, fx.eventOpenId)).toBe(0);
  });

  it("non instrada segnali di altri eventi sullo stesso tenant", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedMemberUser(fx.tenantId);
    const cookie = await sessionCookie(userId, fx.tenantId);

    const res = await callGet(
      makeRequest(fx.clubSlug, { eventId: fx.eventOpenId, cookie }),
      fx.clubSlug
    );
    const reader = res.body!.getReader();
    await readFrames(reader, (f) => f.some((x) => x.event === "connected"));

    // Segnale per un evento diverso → non deve arrivare alcun `sync`.
    publishSerataSync(fx.tenantId, "altro-evento-id", ["live"]);
    const frames = await readFrames(reader, (f) => f.some((x) => x.event === "sync"), 800);
    expect(frames.some((f) => f.event === "sync")).toBe(false);

    await reader.cancel();
  });

  it("401 senza cookie di sessione", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const res = await callGet(
      makeRequest(fx.clubSlug, { eventId: fx.eventOpenId }),
      fx.clubSlug
    );
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("UNAUTHORIZED");
  });

  it("400 senza eventId", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedMemberUser(fx.tenantId);
    const cookie = await sessionCookie(userId, fx.tenantId);
    const res = await callGet(makeRequest(fx.clubSlug, { cookie }), fx.clubSlug);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe("BAD_REQUEST");
  });

  it("404 con club inesistente", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedMemberUser(fx.tenantId);
    const cookie = await sessionCookie(userId, fx.tenantId);
    const res = await callGet(
      makeRequest("club-che-non-esiste", { eventId: fx.eventOpenId, cookie }),
      "club-che-non-esiste"
    );
    expect(res.status).toBe(404);
  });

  it("403 per utente senza membership sul club", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const outsiderId = await seedUserNoMembership();
    const cookie = await sessionCookie(outsiderId, fx.tenantId);
    const res = await callGet(
      makeRequest(fx.clubSlug, { eventId: fx.eventOpenId, cookie }),
      fx.clubSlug
    );
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe("FORBIDDEN");
  });

  it("404 con eventId di un altro tenant", async () => {
    const fxA = await seedTenantLocationsOpenEventAndVenueTables();
    const fxB = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedMemberUser(fxA.tenantId);
    const cookie = await sessionCookie(userId, fxA.tenantId);
    // Evento di B richiesto sul club A → not found (tenant mismatch).
    const res = await callGet(
      makeRequest(fxA.clubSlug, { eventId: fxB.eventOpenId, cookie }),
      fxA.clubSlug
    );
    expect(res.status).toBe(404);
  });
});
