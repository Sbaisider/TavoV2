import "server-only";
import { sqliteDb } from "@/db";
import * as liveTableService from "@/services/live-table.service";

type FloorplanTableObjectRow = {
  id: string;
  label: string | null;
  meta_json: string | null;
};

type ExistingVenueTableRow = {
  id: string;
  code: string;
  floorplan_object_id: string | null;
};

type ManualVenueRow = {
  id: string;
  code: string;
};

type SyncStats = {
  syncedCount: number;
  matchedExistingCount: number;
  matchedManualByCodeCount: number;
  insertedCount: number;
  detachedCount: number;
  deletedCount: number;
  blockedDeleteCount: number;
  ambiguousManualCodeCount: number;
  ambiguousManualCodes: string[];
};

function normalizeCode(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, " ").replace(/[^A-Za-z0-9 _-]/g, "");
  return cleaned || "T";
}

function parseMeta(metaJson: string | null): Record<string, unknown> {
  if (!metaJson) return {};
  try {
    const parsed = JSON.parse(metaJson) as unknown;
    if (parsed && typeof parsed === "object") return parsed as Record<string, unknown>;
  } catch {
    return {};
  }
  return {};
}

function buildUniqueCode(base: string, used: Set<string>): string {
  const normalizedBase = normalizeCode(base);
  if (!used.has(normalizedBase)) {
    used.add(normalizedBase);
    return normalizedBase;
  }
  let i = 2;
  while (true) {
    const candidate = `${normalizedBase}-${i}`;
    if (!used.has(candidate)) {
      used.add(candidate);
      return candidate;
    }
    i += 1;
  }
}

function toNullableString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function toNullableInt(value: unknown): number | null {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  const rounded = Math.round(n);
  return rounded >= 0 ? rounded : null;
}

/**
 * Source editorial -> operational sync.
 * Source: floorplan_objects(type=TABLE) for assigned floorplan.
 * Target: venue_tables scoped by tenant+location.
 *
 * Idempotency key: floorplan_object_id.
 *
 * Manual tavoli (floorplan_object_id IS NULL) con codice univoco normalizzato
 * vengono riallineati allo stesso id venue_table per preservare prenotazioni e event_table_live.
 * Se più tavoli manuali condividono lo stesso codice normalizzato, non si effettua match automatico.
 */
export function syncOperationalTablesFromAssignedLayout(input: {
  tenantId: string;
  locationId: string;
  layoutId: string;
  now?: string;
}): SyncStats {
  const now = input.now ?? new Date().toISOString();

  const sourceObjects = sqliteDb
    .prepare(
      `SELECT id, label, meta_json
       FROM floorplan_objects
       WHERE tenant_id = ? AND floorplan_id = ? AND type = 'TABLE'`
    )
    .all(input.tenantId, input.layoutId) as FloorplanTableObjectRow[];

  const existingByObject = sqliteDb
    .prepare(
      `SELECT id, code, floorplan_object_id
       FROM venue_tables
       WHERE tenant_id = ? AND location_id = ? AND floorplan_object_id IS NOT NULL`
    )
    .all(input.tenantId, input.locationId) as ExistingVenueTableRow[];

  const manualRows = sqliteDb
    .prepare(
      `SELECT id, code
       FROM venue_tables
       WHERE tenant_id = ? AND location_id = ? AND floorplan_object_id IS NULL`
    )
    .all(input.tenantId, input.locationId) as ManualVenueRow[];

  const byNormExclusiveManual = new Map<string, ManualVenueRow>();
  const normGroups = new Map<string, ManualVenueRow[]>();
  for (const m of manualRows) {
    const n = normalizeCode(m.code);
    const arr = normGroups.get(n) ?? [];
    arr.push(m);
    normGroups.set(n, arr);
  }
  for (const [n, arr] of normGroups) {
    if (arr.length === 1) {
      byNormExclusiveManual.set(n, arr[0]!);
    }
  }
  const ambiguousManualCodes = [...normGroups.entries()]
    .filter(([, arr]) => arr.length > 1)
    .map(([code]) => code);

  const existingAllCodes = sqliteDb
    .prepare(
      `SELECT code
       FROM venue_tables
       WHERE tenant_id = ? AND location_id = ?`
    )
    .all(input.tenantId, input.locationId) as Array<{ code: string }>;
  const usedCodes = new Set(existingAllCodes.map((r) => r.code));

  const byObjectId = new Map<string, ExistingVenueTableRow>();
  for (const row of existingByObject) {
    if (row.floorplan_object_id) byObjectId.set(row.floorplan_object_id, row);
  }

  const desiredObjectIds = new Set<string>(sourceObjects.map((o) => o.id));

  const updateStmt = sqliteDb.prepare(
    `UPDATE venue_tables
     SET floorplan_id = ?, floorplan_object_id = ?, code = ?, name = ?, capacity = ?, zone = ?, sort_order = ?, is_active = 1, updated_at = ?
     WHERE id = ?`
  );
  const insertStmt = sqliteDb.prepare(
    `INSERT INTO venue_tables (
       id, tenant_id, location_id, floorplan_id, floorplan_object_id, code, name, capacity, zone, sort_order, is_active, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  );
  const deleteStmt = sqliteDb.prepare(
    `DELETE FROM venue_tables WHERE id = ?`
  );
  const detachStmt = sqliteDb.prepare(
    `UPDATE venue_tables
     SET floorplan_id = NULL, floorplan_object_id = NULL, updated_at = ?
     WHERE id = ?`
  );
  const reservationRefsStmt = sqliteDb.prepare(
    `SELECT COUNT(1) as c FROM table_reservations WHERE tenant_id = ? AND venue_table_id = ?`
  );
  const liveRefsStmt = sqliteDb.prepare(
    `SELECT COUNT(1) as c FROM event_table_live WHERE tenant_id = ? AND venue_table_id = ?`
  );

  let sortOrder = 0;
  let matchedExistingCount = 0;
  let matchedManualByCodeCount = 0;
  let insertedCount = 0;
  for (const obj of sourceObjects) {
    const meta = parseMeta(obj.meta_json);
    const preferredCode = toNullableString(meta.code) ?? obj.label ?? `T${sortOrder + 1}`;
    const rowName = toNullableString(meta.name) ?? obj.label ?? null;
    const rowCapacity = toNullableInt(meta.capacity);
    const rowZone = toNullableString(meta.zone);

    const existing = byObjectId.get(obj.id);
    if (existing) {
      matchedExistingCount += 1;
      usedCodes.delete(existing.code);
      const nextCode = buildUniqueCode(preferredCode, usedCodes);
      updateStmt.run(
        input.layoutId,
        obj.id,
        nextCode,
        rowName,
        rowCapacity,
        rowZone,
        sortOrder,
        now,
        existing.id
      );
    } else {
      const norm = normalizeCode(preferredCode);
      const manualOnly = byNormExclusiveManual.get(norm);
      if (manualOnly) {
        matchedManualByCodeCount += 1;
        byNormExclusiveManual.delete(norm);
        usedCodes.delete(manualOnly.code);
        const nextCode = buildUniqueCode(preferredCode, usedCodes);
        updateStmt.run(
          input.layoutId,
          obj.id,
          nextCode,
          rowName,
          rowCapacity,
          rowZone,
          sortOrder,
          now,
          manualOnly.id
        );
      } else {
        insertedCount += 1;
        const id = crypto.randomUUID();
        const nextCode = buildUniqueCode(preferredCode, usedCodes);
        insertStmt.run(
          id,
          input.tenantId,
          input.locationId,
          input.layoutId,
          obj.id,
          nextCode,
          rowName,
          rowCapacity,
          rowZone,
          sortOrder,
          now,
          now
        );
      }
    }
    sortOrder += 1;
  }

  let detachedCount = 0;
  let deletedCount = 0;
  let blockedDeleteCount = 0;
  for (const row of existingByObject) {
    if (!row.floorplan_object_id) continue;
    if (!desiredObjectIds.has(row.floorplan_object_id)) {
      const reservationRefs = reservationRefsStmt.get(input.tenantId, row.id) as { c: number } | undefined;
      const liveRefs = liveRefsStmt.get(input.tenantId, row.id) as { c: number } | undefined;
      const hasRefs = (reservationRefs?.c ?? 0) > 0 || (liveRefs?.c ?? 0) > 0;
      if (hasRefs) {
        blockedDeleteCount += 1;
        detachedCount += 1;
        detachStmt.run(now, row.id);
      } else {
        deletedCount += 1;
        deleteStmt.run(row.id);
      }
    }
  }

  return {
    syncedCount: sourceObjects.length,
    matchedExistingCount,
    matchedManualByCodeCount,
    insertedCount,
    detachedCount,
    deletedCount,
    blockedDeleteCount,
    ambiguousManualCodeCount: ambiguousManualCodes.length,
    ambiguousManualCodes,
  };
}

/**
 * Step 3 — unassign sede: pulizia IBRIDA dei tavoli materializzati (floorplan_id NOT NULL)
 * per location. Cablato in `unassignLayoutFromLocation` (2026-07-05).
 *
 * IBRIDO (decisione Omar 2026-07-05): i tavoli materializzati SENZA prenotazioni si
 * CANCELLANO (nessuno storico da preservare) insieme alle loro righe live; quelli CON
 * prenotazioni si DETACH-ano (floorplan_id/floorplan_object_id = NULL → restano come
 * tavoli manuali), così non si perde storico e non si viola la FK NOT NULL
 * `table_reservations.venue_table_id`.
 * Policy: `docs/event-table-live-exceptions-policy.md` (bulk delete pre venue_tables).
 */
export async function clearMaterializedOperationalTablesForLocation(input: {
  tenantId: string;
  locationId: string;
  /** Multi-piantina: se presente, limita la pulizia ai tavoli di QUELLA stanza (floorplan). */
  floorplanId?: string;
}): Promise<{ removedCount: number; detachedCount: number }> {
  const rows = (
    input.floorplanId
      ? sqliteDb
          .prepare(
            `SELECT id FROM venue_tables
             WHERE tenant_id = ? AND location_id = ? AND floorplan_id = ?`
          )
          .all(input.tenantId, input.locationId, input.floorplanId)
      : sqliteDb
          .prepare(
            `SELECT id FROM venue_tables
             WHERE tenant_id = ? AND location_id = ? AND floorplan_id IS NOT NULL`
          )
          .all(input.tenantId, input.locationId)
  ) as Array<{ id: string }>;

  // Partiziona: con prenotazioni → detach (preserva storico + FK); senza → delete.
  const hasReservation = sqliteDb.prepare(
    `SELECT 1 FROM table_reservations WHERE venue_table_id = ? LIMIT 1`
  );
  const toDelete: string[] = [];
  const toDetach: string[] = [];
  for (const row of rows) {
    if (hasReservation.get(row.id)) toDetach.push(row.id);
    else toDelete.push(row.id);
  }

  // Righe live SOLO dei tavoli da cancellare (orchestrazione consentita: il service live).
  if (toDelete.length > 0) {
    await liveTableService.deleteLiveRowsForTenantAndVenueTableIds(input.tenantId, toDelete);
  }

  const now = new Date().toISOString();
  const tx = sqliteDb.transaction(() => {
    const del = sqliteDb.prepare(`DELETE FROM venue_tables WHERE id = ?`);
    for (const id of toDelete) del.run(id);
    const detach = sqliteDb.prepare(
      `UPDATE venue_tables
       SET floorplan_id = NULL, floorplan_object_id = NULL, updated_at = ?
       WHERE id = ?`
    );
    for (const id of toDetach) detach.run(now, id);
  });
  tx();

  return { removedCount: toDelete.length, detachedCount: toDetach.length };
}
