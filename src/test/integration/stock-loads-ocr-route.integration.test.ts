/**
 * TS-2.2 — Route OCR bolle via AI Gateway.
 *
 * Il gateway è mockato (mai provider reali nei test): qui si verifica il
 * contratto della route — successo con aiRequestId nella risposta, consenso
 * mancante → 403 AI_CONSENT_REQUIRED, budget esaurito → 429 BUDGET_EXCEEDED —
 * e la mappatura gateway→dominio del service.
 */
import { describe, it, expect, beforeAll, vi } from "vitest";
import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { createSessionToken, getCookieName } from "@/lib/auth";

const runMock = vi.fn();
vi.mock("@/modules/core/ai/gateway", () => ({
  aiGateway: { run: (args: unknown) => runMock(args) },
}));

import { POST as ocrPOST } from "@/app/api/club/[clubSlug]/stock-loads/ocr/route";

const now = () => new Date().toISOString();

let clubSlug: string;
let cookie: string;

beforeAll(async () => {
  const tenantId = crypto.randomUUID();
  const userId = crypto.randomUUID();
  clubSlug = `ocr-${tenantId.replace(/-/g, "").slice(0, 10)}`;
  // Piano pilot: le feature (club.ocr_bolle, ai.enabled) arrivano dal seed
  // delle migrazioni; i moduli vanno attivati per tenant.
  await db.insert(schema.tenants).values({
    id: tenantId,
    name: "OCR Club",
    slug: clubSlug,
    type: "club",
    status: "active",
    plan: "pilot",
    createdAt: now(),
  });
  for (const moduleKey of ["core", "club"]) {
    await db.insert(schema.tenantModules).values({
      id: crypto.randomUUID(),
      tenantId,
      moduleKey,
      status: "active",
      activatedAt: now(),
      source: "manual",
      createdAt: now(),
      updatedAt: now(),
    });
  }
  await db.insert(schema.users).values({
    id: userId,
    email: `${clubSlug}@test.local`,
    passwordHash: "x",
    displayName: "OCR Owner",
    emailVerifiedAt: Date.now(),
    createdAt: now(),
  });
  await db.insert(schema.memberships).values({
    id: crypto.randomUUID(),
    tenantId,
    userId,
    role: "owner",
    scopeType: "ALL",
    createdAt: now(),
  });
  const token = await createSessionToken({
    uid: userId,
    userId,
    email: `${clubSlug}@test.local`,
    name: "OCR Owner",
    tenantId,
    role: "owner",
    via: "password",
  });
  cookie = `${getCookieName()}=${encodeURIComponent(token)}`;
});

function ocrRequest(): NextRequest {
  const form = new FormData();
  form.append("file", new File([new Uint8Array([137, 80, 78, 71])], "bolla.png", { type: "image/png" }));
  const headers = new Headers({ cookie });
  return new NextRequest(`http://localhost/api/club/${clubSlug}/stock-loads/ocr`, {
    method: "POST",
    headers,
    body: form,
  });
}

const params = () => ({ params: Promise.resolve({ clubSlug }) });

describe("POST stock-loads/ocr via gateway (TS-2.2)", () => {
  it("successo: extracted (con suggestedCategory), matches e aiRequestId nella risposta", async () => {
    runMock.mockResolvedValueOnce({
      ok: true,
      data: {
        supplierName: "Superhoreca srl",
        documentRef: "DDT 2568",
        documentDate: "2026-09-17",
        lines: [
          {
            rawName: "VODKA GREY GOOSE CL.70",
            quantity: 6,
            unit: "BT",
            packSize: null,
            volumeMl: 700,
            unitPriceCents: 3090,
            lineTotalCents: 18540,
            suggestedCategory: "Vodka",
            notes: null,
          },
        ],
        confidence: "high",
      },
      aiRequestId: "air-123",
      provider: "anthropic",
      model: "m",
      usage: { tokensIn: 1, tokensOut: 1 },
      costMicros: 10,
    });

    const res = await ocrPOST(ocrRequest(), params());
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      data: { aiRequestId: string; extracted: { lines: Array<{ suggestedCategory: string }> }; matches: unknown[] };
    };
    expect(json.ok).toBe(true);
    expect(json.data.aiRequestId).toBe("air-123");
    expect(json.data.extracted.lines[0].suggestedCategory).toBe("Vodka");
    expect(Array.isArray(json.data.matches)).toBe(true);

    const gwArgs = runMock.mock.calls.at(-1)?.[0] as { task: string; module: string };
    expect(gwArgs.task).toBe("inventory.ddt_extract");
    expect(gwArgs.module).toBe("club");
  });

  it("tenant senza consenso → 403 AI_CONSENT_REQUIRED", async () => {
    runMock.mockResolvedValueOnce({
      ok: false,
      code: "AI_CONSENT_REQUIRED",
      message: "x",
      aiRequestId: "air-denied",
    });
    const res = await ocrPOST(ocrRequest(), params());
    expect(res.status).toBe(403);
    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe("AI_CONSENT_REQUIRED");
  });

  it("budget esaurito → 429 BUDGET_EXCEEDED", async () => {
    runMock.mockResolvedValueOnce({
      ok: false,
      code: "BUDGET_EXCEEDED",
      message: "x",
      aiRequestId: "air-budget",
    });
    const res = await ocrPOST(ocrRequest(), params());
    expect(res.status).toBe(429);
    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe("BUDGET_EXCEEDED");
  });
});
