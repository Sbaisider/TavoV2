import "server-only";
/**
 * INTERNAL — sole mutazioni su `event_table_live` (Drizzle).
 *
 * Boundary: importare SOLO da `src/services/live-table.service.ts`.
 * ESLint: `no-restricted-imports` blocca altri import (vedi `eslint.config.mjs`).
 * Letture: `event-table-live.repo.ts`.
 */

import { db } from "@/db";
import { eventTableLive } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import type { EventTableLive } from "@/db/schema";
import { getByEventAndVenueTable, getById } from "./event-table-live.repo";

const NO_OP_DEBUG_MSG = "event_table_live no-op write skipped" as const;
const RECONCILE_DEBUG = "[tavo:reconcile-live]" as const;

/** Task 5.8 — causa interna per log (reconcile vs upsert); non esposta in API. */
export type InternalLiveRowWriteMeta = {
  reconcileCause?: string;
};

function normMapRotation(v: number | null | undefined): number {
  if (v == null || !Number.isFinite(Number(v))) return 0;
  return Math.round(Number(v));
}

function normNullableText(a: string | null | undefined): string | null {
  if (a == null) return null;
  const t = String(a).trim();
  return t === "" ? null : t;
}

function normNullableMapInt(v: number | null | undefined): number | null {
  if (v === undefined) return null;
  if (v === null) return null;
  return Math.round(Number(v));
}

/**
 * True se ogni chiave presente in `patch` (eccetto `updatedAt`) è già uguale alla riga DB
 * (confronto null-safe coerente con i tipi SQLite / Drizzle).
 */
function isLiveMutablePatchNoOp(row: EventTableLive, patch: UpdateEventTableLive): boolean {
  for (const key of Object.keys(patch) as (keyof UpdateEventTableLive)[]) {
    if (key === "updatedAt") continue;
    const next = patch[key];
    if (next === undefined) continue;

    switch (key) {
      case "liveStatus":
        if (row.liveStatus !== next) return false;
        break;
      case "peopleCount":
        if (Math.round(Number(row.peopleCount)) !== Math.round(Number(next))) return false;
        break;
      case "payersCount":
        if (Math.round(Number(row.payersCount)) !== Math.round(Number(next))) return false;
        break;
      case "paymentSummary":
        if (normNullableText(row.paymentSummary) !== normNullableText(next as string | null)) return false;
        break;
      case "prName":
        if (normNullableText(row.prName) !== normNullableText(next as string | null)) return false;
        break;
      case "notes":
        if (normNullableText(row.notes) !== normNullableText(next as string | null)) return false;
        break;
      case "guestName":
        if (normNullableText(row.guestName) !== normNullableText(next as string | null)) return false;
        break;
      case "mapCanvasX":
        if (normNullableMapInt(row.mapCanvasX) !== normNullableMapInt(next as number | null)) return false;
        break;
      case "mapCanvasY":
        if (normNullableMapInt(row.mapCanvasY) !== normNullableMapInt(next as number | null)) return false;
        break;
      case "mapCanvasW":
        if (normNullableMapInt(row.mapCanvasW) !== normNullableMapInt(next as number | null)) return false;
        break;
      case "mapCanvasH":
        if (normNullableMapInt(row.mapCanvasH) !== normNullableMapInt(next as number | null)) return false;
        break;
      case "mapCanvasRotation":
        if (normMapRotation(row.mapCanvasRotation) !== normMapRotation(next as number | null)) return false;
        break;
      default:
        break;
    }
  }
  return true;
}

export type InsertEventTableLiveVenue = {
  id: string;
  tenantId: string;
  eventId: string;
  venueTableId: string;
  liveStatus: "FREE" | "RESERVED" | "ACTIVE";
  peopleCount: number;
  payersCount: number;
  paymentSummary: string | null;
  prName: string | null;
  notes: string | null;
  guestName: string | null;
  mapCanvasX?: number | null;
  mapCanvasY?: number | null;
  mapCanvasW?: number | null;
  mapCanvasH?: number | null;
  mapCanvasRotation?: number | null;
  createdAt: string;
  updatedAt: string;
};

export type UpdateEventTableLive = Partial<
  Pick<
    EventTableLive,
    | "liveStatus"
    | "peopleCount"
    | "payersCount"
    | "paymentSummary"
    | "prName"
    | "notes"
    | "guestName"
    | "mapCanvasX"
    | "mapCanvasY"
    | "mapCanvasW"
    | "mapCanvasH"
    | "mapCanvasRotation"
    | "updatedAt"
  >
>;

export async function createVenueRow(data: InsertEventTableLiveVenue): Promise<void> {
  await db.insert(eventTableLive).values({
    id: data.id,
    tenantId: data.tenantId,
    eventId: data.eventId,
    venueTableId: data.venueTableId,
    liveStatus: data.liveStatus,
    peopleCount: data.peopleCount,
    payersCount: data.payersCount,
    paymentSummary: data.paymentSummary,
    prName: data.prName,
    notes: data.notes,
    guestName: data.guestName,
    mapCanvasX: data.mapCanvasX ?? null,
    mapCanvasY: data.mapCanvasY ?? null,
    mapCanvasW: data.mapCanvasW ?? null,
    mapCanvasH: data.mapCanvasH ?? null,
    mapCanvasRotation: data.mapCanvasRotation ?? 0,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  });
}

export async function update(
  id: string,
  data: UpdateEventTableLive,
  meta?: InternalLiveRowWriteMeta
): Promise<void> {
  const row = await getById(id);
  if (!row) return;

  const patchKeys = Object.keys(data).filter((k) => k !== "updatedAt");
  if (patchKeys.length === 0) {
    console.debug(NO_OP_DEBUG_MSG, { id, reason: "empty_patch", reconcileCause: meta?.reconcileCause });
    return;
  }

  if (isLiveMutablePatchNoOp(row, data)) {
    console.debug(NO_OP_DEBUG_MSG, {
      id,
      reason: "mutable_fields_unchanged",
      reconcileCause: meta?.reconcileCause,
    });
    return;
  }

  console.debug(RECONCILE_DEBUG, {
    id,
    reconcileCause: meta?.reconcileCause ?? "unspecified",
    action: "apply_update",
  });
  await db.update(eventTableLive).set(data).where(eq(eventTableLive.id, id));
}

/** Risultato `updateIfExpectedUpdatedAt`: distingue stale lock vs no-op vs write applicata (Task 5.5). */
export type UpdateEventTableLiveIfExpectedResult =
  | { outcome: "applied" }
  | { outcome: "no_op"; currentUpdatedAt: string }
  | { outcome: "stale" };

/** Optimistic guard (Task 5.4) + skip UPDATE se nessun campo mutabile cambia (Task 5.5). */
export async function updateIfExpectedUpdatedAt(
  id: string,
  expectedUpdatedAt: string,
  data: UpdateEventTableLive
): Promise<UpdateEventTableLiveIfExpectedResult> {
  const row = await getById(id);
  if (!row) {
    return { outcome: "stale" };
  }
  if (row.updatedAt !== expectedUpdatedAt) {
    return { outcome: "stale" };
  }

  const patchKeys = Object.keys(data).filter((k) => k !== "updatedAt");
  if (patchKeys.length === 0 || isLiveMutablePatchNoOp(row, data)) {
    const [still] = await db
      .select({ updatedAt: eventTableLive.updatedAt })
      .from(eventTableLive)
      .where(and(eq(eventTableLive.id, id), eq(eventTableLive.updatedAt, expectedUpdatedAt)))
      .limit(1);
    if (!still) {
      return { outcome: "stale" };
    }
    console.debug(NO_OP_DEBUG_MSG, {
      id,
      reason: patchKeys.length === 0 ? "empty_patch" : "mutable_fields_unchanged",
    });
    return { outcome: "no_op", currentUpdatedAt: still.updatedAt };
  }

  const updated = await db
    .update(eventTableLive)
    .set(data)
    .where(and(eq(eventTableLive.id, id), eq(eventTableLive.updatedAt, expectedUpdatedAt)))
    .returning({ id: eventTableLive.id });

  if (updated.length === 0) {
    return { outcome: "stale" };
  }
  return { outcome: "applied" };
}

/** Uso riservato a estensioni future nel service canonico; nessun caller attuale. */
export async function removeById(id: string): Promise<void> {
  await db.delete(eventTableLive).where(eq(eventTableLive.id, id));
}

export async function deleteAllByVenueTableForTenant(tenantId: string, venueTableId: string): Promise<void> {
  await db
    .delete(eventTableLive)
    .where(and(eq(eventTableLive.tenantId, tenantId), eq(eventTableLive.venueTableId, venueTableId)));
}

export async function upsertVenueLive(
  data: InsertEventTableLiveVenue,
  meta?: InternalLiveRowWriteMeta
): Promise<void> {
  const existing = await getByEventAndVenueTable(data.eventId, data.venueTableId);
  if (existing) {
    await update(
      existing.id,
      {
        liveStatus: data.liveStatus,
        peopleCount: data.peopleCount,
        payersCount: data.payersCount,
        paymentSummary: data.paymentSummary,
        prName: data.prName,
        notes: data.notes,
        guestName: data.guestName,
        ...(data.mapCanvasX !== undefined ? { mapCanvasX: data.mapCanvasX } : {}),
        ...(data.mapCanvasY !== undefined ? { mapCanvasY: data.mapCanvasY } : {}),
        ...(data.mapCanvasW !== undefined ? { mapCanvasW: data.mapCanvasW } : {}),
        ...(data.mapCanvasH !== undefined ? { mapCanvasH: data.mapCanvasH } : {}),
        ...(data.mapCanvasRotation !== undefined ? { mapCanvasRotation: data.mapCanvasRotation } : {}),
        updatedAt: data.updatedAt,
      },
      meta
    );
    return;
  }
  await createVenueRow(data);
}
