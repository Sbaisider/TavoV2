import "server-only";
import { randomUUID, randomInt } from "crypto";
import { db } from "@/db";
import { prLists, prListEntries, auditLog, events, users } from "@/db/schema";
import { and, desc, eq, sql } from "drizzle-orm";
import { createNotification } from "@/services/notifications.service";
import { isLocationInScope, type ActorLocationScope } from "@/lib/location-scope";

const ACTIVE_ENTRY_STATUSES = ["REQUESTED", "APPROVED"] as const;

function now(): string {
  return new Date().toISOString();
}

/**
 * Codice ingresso: 8 char Crockford base32 (niente I/L/O/U, leggibile al
 * telefono e digitabile in cassa). ~1.1e12 combinazioni; l'unicità è garantita
 * dall'indice UNIQUE con retry.
 */
const CHECKIN_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

function generateCheckinCode(): string {
  let code = "";
  for (let i = 0; i < 8; i++) {
    code += CHECKIN_ALPHABET[randomInt(CHECKIN_ALPHABET.length)];
  }
  return code;
}

export type CreateEntryInput = {
  prListId: string;
  pax: number;
  userId?: string | null;
  guestName?: string | null;
};

/**
 * Create a PR list entry (customer or guest).
 * Dedup: if userId is provided, block multiple active (REQUESTED/APPROVED) entries for same (eventId, prListId, userId).
 */
export async function createEntry(
  input: CreateEntryInput
): Promise<{ id: string } | { error: string }> {
  const { prListId, pax, userId, guestName } = input;
  if (!prListId || pax == null || pax < 1) {
    return { error: "prListId and pax (>= 1) are required" };
  }
  if (!userId && !guestName?.trim()) {
    return { error: "Either userId or guestName is required" };
  }

  const prList = await db.query.prLists.findFirst({
    where: eq(prLists.id, prListId),
    columns: { id: true, tenantId: true, eventId: true, visibility: true },
  });
  if (!prList) return { error: "PR list not found" };
  if (prList.visibility === "STAFF_ONLY") {
    return { error: "This list does not accept public entries" };
  }

  if (userId) {
    const existing = await db
      .select({ id: prListEntries.id })
      .from(prListEntries)
      .where(
        and(
          eq(prListEntries.eventId, prList.eventId),
          eq(prListEntries.prListId, prListId),
          eq(prListEntries.userId, userId),
          sql`${prListEntries.status} IN ('REQUESTED', 'APPROVED')`
        )
      );
    if (existing.length > 0) {
      return { error: "You already have a pending or approved entry on this list" };
    }
  }

  const id = randomUUID();
  await db.insert(prListEntries).values({
    id,
    tenantId: prList.tenantId,
    eventId: prList.eventId,
    prListId,
    userId: userId ?? null,
    guestName: guestName?.trim() || null,
    pax,
    status: "REQUESTED",
    createdAt: now(),
  });
  return { id };
}

/**
 * NW1 — avvisa il cliente (in-app + push) della decisione staff sulla sua entry
 * in lista. Best-effort: nessun effetto se l'entry è di un ospite (userId null)
 * o se il dispatch fallisce; la decisione sulla lista resta comunque valida.
 */
async function notifyEntryDecision(
  userId: string | null,
  prListId: string,
  approved: boolean
): Promise<void> {
  if (!userId) return; // entry ospite: nessun account da avvisare
  try {
    const [ctx] = await db
      .select({ listName: prLists.name, eventName: events.name })
      .from(prLists)
      .innerJoin(events, eq(prLists.eventId, events.id))
      .where(eq(prLists.id, prListId));
    const listLabel = ctx?.listName ?? "lista";
    const eventLabel = ctx?.eventName ? ` per «${ctx.eventName}»` : "";
    createNotification(
      approved
        ? {
            userId,
            type: "pr_entry_approved",
            title: "Sei in lista!",
            body: `La tua richiesta per «${listLabel}»${eventLabel} è stata approvata. Mostra il QR d'ingresso all'arrivo.`,
            meta: { prListId },
            url: "/app/personal/liste",
          }
        : {
            userId,
            type: "pr_entry_rejected",
            title: "Richiesta lista non accettata",
            body: `La tua richiesta per «${listLabel}»${eventLabel} non è stata accettata.`,
            meta: { prListId },
            url: "/app/personal/liste",
          }
    );
  } catch (err) {
    if (process.env.NODE_ENV !== "production") {
      console.warn("[pr.service] notifyEntryDecision failed:", err);
    }
  }
}

/**
 * Approve a PR list entry. Requires staff with approver role for the entry's tenant.
 */
export async function approveEntry(
  staffUserId: string,
  entryId: string
): Promise<{ ok: true } | { error: string }> {
  const entry = await db.query.prListEntries.findFirst({
    where: eq(prListEntries.id, entryId),
    columns: { id: true, tenantId: true, status: true, userId: true, prListId: true },
  });
  if (!entry) return { error: "Entry not found" };
  if (entry.status !== "REQUESTED") return { error: "Entry is not in REQUESTED status" };

  await db
    .update(prListEntries)
    .set({ status: "APPROVED" })
    .where(eq(prListEntries.id, entryId));
  // Codice ingresso pronto subito: il cliente vede il QR appena approvato.
  await ensureCheckinCode(entryId);

  const ts = now();
  await db.insert(auditLog).values({
    id: randomUUID(),
    tenantId: entry.tenantId,
    actorUserId: staffUserId,
    action: "pr_entry.approved",
    entityType: "pr_list_entry",
    entityId: entryId,
    metaJson: "{}",
    createdAt: ts,
  });
  await notifyEntryDecision(entry.userId, entry.prListId, true);
  return { ok: true };
}

/**
 * Reject a PR list entry.
 */
export async function rejectEntry(
  staffUserId: string,
  entryId: string
): Promise<{ ok: true } | { error: string }> {
  const entry = await db.query.prListEntries.findFirst({
    where: eq(prListEntries.id, entryId),
    columns: { id: true, tenantId: true, status: true, userId: true, prListId: true },
  });
  if (!entry) return { error: "Entry not found" };
  if (entry.status !== "REQUESTED") return { error: "Entry is not in REQUESTED status" };

  await db
    .update(prListEntries)
    .set({ status: "REJECTED" })
    .where(eq(prListEntries.id, entryId));

  const ts = now();
  await db.insert(auditLog).values({
    id: randomUUID(),
    tenantId: entry.tenantId,
    actorUserId: staffUserId,
    action: "pr_entry.rejected",
    entityType: "pr_list_entry",
    entityId: entryId,
    metaJson: "{}",
    createdAt: ts,
  });
  await notifyEntryDecision(entry.userId, entry.prListId, false);
  return { ok: true };
}

/**
 * Check-in a PR list entry (must be APPROVED).
 */
export async function checkinEntry(
  staffUserId: string,
  entryId: string
): Promise<{ ok: true } | { error: string }> {
  const entry = await db.query.prListEntries.findFirst({
    where: eq(prListEntries.id, entryId),
    columns: { id: true, tenantId: true, status: true },
  });
  if (!entry) return { error: "Entry not found" };
  if (entry.status !== "APPROVED") return { error: "Only approved entries can be checked in" };

  await db
    .update(prListEntries)
    .set({ status: "CHECKED_IN" })
    .where(eq(prListEntries.id, entryId));

  const ts = now();
  await db.insert(auditLog).values({
    id: randomUUID(),
    tenantId: entry.tenantId,
    actorUserId: staffUserId,
    action: "pr_entry.checked_in",
    entityType: "pr_list_entry",
    entityId: entryId,
    metaJson: "{}",
    createdAt: ts,
  });
  return { ok: true };
}

export type PrListSignup = {
  id: string;
  prListId: string;
  userId: string;
  status: string;
  createdAt: string;
};

/**
 * Find user's signup for a PR list. Returns null if none.
 */
export async function findMySignup(
  prListId: string,
  userId: string
): Promise<PrListSignup | null> {
  const entry = await db.query.prListEntries.findFirst({
    where: and(
      eq(prListEntries.prListId, prListId),
      eq(prListEntries.userId, userId),
      sql`${prListEntries.status} IN ('REQUESTED', 'APPROVED', 'CHECKED_IN')`
    ),
    columns: { id: true, prListId: true, userId: true, status: true, createdAt: true },
  });
  if (!entry) return null;
  return {
    id: entry.id,
    prListId: entry.prListId,
    userId: entry.userId!,
    status: entry.status,
    createdAt: entry.createdAt,
  };
}

/**
 * Join a PR list (auth required). Idempotent: returns existing signup if already joined.
 */
export async function joinPrList(
  prListId: string,
  userId: string,
  pax: number = 1
): Promise<{ signup: PrListSignup } | { error: string }> {
  const existing = await findMySignup(prListId, userId);
  if (existing) return { signup: existing };

  const result = await createEntry({
    prListId,
    userId,
    pax,
  });
  if ("error" in result) return { error: result.error };

  const signup = await findMySignup(prListId, userId);
  if (!signup) return { error: "Failed to create signup" };
  return { signup };
}

// --- Staff: gestione liste serata + check-in QR (F6, 2026-06-12) ---

export type CreateListInput = {
  tenantId: string;
  locationId: string;
  eventId: string;
  name: string;
  visibility: "PUBLIC" | "LINK_ONLY" | "STAFF_ONLY";
};

/**
 * Crea una lista PR per una serata (staff). Nome univoco per evento
 * (case-insensitive, enforced in codice: la tabella non ha unique).
 */
export async function createList(
  staffUserId: string,
  input: CreateListInput
): Promise<{ id: string } | { error: string }> {
  const name = input.name?.trim() ?? "";
  if (name.length < 1 || name.length > 80) {
    return { error: "Nome lista obbligatorio (max 80 caratteri)" };
  }

  const event = await db.query.events.findFirst({
    where: eq(events.id, input.eventId),
    columns: { id: true, tenantId: true, status: true },
  });
  if (!event || event.tenantId !== input.tenantId) {
    return { error: "Serata non trovata" };
  }
  if (event.status === "closed" || event.status === "cancelled") {
    return { error: "Non puoi creare liste su una serata chiusa o annullata" };
  }

  const dup = await db
    .select({ id: prLists.id })
    .from(prLists)
    .where(
      and(
        eq(prLists.tenantId, input.tenantId),
        eq(prLists.eventId, input.eventId),
        sql`LOWER(${prLists.name}) = LOWER(${name})`
      )
    );
  if (dup.length > 0) {
    return { error: "Esiste già una lista con questo nome per la serata" };
  }

  const id = randomUUID();
  const ts = now();
  await db.insert(prLists).values({
    id,
    tenantId: input.tenantId,
    locationId: input.locationId,
    eventId: input.eventId,
    name,
    visibility: input.visibility,
    createdAt: ts,
  });
  await db.insert(auditLog).values({
    id: randomUUID(),
    tenantId: input.tenantId,
    actorUserId: staffUserId,
    action: "pr_list.created",
    entityType: "pr_list",
    entityId: id,
    metaJson: JSON.stringify({ name, eventId: input.eventId }),
    createdAt: ts,
  });
  return { id };
}

export type PrListWithCounts = {
  id: string;
  name: string;
  visibility: "PUBLIC" | "LINK_ONLY" | "STAFF_ONLY";
  createdAt: string;
  counts: { requested: number; approved: number; checkedIn: number; rejected: number; paxApproved: number };
};

/** Liste di una serata con conteggi entries per stato (vista staff). */
export async function listListsForEvent(
  tenantId: string,
  eventId: string
): Promise<PrListWithCounts[]> {
  const lists = await db
    .select()
    .from(prLists)
    .where(and(eq(prLists.tenantId, tenantId), eq(prLists.eventId, eventId)))
    .orderBy(prLists.createdAt);

  const countRows = await db
    .select({
      prListId: prListEntries.prListId,
      status: prListEntries.status,
      cnt: sql<number>`COUNT(*)`,
      pax: sql<number>`SUM(${prListEntries.pax})`,
    })
    .from(prListEntries)
    .where(and(eq(prListEntries.tenantId, tenantId), eq(prListEntries.eventId, eventId)))
    .groupBy(prListEntries.prListId, prListEntries.status);

  const byList = new Map<string, PrListWithCounts["counts"]>();
  for (const r of countRows) {
    const c =
      byList.get(r.prListId) ??
      { requested: 0, approved: 0, checkedIn: 0, rejected: 0, paxApproved: 0 };
    const n = Number(r.cnt) || 0;
    if (r.status === "REQUESTED") c.requested += n;
    else if (r.status === "APPROVED") {
      c.approved += n;
      c.paxApproved += Number(r.pax) || 0;
    } else if (r.status === "CHECKED_IN") {
      c.checkedIn += n;
      c.paxApproved += Number(r.pax) || 0;
    } else if (r.status === "REJECTED") c.rejected += n;
    byList.set(r.prListId, c);
  }

  return lists.map((l) => ({
    id: l.id,
    name: l.name,
    visibility: l.visibility,
    createdAt: l.createdAt,
    counts:
      byList.get(l.id) ??
      { requested: 0, approved: 0, checkedIn: 0, rejected: 0, paxApproved: 0 },
  }));
}

export type PrEntryStaffRow = {
  id: string;
  status: string;
  pax: number;
  guestLabel: string;
  isGuest: boolean;
  checkinCode: string | null;
  createdAt: string;
};

/** Entries di una lista (vista staff), nome = displayName utente o guestName. */
export async function listEntriesForList(
  tenantId: string,
  prListId: string
): Promise<PrEntryStaffRow[] | { error: string }> {
  const list = await db.query.prLists.findFirst({
    where: eq(prLists.id, prListId),
    columns: { id: true, tenantId: true },
  });
  if (!list || list.tenantId !== tenantId) return { error: "Lista non trovata" };

  const rows = await db
    .select({
      id: prListEntries.id,
      status: prListEntries.status,
      pax: prListEntries.pax,
      guestName: prListEntries.guestName,
      userDisplayName: users.displayName,
      checkinCode: prListEntries.checkinCode,
      createdAt: prListEntries.createdAt,
    })
    .from(prListEntries)
    .leftJoin(users, eq(prListEntries.userId, users.id))
    .where(eq(prListEntries.prListId, prListId))
    .orderBy(desc(prListEntries.createdAt));

  return rows.map((r) => ({
    id: r.id,
    status: r.status,
    pax: r.pax,
    guestLabel: r.userDisplayName ?? r.guestName ?? "—",
    isGuest: !r.userDisplayName,
    checkinCode: r.checkinCode,
    createdAt: r.createdAt,
  }));
}

/**
 * Entry ospite aggiunta dallo staff: nasce già APPROVED (lo staff la sta
 * inserendo di persona) con codice ingresso pronto.
 */
export async function addGuestEntryAsStaff(
  staffUserId: string,
  input: { tenantId: string; prListId: string; guestName: string; pax: number }
): Promise<{ id: string; checkinCode: string } | { error: string }> {
  const guestName = input.guestName?.trim() ?? "";
  if (guestName.length < 1 || guestName.length > 120) {
    return { error: "Nome ospite obbligatorio (max 120 caratteri)" };
  }
  if (!Number.isInteger(input.pax) || input.pax < 1 || input.pax > 50) {
    return { error: "Pax deve essere un intero tra 1 e 50" };
  }

  const list = await db.query.prLists.findFirst({
    where: eq(prLists.id, input.prListId),
    columns: { id: true, tenantId: true, eventId: true },
  });
  if (!list || list.tenantId !== input.tenantId) return { error: "Lista non trovata" };

  const id = randomUUID();
  const ts = now();
  await db.insert(prListEntries).values({
    id,
    tenantId: list.tenantId,
    eventId: list.eventId,
    prListId: list.id,
    userId: null,
    guestName,
    pax: input.pax,
    status: "APPROVED",
    createdAt: ts,
  });
  const code = await ensureCheckinCode(id);
  await db.insert(auditLog).values({
    id: randomUUID(),
    tenantId: list.tenantId,
    actorUserId: staffUserId,
    action: "pr_entry.staff_added",
    entityType: "pr_list_entry",
    entityId: id,
    metaJson: JSON.stringify({ guestName, pax: input.pax }),
    createdAt: ts,
  });
  return { id, checkinCode: code ?? "" };
}

/**
 * Garantisce che l'entry abbia un codice ingresso; lo genera se mancante.
 * Retry su collisione (indice UNIQUE). Ritorna il codice o null se entry
 * inesistente.
 */
export async function ensureCheckinCode(entryId: string): Promise<string | null> {
  const entry = await db.query.prListEntries.findFirst({
    where: eq(prListEntries.id, entryId),
    columns: { id: true, checkinCode: true },
  });
  if (!entry) return null;
  if (entry.checkinCode) return entry.checkinCode;

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateCheckinCode();
    try {
      await db
        .update(prListEntries)
        .set({ checkinCode: code })
        .where(and(eq(prListEntries.id, entryId), sql`${prListEntries.checkinCode} IS NULL`));
    } catch (e) {
      // UNIQUE violation su collisione codice: rigenera e riprova.
      const msg = e instanceof Error ? e.message : "";
      if (!msg.includes("UNIQUE")) throw e;
      continue;
    }
    // Rileggo invece di fidarmi del valore locale: se una chiamata concorrente
    // ha già scritto un codice (WHERE checkin_code IS NULL → 0 righe), torno quello.
    const saved = await db.query.prListEntries.findFirst({
      where: eq(prListEntries.id, entryId),
      columns: { checkinCode: true },
    });
    if (saved?.checkinCode) return saved.checkinCode;
  }
  return null;
}

export type CheckinByCodeResult =
  | {
      ok: true;
      entry: { id: string; guestLabel: string; pax: number; listName: string };
    }
  | {
      ok: false;
      code:
        | "NOT_FOUND"
        | "ALREADY_CHECKED_IN"
        | "NOT_APPROVED"
        | "EVENT_NOT_OPEN"
        | "LOCATION_SCOPE_FORBIDDEN";
      message: string;
    };

/**
 * Check-in in cassa tramite codice ingresso. Valida:
 *   - codice esistente per il tenant
 *   - serata dell'entry aperta (status 'open')
 *   - entry APPROVED (CHECKED_IN → errore dedicato "già entrato")
 */
export async function checkinByCode(
  staffUserId: string,
  tenantId: string,
  rawCode: string,
  scope: ActorLocationScope = { type: "ALL" }
): Promise<CheckinByCodeResult> {
  const code = rawCode?.trim().toUpperCase() ?? "";
  if (code.length === 0) {
    return { ok: false, code: "NOT_FOUND", message: "Codice vuoto" };
  }

  const rows = await db
    .select({
      id: prListEntries.id,
      status: prListEntries.status,
      pax: prListEntries.pax,
      guestName: prListEntries.guestName,
      userDisplayName: users.displayName,
      listName: prLists.name,
      eventStatus: events.status,
      eventLocationId: events.locationId,
    })
    .from(prListEntries)
    .innerJoin(prLists, eq(prListEntries.prListId, prLists.id))
    .innerJoin(events, eq(prListEntries.eventId, events.id))
    .leftJoin(users, eq(prListEntries.userId, users.id))
    .where(and(eq(prListEntries.tenantId, tenantId), eq(prListEntries.checkinCode, code)));

  const row = rows[0];
  if (!row) {
    return { ok: false, code: "NOT_FOUND", message: "Codice non valido per questo locale" };
  }
  // Scope LIMITED: il check-in muta stato (registra ingresso) — la serata del
  // codice deve essere in una sede assegnata al membro, altrimenti 403.
  if (!isLocationInScope(scope, row.eventLocationId)) {
    return {
      ok: false,
      code: "LOCATION_SCOPE_FORBIDDEN",
      message: "Serata fuori dalla sede assegnata al tuo accesso",
    };
  }
  if (row.eventStatus !== "open") {
    return { ok: false, code: "EVENT_NOT_OPEN", message: "La serata di questo codice non è aperta" };
  }
  if (row.status === "CHECKED_IN") {
    return { ok: false, code: "ALREADY_CHECKED_IN", message: "Ingresso già registrato per questo codice" };
  }
  if (row.status !== "APPROVED") {
    return { ok: false, code: "NOT_APPROVED", message: `Entry in stato ${row.status}, non approvata` };
  }

  const res = await checkinEntry(staffUserId, row.id);
  if ("error" in res) {
    return { ok: false, code: "NOT_APPROVED", message: res.error };
  }
  return {
    ok: true,
    entry: {
      id: row.id,
      guestLabel: row.userDisplayName ?? row.guestName ?? "—",
      pax: row.pax,
      listName: row.listName,
    },
  };
}
