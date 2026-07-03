import { describe, it, expect, beforeEach, vi } from "vitest";

/**
 * N8 — gate preferenze sul push: se il canale push è disattivato per la
 * categoria, sendPushToUser NON deve inviare nulla, anche con subscription
 * presenti. Mock di DB/repos/trasporto per isolare la sola logica di gating.
 */

const dbRun = vi.fn();
const dbPrepare = vi.fn((..._args: unknown[]) => ({ run: dbRun }));
vi.mock("@/db", () => ({ sqliteDb: { prepare: (...args: unknown[]) => dbPrepare(...args) } }));

const getPrefsJson = vi.fn<(userId: string) => string | null>();
vi.mock("@/repos/notification-prefs.repo", () => ({
  getPrefsJson: (userId: string) => getPrefsJson(userId),
}));

const listByUserId = vi.fn();
const deleteByEndpoint = vi.fn();
vi.mock("@/repos/push-subscriptions.repo", () => ({
  listByUserId: (userId: string) => listByUserId(userId),
  deleteByEndpoint: (endpoint: string) => deleteByEndpoint(endpoint),
}));

const pushEnabled = vi.fn(() => true);
const sendWebPush = vi.fn(async (..._args: unknown[]) => {});
vi.mock("@/lib/push", () => ({
  pushEnabled: () => pushEnabled(),
  sendWebPush: (...args: unknown[]) => sendWebPush(...args),
}));

import {
  sendPushToUser,
  channelEnabled,
  createNotification,
} from "@/services/notifications.service";

const ONE_SUB = [{ endpoint: "https://push.example/abc", p256dh: "key", auth: "auth" }];

describe("push prefs gate (N8)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pushEnabled.mockReturnValue(true);
    listByUserId.mockReturnValue(ONE_SUB);
  });

  it("push OFF per la categoria ⇒ nessun invio anche con subscription", async () => {
    // reservation_created → categoria reservations; push disattivato.
    getPrefsJson.mockReturnValue(JSON.stringify({ reservations: { email: true, push: false } }));

    await sendPushToUser("u1", { type: "reservation_created", title: "Prenotazione" });

    expect(sendWebPush).not.toHaveBeenCalled();
    // Con push off non serve nemmeno leggere le subscription.
    expect(listByUserId).not.toHaveBeenCalled();
  });

  it("push ON (default) ⇒ invia a ciascuna subscription", async () => {
    getPrefsJson.mockReturnValue(null); // default: reservations.push = true

    await sendPushToUser("u1", { type: "reservation_created", title: "Prenotazione" });

    expect(sendWebPush).toHaveBeenCalledTimes(1);
    expect(sendWebPush).toHaveBeenCalledWith(
      { endpoint: "https://push.example/abc", keys: { p256dh: "key", auth: "auth" } },
      expect.objectContaining({ type: "reservation_created", title: "Prenotazione" })
    );
  });

  it("VAPID non configurato ⇒ nessun invio (corto circuito prima delle pref)", async () => {
    pushEnabled.mockReturnValue(false);
    getPrefsJson.mockReturnValue(null);

    await sendPushToUser("u1", { type: "reservation_created", title: "x" });

    expect(sendWebPush).not.toHaveBeenCalled();
    expect(getPrefsJson).not.toHaveBeenCalled();
  });

  it("channelEnabled: sicurezza email sempre true anche se disattivata nelle pref", () => {
    getPrefsJson.mockReturnValue(JSON.stringify({ security: { email: false, push: false } }));
    expect(channelEnabled("u1", "security_alert", "email")).toBe(true);
    expect(channelEnabled("u1", "security_alert", "push")).toBe(false);
  });

  it("subscription morta (410) ⇒ viene rimossa via deleteByEndpoint", async () => {
    getPrefsJson.mockReturnValue(null); // push on
    sendWebPush.mockRejectedValueOnce(Object.assign(new Error("gone"), { statusCode: 410 }));

    await sendPushToUser("u1", { type: "reservation_created", title: "x" });

    expect(deleteByEndpoint).toHaveBeenCalledTimes(1);
    expect(deleteByEndpoint).toHaveBeenCalledWith("https://push.example/abc");
  });

  it("invia a OGNI subscription (Promise.all, non early-return sulla prima)", async () => {
    getPrefsJson.mockReturnValue(null); // push on
    listByUserId.mockReturnValue([
      { endpoint: "https://push.example/a", p256dh: "k1", auth: "a1" },
      { endpoint: "https://push.example/b", p256dh: "k2", auth: "a2" },
    ]);

    await sendPushToUser("u1", { type: "reservation_created", title: "x" });

    expect(sendWebPush).toHaveBeenCalledTimes(2);
  });

  it("createNotification scrive SEMPRE la riga in-app, anche con push OFF", async () => {
    // push disattivato per la categoria: la riga in-app deve comunque essere scritta.
    getPrefsJson.mockReturnValue(JSON.stringify({ reservations: { email: true, push: false } }));

    createNotification({ userId: "u1", type: "reservation_created", title: "t", body: "b" });
    await Promise.resolve(); // flush del fire-and-forget push

    expect(dbPrepare).toHaveBeenCalledTimes(1);
    expect(dbRun).toHaveBeenCalledTimes(1);
    // Gate push off ⇒ niente invio né lettura subscription.
    expect(sendWebPush).not.toHaveBeenCalled();
    expect(listByUserId).not.toHaveBeenCalled();
  });
});
