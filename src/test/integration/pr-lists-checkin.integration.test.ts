/**
 * Liste PR (F6): creazione lista, approvazione con generazione codice,
 * check-in da codice (cassa), ospite staff, errori (doppio check-in, serata
 * non aperta, nome lista duplicato).
 */
import { describe, it, expect, beforeAll } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import {
  addGuestEntryAsStaff,
  approveEntry,
  checkinByCode,
  createEntry,
  createList,
  ensureCheckinCode,
  listEntriesForList,
  listListsForEvent,
} from "@/services/pr.service";
import { seedTenantLocationsOpenEventAndVenueTables } from "./reservations-domain.fixtures";

const now = () => new Date().toISOString();

async function seedUser(displayName = "PR Integration"): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(schema.users).values({
    id,
    email: `int-${id.slice(0, 8)}@test.local`,
    passwordHash: "x",
    displayName,
    createdAt: now(),
  });
  return id;
}

describe("liste PR — creazione, approvazione, check-in QR", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  it("flusso completo: lista → iscrizione → approve genera codice → checkin in cassa", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const staffId = await seedUser("Staff");
    const customerId = await seedUser("Cliente Mario");

    // Crea lista.
    const created = await createList(staffId, {
      tenantId: fx.tenantId,
      locationId: fx.locationAId,
      eventId: fx.eventOpenId,
      name: "Lista Integration",
      visibility: "PUBLIC",
    });
    expect("id" in created).toBe(true);
    if (!("id" in created)) return;

    // Nome duplicato (case-insensitive) rifiutato.
    const dup = await createList(staffId, {
      tenantId: fx.tenantId,
      locationId: fx.locationAId,
      eventId: fx.eventOpenId,
      name: "lista integration",
      visibility: "PUBLIC",
    });
    expect("error" in dup).toBe(true);

    // Iscrizione cliente → REQUESTED, nessun codice.
    const entry = await createEntry({ prListId: created.id, userId: customerId, pax: 2 });
    expect("id" in entry).toBe(true);
    if (!("id" in entry)) return;

    // Approve → codice generato.
    const approved = await approveEntry(staffId, entry.id);
    expect("ok" in approved).toBe(true);
    const [row] = await db
      .select()
      .from(schema.prListEntries)
      .where(eq(schema.prListEntries.id, entry.id));
    expect(row?.status).toBe("APPROVED");
    expect(row?.checkinCode).toMatch(/^[0-9A-HJKMNP-TV-Z]{8}$/);
    const code = row!.checkinCode!;

    // ensureCheckinCode idempotente: stesso codice.
    expect(await ensureCheckinCode(entry.id)).toBe(code);

    // Conteggi lista.
    const lists = await listListsForEvent(fx.tenantId, fx.eventOpenId);
    const mine = lists.find((l) => l.id === created.id);
    expect(mine?.counts.approved).toBe(1);
    expect(mine?.counts.paxApproved).toBe(2);

    // Check-in in cassa (codice lowercase accettato).
    const checkin = await checkinByCode(staffId, fx.tenantId, code.toLowerCase());
    expect(checkin.ok).toBe(true);
    if (checkin.ok) {
      expect(checkin.entry.guestLabel).toBe("Cliente Mario");
      expect(checkin.entry.pax).toBe(2);
      expect(checkin.entry.listName).toBe("Lista Integration");
    }

    // Doppio check-in rifiutato con codice dedicato.
    const again = await checkinByCode(staffId, fx.tenantId, code);
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.code).toBe("ALREADY_CHECKED_IN");

    // Codice inventato → NOT_FOUND.
    const ghost = await checkinByCode(staffId, fx.tenantId, "ZZZZZZZZ");
    expect(ghost.ok).toBe(false);
    if (!ghost.ok) expect(ghost.code).toBe("NOT_FOUND");

    // Entries staff view: cliente con label utente.
    const entries = await listEntriesForList(fx.tenantId, created.id);
    expect(Array.isArray(entries)).toBe(true);
    if (Array.isArray(entries)) {
      expect(entries.length).toBe(1);
      expect(entries[0]?.guestLabel).toBe("Cliente Mario");
      expect(entries[0]?.isGuest).toBe(false);
      expect(entries[0]?.status).toBe("CHECKED_IN");
    }
  });

  it("ospite staff nasce APPROVED con codice; checkin su serata non aperta rifiutato", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const staffId = await seedUser("Staff B");

    const created = await createList(staffId, {
      tenantId: fx.tenantId,
      locationId: fx.locationAId,
      eventId: fx.eventOpenId,
      name: "Lista Ospiti",
      visibility: "STAFF_ONLY",
    });
    expect("id" in created).toBe(true);
    if (!("id" in created)) return;

    const guest = await addGuestEntryAsStaff(staffId, {
      tenantId: fx.tenantId,
      prListId: created.id,
      guestName: "Ospite VIP",
      pax: 4,
    });
    expect("id" in guest).toBe(true);
    if (!("id" in guest)) return;
    expect(guest.checkinCode).toMatch(/^[0-9A-HJKMNP-TV-Z]{8}$/);

    // Chiudo la serata: il check-in del codice deve essere rifiutato.
    await db
      .update(schema.events)
      .set({ status: "closed" })
      .where(eq(schema.events.id, fx.eventOpenId));

    const blocked = await checkinByCode(staffId, fx.tenantId, guest.checkinCode);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.code).toBe("EVENT_NOT_OPEN");

    // Cross-tenant: lo stesso codice non vale per un altro tenant.
    const otherFx = await seedTenantLocationsOpenEventAndVenueTables();
    const cross = await checkinByCode(staffId, otherFx.tenantId, guest.checkinCode);
    expect(cross.ok).toBe(false);
    if (!cross.ok) expect(cross.code).toBe("NOT_FOUND");
  });

  it("createList rifiuta serata chiusa", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const staffId = await seedUser("Staff C");
    await db
      .update(schema.events)
      .set({ status: "closed" })
      .where(eq(schema.events.id, fx.eventOpenId));

    const res = await createList(staffId, {
      tenantId: fx.tenantId,
      locationId: fx.locationAId,
      eventId: fx.eventOpenId,
      name: "Troppo tardi",
      visibility: "PUBLIC",
    });
    expect("error" in res).toBe(true);
  });
});
