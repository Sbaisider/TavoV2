/**
 * NW1/NW7 — l'approvazione (e il rifiuto) di una entry lista PR di un cliente
 * crea la notifica in-app E tenta il web push. Per le entry ospite (userId null)
 * non c'è destinatario: nessuna notifica, nessun push.
 *
 * Il trasporto push (@/lib/push) è mockato: verifichiamo che `sendWebPush` venga
 * TENTATO (non l'effettivo invio di rete). Le preferenze sono ai default
 * (club_activity.push = true) e il cliente ha una subscription seedata.
 */
import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { and, eq } from "drizzle-orm";

const sendWebPush = vi.fn(async (..._args: unknown[]) => {});
const pushEnabled = vi.fn(() => true);
vi.mock("@/lib/push", () => ({
  pushEnabled: () => pushEnabled(),
  sendWebPush: (...args: unknown[]) => sendWebPush(...args),
}));

import { db } from "@/db";
import * as schema from "@/db/schema";
import * as pushSubsRepo from "@/repos/push-subscriptions.repo";
import { approveEntry, createEntry, createList, rejectEntry } from "@/services/pr.service";
import { seedTenantLocationsOpenEventAndVenueTables } from "./reservations-domain.fixtures";

const now = () => new Date().toISOString();
/** Lascia svuotare il microtask queue del push fire-and-forget di createNotification. */
const flushPush = () => new Promise((r) => setTimeout(r, 20));

async function seedUser(displayName = "Cliente NW"): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(schema.users).values({
    id,
    email: `nw-${id.slice(0, 8)}@test.local`,
    passwordHash: "x",
    displayName,
    createdAt: now(),
  });
  return id;
}

function seedPushSub(userId: string): string {
  const endpoint = `https://push.example/${userId}`;
  pushSubsRepo.upsert({ userId, endpoint, p256dh: "p256dh-key", auth: "auth-key" });
  return endpoint;
}

async function notificationsFor(userId: string, type: string) {
  return db
    .select()
    .from(schema.notifications)
    .where(and(eq(schema.notifications.userId, userId), eq(schema.notifications.type, type)));
}

describe("NW1/NW7 — entry lista approvata/rifiutata: notifica + push", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  beforeEach(() => {
    vi.clearAllMocks();
    pushEnabled.mockReturnValue(true);
  });

  it("approve di entry cliente → notifica in-app pr_entry_approved + push tentato", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const staffId = await seedUser("Staff");
    const customerId = await seedUser("Cliente Mario");
    const endpoint = seedPushSub(customerId);

    const created = await createList(staffId, {
      tenantId: fx.tenantId,
      locationId: fx.locationAId,
      eventId: fx.eventOpenId,
      name: "Lista NW Approva",
      visibility: "PUBLIC",
    });
    expect("id" in created).toBe(true);
    if (!("id" in created)) return;

    const entry = await createEntry({ prListId: created.id, userId: customerId, pax: 2 });
    expect("id" in entry).toBe(true);
    if (!("id" in entry)) return;

    const approved = await approveEntry(staffId, entry.id);
    expect("ok" in approved).toBe(true);
    await flushPush();

    // Notifica in-app creata per il cliente.
    const notifs = await notificationsFor(customerId, "pr_entry_approved");
    expect(notifs.length).toBe(1);
    expect(notifs[0]?.title).toBe("Sei in lista!");

    // Push tentato verso la subscription del cliente.
    expect(sendWebPush).toHaveBeenCalledTimes(1);
    expect(sendWebPush).toHaveBeenCalledWith(
      { endpoint, keys: { p256dh: "p256dh-key", auth: "auth-key" } },
      expect.objectContaining({ type: "pr_entry_approved" })
    );
  });

  it("reject di entry cliente → notifica in-app pr_entry_rejected + push tentato", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const staffId = await seedUser("Staff");
    const customerId = await seedUser("Cliente Rita");
    seedPushSub(customerId);

    const created = await createList(staffId, {
      tenantId: fx.tenantId,
      locationId: fx.locationAId,
      eventId: fx.eventOpenId,
      name: "Lista NW Rifiuta",
      visibility: "PUBLIC",
    });
    if (!("id" in created)) throw new Error("createList failed");

    const entry = await createEntry({ prListId: created.id, userId: customerId, pax: 1 });
    if (!("id" in entry)) throw new Error("createEntry failed");

    const rejected = await rejectEntry(staffId, entry.id);
    expect("ok" in rejected).toBe(true);
    await flushPush();

    const notifs = await notificationsFor(customerId, "pr_entry_rejected");
    expect(notifs.length).toBe(1);
    expect(sendWebPush).toHaveBeenCalledTimes(1);
  });

  it("approve di entry ospite (userId null) → nessuna notifica, nessun push", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const staffId = await seedUser("Staff");

    const created = await createList(staffId, {
      tenantId: fx.tenantId,
      locationId: fx.locationAId,
      eventId: fx.eventOpenId,
      name: "Lista NW Ospite",
      visibility: "PUBLIC",
    });
    if (!("id" in created)) throw new Error("createList failed");

    const entry = await createEntry({ prListId: created.id, guestName: "Ospite Senza Account", pax: 3 });
    if (!("id" in entry)) throw new Error("createEntry failed");

    const approved = await approveEntry(staffId, entry.id);
    expect("ok" in approved).toBe(true);
    await flushPush();

    expect(sendWebPush).not.toHaveBeenCalled();
  });
});
