/**
 * B.9 — bus pub/sub in-memory per la sync realtime multi-client della serata.
 */
import { describe, it, expect } from "vitest";
import {
  subscribeSerataSync,
  publishSerataSync,
  countSerataSyncSubscribers,
  type SerataSyncMessage,
} from "@/lib/serata-sync-bus";

describe("serata-sync-bus", () => {
  it("publish consegna il messaggio ai sottoscrittori del canale (tenant, evento)", () => {
    const received: SerataSyncMessage[] = [];
    const unsub = subscribeSerataSync("t1", "e1", (msg) => received.push(msg));

    publishSerataSync("t1", "e1", ["reservations", "live"]);

    expect(received).toHaveLength(1);
    expect(received[0].eventId).toBe("e1");
    expect(received[0].domains).toEqual(["reservations", "live"]);
    expect(typeof received[0].ts).toBe("number");

    unsub();
  });

  it("isolamento: tenant diverso o evento diverso non riceve", () => {
    const a: SerataSyncMessage[] = [];
    const b: SerataSyncMessage[] = [];
    const c: SerataSyncMessage[] = [];
    const unsubA = subscribeSerataSync("t1", "e1", (m) => a.push(m));
    const unsubB = subscribeSerataSync("t2", "e1", (m) => b.push(m));
    const unsubC = subscribeSerataSync("t1", "e2", (m) => c.push(m));

    publishSerataSync("t1", "e1", ["live"]);

    expect(a).toHaveLength(1);
    expect(b).toHaveLength(0);
    expect(c).toHaveLength(0);

    unsubA();
    unsubB();
    unsubC();
  });

  it("unsubscribe rimuove il listener ed è idempotente", () => {
    const received: SerataSyncMessage[] = [];
    const unsub = subscribeSerataSync("t1", "e1", (m) => received.push(m));
    expect(countSerataSyncSubscribers("t1", "e1")).toBe(1);

    unsub();
    unsub();
    expect(countSerataSyncSubscribers("t1", "e1")).toBe(0);

    publishSerataSync("t1", "e1", ["live"]);
    expect(received).toHaveLength(0);
  });

  it("un listener che lancia non blocca gli altri", () => {
    const received: SerataSyncMessage[] = [];
    const unsubBroken = subscribeSerataSync("t1", "e1", () => {
      throw new Error("listener rotto");
    });
    const unsubOk = subscribeSerataSync("t1", "e1", (m) => received.push(m));

    expect(() => publishSerataSync("t1", "e1", ["reservations"])).not.toThrow();
    expect(received).toHaveLength(1);

    unsubBroken();
    unsubOk();
  });

  it("publish senza sottoscrittori non lancia", () => {
    expect(() => publishSerataSync("t-vuoto", "e-vuoto", ["tables"])).not.toThrow();
  });

  it("più sottoscrittori sullo stesso canale ricevono tutti (scenario multi-tablet)", () => {
    const counts = [0, 0, 0];
    const unsubs = counts.map((_, i) =>
      subscribeSerataSync("t1", "e1", () => {
        counts[i] += 1;
      })
    );

    publishSerataSync("t1", "e1", ["live"]);
    publishSerataSync("t1", "e1", ["reservations"]);

    expect(counts).toEqual([2, 2, 2]);
    unsubs.forEach((u) => u());
    expect(countSerataSyncSubscribers("t1", "e1")).toBe(0);
  });
});
