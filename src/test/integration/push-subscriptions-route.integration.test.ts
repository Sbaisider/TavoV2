/**
 * Route /api/me/push-subscriptions (N2): auth, validazione input, upsert/delete,
 * e regressione di sicurezza sull'IDOR — un utente NON può dirottare a sé
 * l'endpoint (bearer secret del browser) di un altro utente.
 */
import { describe, it, expect } from "vitest";
import { sqliteDb } from "@/db";
import { createSessionToken } from "@/lib/auth";

const url = process.env.DATABASE_URL ?? "";
if (!url.includes("tavo-reservations-integration")) {
  throw new Error("Expected DATABASE_URL from vitest-setup (clone of data/sqlite.db).");
}

const nowIso = () => new Date().toISOString();
const uniqEmail = (p: string) => `${p}-${crypto.randomUUID()}@test.local`;
const uniqEndpoint = () => `https://push.example.com/${crypto.randomUUID()}`;

function seedUser(email: string): string {
  const id = crypto.randomUUID();
  sqliteDb
    .prepare(
      `INSERT INTO users (id, email, password_hash, display_name, created_at) VALUES (?, ?, ?, ?, ?)`
    )
    .run(id, email.toLowerCase(), "x", email.split("@")[0], nowIso());
  return id;
}

// verifySessionToken esige tenantId + role non vuoti, anche se la route /api/me non li usa.
async function tokenFor(uid: string, email: string): Promise<string> {
  return createSessionToken({ uid, email, name: "Test", tenantId: crypto.randomUUID(), role: "owner" });
}

async function makeReq(method: string, token: string | null, body: unknown) {
  const { NextRequest } = await import("next/server");
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.cookie = `tavo_session=${token}`;
  return new NextRequest("http://localhost/api/me/push-subscriptions", {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const validSub = (endpoint: string) => ({ endpoint, keys: { p256dh: "p256dh-key", auth: "auth-key" } });

function subRow(endpoint: string) {
  return sqliteDb
    .prepare("SELECT user_id AS userId, p256dh, auth FROM push_subscriptions WHERE endpoint = ?")
    .get(endpoint) as { userId: string; p256dh: string; auth: string } | undefined;
}

describe("/api/me/push-subscriptions route (N2)", () => {
  it("POST senza auth → 401", async () => {
    const { POST } = await import("@/app/api/me/push-subscriptions/route");
    const res = await POST(await makeReq("POST", null, validSub(uniqEndpoint())));
    expect(res.status).toBe(401);
  });

  it("POST body non valido (manca keys) → 400", async () => {
    const { POST } = await import("@/app/api/me/push-subscriptions/route");
    const uid = seedUser(uniqEmail("u"));
    const token = await tokenFor(uid, "u@test.local");
    const res = await POST(await makeReq("POST", token, { endpoint: uniqEndpoint() }));
    expect(res.status).toBe(400);
  });

  it("POST valido → 200 e subscription persistita per l'utente", async () => {
    const { POST } = await import("@/app/api/me/push-subscriptions/route");
    const uid = seedUser(uniqEmail("u"));
    const token = await tokenFor(uid, "u@test.local");
    const endpoint = uniqEndpoint();
    const res = await POST(await makeReq("POST", token, validSub(endpoint)));
    expect(res.status).toBe(200);
    expect(subRow(endpoint)?.userId).toBe(uid);
  });

  it("POST ripetuto dallo stesso utente ruota le chiavi (no duplicati)", async () => {
    const { POST } = await import("@/app/api/me/push-subscriptions/route");
    const uid = seedUser(uniqEmail("u"));
    const token = await tokenFor(uid, "u@test.local");
    const endpoint = uniqEndpoint();
    await POST(await makeReq("POST", token, validSub(endpoint)));
    await POST(
      await makeReq("POST", token, { endpoint, keys: { p256dh: "rotated", auth: "rotated-auth" } })
    );
    const row = subRow(endpoint);
    expect(row?.userId).toBe(uid);
    expect(row?.p256dh).toBe("rotated");
  });

  it("DELETE valido → 200 e subscription rimossa", async () => {
    const { POST, DELETE } = await import("@/app/api/me/push-subscriptions/route");
    const uid = seedUser(uniqEmail("u"));
    const token = await tokenFor(uid, "u@test.local");
    const endpoint = uniqEndpoint();
    await POST(await makeReq("POST", token, validSub(endpoint)));
    const res = await DELETE(await makeReq("DELETE", token, { endpoint }));
    expect(res.status).toBe(200);
    expect(subRow(endpoint)).toBeUndefined();
  });

  it("SECURITY: un utente NON può dirottare l'endpoint di un altro (IDOR)", async () => {
    const { POST } = await import("@/app/api/me/push-subscriptions/route");
    const aId = seedUser(uniqEmail("a"));
    const bId = seedUser(uniqEmail("b"));
    const tokenA = await tokenFor(aId, "a@test.local");
    const tokenB = await tokenFor(bId, "b@test.local");
    const endpoint = uniqEndpoint();

    // A sottoscrive l'endpoint.
    await POST(await makeReq("POST", tokenA, validSub(endpoint)));
    expect(subRow(endpoint)?.userId).toBe(aId);

    // B prova a riassegnarlo a sé con chiavi proprie → 200 ma NESSUN dirottamento.
    const res = await POST(
      await makeReq("POST", tokenB, { endpoint, keys: { p256dh: "attacker", auth: "attacker-auth" } })
    );
    expect(res.status).toBe(200);
    const row = subRow(endpoint);
    expect(row?.userId).toBe(aId); // ancora di A
    expect(row?.p256dh).toBe("p256dh-key"); // chiavi di A intatte
  });

  it("SECURITY: la DELETE è scoped sull'utente (B non cancella l'endpoint di A)", async () => {
    const { POST, DELETE } = await import("@/app/api/me/push-subscriptions/route");
    const aId = seedUser(uniqEmail("a"));
    const bId = seedUser(uniqEmail("b"));
    const tokenA = await tokenFor(aId, "a@test.local");
    const tokenB = await tokenFor(bId, "b@test.local");
    const endpoint = uniqEndpoint();

    await POST(await makeReq("POST", tokenA, validSub(endpoint)));
    const res = await DELETE(await makeReq("DELETE", tokenB, { endpoint }));
    expect(res.status).toBe(200); // idempotente lato API
    expect(subRow(endpoint)?.userId).toBe(aId); // ma la riga di A resta
  });
});
