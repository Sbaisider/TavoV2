import { randomUUID } from "crypto";
import { db } from "@/db";
import { prLists, prListEntries, auditLog } from "@/db/schema";
import { and, eq, sql } from "drizzle-orm";

const ACTIVE_ENTRY_STATUSES = ["REQUESTED", "APPROVED"] as const;

function now(): string {
  return new Date().toISOString();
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
 * Approve a PR list entry. Requires staff with approver role for the entry's tenant.
 */
export async function approveEntry(
  staffUserId: string,
  entryId: string
): Promise<{ ok: true } | { error: string }> {
  const entry = await db.query.prListEntries.findFirst({
    where: eq(prListEntries.id, entryId),
    columns: { id: true, tenantId: true, status: true },
  });
  if (!entry) return { error: "Entry not found" };
  if (entry.status !== "REQUESTED") return { error: "Entry is not in REQUESTED status" };

  await db
    .update(prListEntries)
    .set({ status: "APPROVED" })
    .where(eq(prListEntries.id, entryId));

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
    columns: { id: true, tenantId: true, status: true },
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
