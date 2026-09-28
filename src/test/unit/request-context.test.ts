/**
 * TS-1.2 — Il contesto di richiesta è isolato per catena async e annidabile.
 */
import { describe, it, expect } from "vitest";
import {
  runWithRequestContext,
  getRequestContext,
} from "@/modules/core/tenancy/request-context";

describe("request-context (TS-1.2)", () => {
  it("fuori da runWithRequestContext non c'è contesto", () => {
    expect(getRequestContext()).toBeUndefined();
  });

  it("dentro runWithRequestContext il contesto è visibile anche dopo un await", async () => {
    await runWithRequestContext({ requestId: "r1", tenantId: "t1", userId: "u1" }, async () => {
      expect(getRequestContext()?.requestId).toBe("r1");
      await new Promise((r) => setTimeout(r, 1));
      expect(getRequestContext()?.tenantId).toBe("t1");
    });
    expect(getRequestContext()).toBeUndefined();
  });

  it("due richieste concorrenti non si mischiano", async () => {
    const seen: string[] = [];
    const req = (id: string, delayMs: number) =>
      runWithRequestContext({ requestId: id }, async () => {
        await new Promise((r) => setTimeout(r, delayMs));
        seen.push(`${id}:${getRequestContext()?.requestId}`);
      });
    await Promise.all([req("a", 8), req("b", 1), req("c", 4)]);
    expect(seen.sort()).toEqual(["a:a", "b:b", "c:c"]);
  });

  it("il contesto annidato ripristina quello esterno all'uscita", () => {
    runWithRequestContext({ requestId: "outer" }, () => {
      runWithRequestContext({ requestId: "inner", module: "club" }, () => {
        expect(getRequestContext()?.requestId).toBe("inner");
        expect(getRequestContext()?.module).toBe("club");
      });
      expect(getRequestContext()?.requestId).toBe("outer");
      expect(getRequestContext()?.module).toBeUndefined();
    });
  });
});
