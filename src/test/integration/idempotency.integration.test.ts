/**
 * Copertura del wrapper di idempotenza (H1–H3): src/lib/idempotency.ts.
 * Esercita le invarianti chiave senza passare dall'HTTP reale.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { withIdempotency } from "@/lib/idempotency";
import { db } from "@/db";
import { idempotencyKeys } from "@/db/schema";

const SCOPE = "test.idem";

function makeReq(key?: string): NextRequest {
  const headers: Record<string, string> = {};
  if (key) headers["idempotency-key"] = key;
  return new NextRequest("http://test.local/api/test", { method: "POST", headers });
}

async function bodyOf(res: NextResponse): Promise<unknown> {
  return JSON.parse(await res.clone().text());
}

beforeEach(async () => {
  await db.delete(idempotencyKeys).where(eq(idempotencyKeys.scope, SCOPE));
});

describe("withIdempotency", () => {
  it("senza header esegue produce ad ogni chiamata (nessun dedup)", async () => {
    let calls = 0;
    const produce = async () => {
      calls += 1;
      return NextResponse.json({ ok: true, n: calls });
    };
    await withIdempotency(makeReq(), { scope: SCOPE, tenantId: "t1", requestId: "r1" }, produce);
    await withIdempotency(makeReq(), { scope: SCOPE, tenantId: "t1", requestId: "r2" }, produce);
    expect(calls).toBe(2);
  });

  it("stessa chiave + stesso payload → produce gira una volta, il replay è in cache", async () => {
    let calls = 0;
    const produce = async () => {
      calls += 1;
      return NextResponse.json({ ok: true, n: calls }, { status: 201 });
    };
    const opts = { scope: SCOPE, tenantId: "t1", requestId: "r", bodyForHash: { a: 1 } };

    const first = await withIdempotency(makeReq("k1"), opts, produce);
    const second = await withIdempotency(makeReq("k1"), opts, produce);

    expect(calls).toBe(1);
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.headers.get("idempotent-replay")).toBe("true");
    expect(await bodyOf(first)).toEqual({ ok: true, n: 1 });
    expect(await bodyOf(second)).toEqual({ ok: true, n: 1 });
  });

  it("stessa chiave + payload diverso → 422 IDEMPOTENCY_KEY_REUSE", async () => {
    const produce = async () => NextResponse.json({ ok: true });
    await withIdempotency(
      makeReq("k2"),
      { scope: SCOPE, tenantId: "t1", requestId: "r", bodyForHash: { a: 1 } },
      produce
    );
    const reuse = await withIdempotency(
      makeReq("k2"),
      { scope: SCOPE, tenantId: "t1", requestId: "r", bodyForHash: { a: 2 } },
      produce
    );
    expect(reuse.status).toBe(422);
    const body = (await bodyOf(reuse)) as { error: { code: string } };
    expect(body.error.code).toBe("IDEMPOTENCY_KEY_REUSE");
  });

  it("risposta non-2xx non viene messa in cache (la chiave si libera per il retry)", async () => {
    let calls = 0;
    const produce = async () => {
      calls += 1;
      // prima volta fallisce, seconda riesce
      return calls === 1
        ? NextResponse.json({ error: "boom" }, { status: 409 })
        : NextResponse.json({ ok: true }, { status: 200 });
    };
    const opts = { scope: SCOPE, tenantId: "t1", requestId: "r", bodyForHash: { a: 1 } };

    const first = await withIdempotency(makeReq("k3"), opts, produce);
    const second = await withIdempotency(makeReq("k3"), opts, produce);

    expect(first.status).toBe(409);
    expect(second.status).toBe(200);
    expect(calls).toBe(2);
  });

  it("una richiesta gemella ancora in corso → 409 IDEMPOTENCY_IN_PROGRESS", async () => {
    // Simula un claim in_progress recente lasciato da una richiesta concorrente.
    await db.insert(idempotencyKeys).values({
      id: "inprog-1",
      tenantId: "t1",
      scope: SCOPE,
      idemKey: "k4",
      userId: null,
      requestHash: null,
      statusCode: null,
      responseBody: null,
      state: "in_progress",
      createdAt: Date.now(),
      completedAt: null,
    });

    let calls = 0;
    const res = await withIdempotency(
      makeReq("k4"),
      { scope: SCOPE, tenantId: "t1", requestId: "r", bodyForHash: { a: 1 } },
      async () => {
        calls += 1;
        return NextResponse.json({ ok: true });
      }
    );

    expect(res.status).toBe(409);
    expect(calls).toBe(0);
    const body = (await bodyOf(res)) as { error: { code: string } };
    expect(body.error.code).toBe("IDEMPOTENCY_IN_PROGRESS");
  });
});
