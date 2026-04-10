import { describe, it, expect } from "vitest";
import { getHttpStatusForAppErrorCode } from "@/lib/cambusa/http-status-for-code";
import { CambusaOrdersErrorCode } from "@/lib/cambusa/error-codes";
import { RESERVATION_STALE_WRITE_CODE } from "@/lib/optimistic-write-codes";
import { RESERVATION_NOT_FOUND_CODE } from "@/services/reservations.service";
import { LIVE_CONTEXT_CODES } from "@/services/events/live-context.service";
import { jsonErrorStructured } from "@/lib/api-response";
import { nextResponseForServiceError } from "@/lib/cambusa/api-error-response";

describe("Fase 0 — mapper HTTP codice → status", () => {
  it("validazione / bad request → 400", () => {
    expect(getHttpStatusForAppErrorCode(CambusaOrdersErrorCode.INVALID_PAYLOAD)).toBe(400);
    expect(getHttpStatusForAppErrorCode(CambusaOrdersErrorCode.BAD_REQUEST)).toBe(400);
  });

  it("non autenticato → 401", () => {
    expect(getHttpStatusForAppErrorCode(CambusaOrdersErrorCode.UNAUTHORIZED)).toBe(401);
  });

  it("permesso negato → 403", () => {
    expect(getHttpStatusForAppErrorCode(CambusaOrdersErrorCode.OPERATION_NOT_ALLOWED_ROLE)).toBe(403);
  });

  it("risorsa assente → 404", () => {
    expect(getHttpStatusForAppErrorCode(RESERVATION_NOT_FOUND_CODE)).toBe(404);
    expect(getHttpStatusForAppErrorCode(CambusaOrdersErrorCode.ORDER_NOT_FOUND)).toBe(404);
  });

  it("conflitto / contesto serata / stale → 409", () => {
    expect(getHttpStatusForAppErrorCode(RESERVATION_STALE_WRITE_CODE)).toBe(409);
    expect(getHttpStatusForAppErrorCode(LIVE_CONTEXT_CODES.EVENT_CLOSED)).toBe(409);
    expect(getHttpStatusForAppErrorCode(CambusaOrdersErrorCode.DRAFT_LOCK_HELD_BY_OTHER)).toBe(409);
  });

  it("internal service → 500", () => {
    expect(getHttpStatusForAppErrorCode("INTERNAL")).toBe(500);
    expect(getHttpStatusForAppErrorCode(CambusaOrdersErrorCode.INTERNAL_ERROR)).toBe(500);
  });

  it("codice sconosciuto / typo → 500 (non 400: non è errore client)", () => {
    expect(getHttpStatusForAppErrorCode("TOTALLY_UNKNOWN_CODE_XYZ")).toBe(500);
    expect(getHttpStatusForAppErrorCode("RESERVATION_STALE_WRTIE")).toBe(500);
  });

  it("nextResponseForServiceError: body + status coerenti (stale write)", async () => {
    const res = nextResponseForServiceError(
      {
        ok: false,
        code: RESERVATION_STALE_WRITE_CODE,
        message: "Versione non aggiornata",
        currentUpdatedAt: "t1",
      },
      "req-1"
    );
    expect(res.status).toBe(409);
    const body = (await res.json()) as ReturnType<typeof jsonErrorStructured>;
    expect(body.ok).toBe(false);
    expect(body.requestId).toBe("req-1");
    if (typeof body.error === "object" && body.error !== null && "code" in body.error) {
      expect(body.error.code).toBe(RESERVATION_STALE_WRITE_CODE);
      expect(body.error.details).toEqual({ currentUpdatedAt: "t1" });
    } else {
      throw new Error("expected structured error");
    }
  });
});
