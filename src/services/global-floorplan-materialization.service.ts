import "server-only";
import { randomUUID } from "crypto";
import { sqliteDb } from "@/db";
import { parseDocumentJson } from "@/lib/floorPlanDocument";
import { documentToFloorplanObjects } from "@/services/floorplan-assignment.service";
import { syncOperationalTablesFromAssignedLayout } from "@/services/floorplan-materialization.service";

let assignmentSnapshotColumnsValidated = false;
function ensureAssignmentSnapshotColumns(): void {
  if (assignmentSnapshotColumnsValidated) return;
  const cols = sqliteDb
    .prepare("PRAGMA table_info('floorplan_assignments')")
    .all() as Array<{ name: string }>;
  const names = new Set(cols.map((c) => c.name));
  const missing: string[] = [];
  if (!names.has("source_layout_id")) missing.push("source_layout_id");
  if (!names.has("source_layout_updated_at")) missing.push("source_layout_updated_at");
  if (!names.has("materialized_floorplan_id")) missing.push("materialized_floorplan_id");
  if (missing.length > 0) {
    throw new Error(
      `floorplan_assignments missing snapshot columns: ${missing.join(", ")}. Run latest DB migrations.`
    );
  }
  assignmentSnapshotColumnsValidated = true;
}

export async function materializeGlobalLayoutSnapshot(input: {
  tenantId: string;
  locationId: string;
  layoutId: string;
}) {
  ensureAssignmentSnapshotColumns();
  const now = new Date().toISOString();
  const globalLayout = sqliteDb
    .prepare(
      `SELECT id, name, data, updated_at
       FROM global_floorplan_layouts
       WHERE id = ?
       LIMIT 1`
    )
    .get(input.layoutId) as
    | { id: string; name: string; data: string; updated_at: string | null }
    | undefined;
  if (!globalLayout) {
    return { ok: false as const, code: "LAYOUT_NOT_FOUND" as const };
  }
  if (!globalLayout.updated_at) {
    throw new Error("global_floorplan_layouts.updated_at is NULL; run latest migrations.");
  }

  const doc = parseDocumentJson(globalLayout.data);
  const objects = documentToFloorplanObjects(doc);

  const run = sqliteDb.transaction(() => {
    const assignment = sqliteDb
      .prepare(
        // Multi-piantina: l'assegnazione è keyed per (sede, layout) → una per stanza.
        `SELECT id, source_layout_id, source_layout_updated_at, materialized_floorplan_id, is_active
         FROM floorplan_assignments
         WHERE tenant_id = ? AND location_id = ? AND layout_id = ?
         LIMIT 1`
      )
      .get(input.tenantId, input.locationId, input.layoutId) as
      | {
          id: string;
          source_layout_id: string | null;
          source_layout_updated_at: string | null;
          materialized_floorplan_id: string | null;
          is_active: number;
        }
      | undefined;

    if (
      assignment &&
      assignment.is_active === 1 &&
      assignment.source_layout_id === globalLayout.id &&
      assignment.source_layout_updated_at === globalLayout.updated_at &&
      assignment.materialized_floorplan_id
    ) {
      return {
        ok: true as const,
        materializedFloorplanId: assignment.materialized_floorplan_id,
        sourceLayoutUpdatedAt: globalLayout.updated_at,
        idempotent: true,
      };
    }

    const previousMaterializedFloorplanId = assignment?.materialized_floorplan_id ?? null;

    const materializedFloorplanId = randomUUID();
    sqliteDb
      .prepare(
        `INSERT INTO floorplans (
          id, tenant_id, location_id, source_template_id, name, version, width, height, background_image, is_active, created_at, updated_at
        ) VALUES (?, ?, ?, NULL, ?, '1', ?, ?, NULL, 1, ?, ?)`
      )
      .run(
        materializedFloorplanId,
        input.tenantId,
        input.locationId,
        globalLayout.name,
        doc.canvas.w,
        doc.canvas.h,
        now,
        now
      );

    if (objects.length > 0) {
      const insObj = sqliteDb.prepare(
        `INSERT INTO floorplan_objects (
          id, tenant_id, floorplan_id, type, is_locked, x, y, width, height, rotation, label, meta_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const obj of objects) {
        insObj.run(
          obj.id,
          input.tenantId,
          materializedFloorplanId,
          obj.type,
          obj.isLocked ? 1 : 0,
          obj.x,
          obj.y,
          obj.width,
          obj.height,
          obj.rotation,
          obj.label,
          obj.metaJson,
          now,
          now
        );
      }
    }

    // Multi-piantina: NON si disattivano le piantine sorelle della sede (altre stanze
    // restano attive). La versione precedente di QUESTA stanza viene eliminata più sotto
    // (previousMaterializedFloorplanId), quindi non serve disattivare qui.

    if (assignment) {
      sqliteDb
        .prepare(
          `UPDATE floorplan_assignments
           SET layout_id = ?, source_layout_id = ?, source_layout_updated_at = ?, materialized_floorplan_id = ?, is_active = 1, updated_at = ?
           WHERE id = ?`
        )
        .run(
          globalLayout.id,
          globalLayout.id,
          globalLayout.updated_at,
          materializedFloorplanId,
          now,
          assignment.id
        );
    } else {
      sqliteDb
        .prepare(
          `INSERT INTO floorplan_assignments (
            id, tenant_id, location_id, layout_id, source_layout_id, source_layout_updated_at, materialized_floorplan_id, is_active, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
        )
        .run(
          randomUUID(),
          input.tenantId,
          input.locationId,
          globalLayout.id,
          globalLayout.id,
          globalLayout.updated_at,
          materializedFloorplanId,
          now
        );
    }

    if (
      previousMaterializedFloorplanId &&
      previousMaterializedFloorplanId !== materializedFloorplanId
    ) {
      const oldObjectIds = sqliteDb
        .prepare(
          `SELECT id
           FROM floorplan_objects
           WHERE floorplan_id = ?`
        )
        .all(previousMaterializedFloorplanId) as Array<{ id: string }>;

      sqliteDb
        .prepare(
          `UPDATE venue_tables
           SET floorplan_id = NULL, floorplan_object_id = NULL, updated_at = ?
           WHERE tenant_id = ? AND location_id = ? AND floorplan_id = ?`
        )
        .run(now, input.tenantId, input.locationId, previousMaterializedFloorplanId);

      if (oldObjectIds.length > 0) {
        const clearObjRef = sqliteDb.prepare(
          `UPDATE venue_tables
           SET floorplan_object_id = NULL, updated_at = ?
           WHERE tenant_id = ? AND location_id = ? AND floorplan_object_id = ?`
        );
        for (const row of oldObjectIds) {
          clearObjRef.run(now, input.tenantId, input.locationId, row.id);
        }
      }
    }

    syncOperationalTablesFromAssignedLayout({
      tenantId: input.tenantId,
      locationId: input.locationId,
      layoutId: materializedFloorplanId,
      now,
    });

    if (
      previousMaterializedFloorplanId &&
      previousMaterializedFloorplanId !== materializedFloorplanId
    ) {
      sqliteDb
        .prepare(`DELETE FROM floorplan_objects WHERE floorplan_id = ?`)
        .run(previousMaterializedFloorplanId);
      sqliteDb.prepare(`DELETE FROM floorplans WHERE id = ?`).run(previousMaterializedFloorplanId);
    }

    return {
      ok: true as const,
      materializedFloorplanId,
      sourceLayoutUpdatedAt: globalLayout.updated_at,
      idempotent: false,
    };
  });
  return run();
}

export async function unassignAndRemoveSnapshot(input: {
  tenantId: string;
  locationId: string;
  /** Multi-piantina: rimuove UNA stanza (floorplan), identificata dal suo id. Funziona sia
   * per stanze materializzate da un'assegnazione sia per floorplan "legacy" (senza assignment). */
  floorplanId: string;
}) {
  ensureAssignmentSnapshotColumns();
  const now = new Date().toISOString();
  const run = sqliteDb.transaction(() => {
    // 1) Elimina l'eventuale riga di assegnazione che punta a questa stanza (no-op se legacy).
    sqliteDb
      .prepare(
        `DELETE FROM floorplan_assignments
         WHERE tenant_id = ? AND location_id = ? AND materialized_floorplan_id = ?`
      )
      .run(input.tenantId, input.locationId, input.floorplanId);

    // 2) Sgancia i venue_tables ancora legati a questa stanza (survivor dell'ibrido).
    sqliteDb
      .prepare(
        `UPDATE venue_tables
         SET floorplan_id = NULL, floorplan_object_id = NULL, updated_at = ?
         WHERE tenant_id = ? AND location_id = ? AND floorplan_id = ?`
      )
      .run(now, input.tenantId, input.locationId, input.floorplanId);

    // 3) Sgancia il riferimento in floorplan_requests (FK) prima del DELETE del floorplan.
    sqliteDb
      .prepare(`UPDATE floorplan_requests SET created_floorplan_id = NULL WHERE created_floorplan_id = ?`)
      .run(input.floorplanId);

    // 4) Elimina oggetti + floorplan della stanza. Le altre stanze della sede restano intatte.
    sqliteDb.prepare(`DELETE FROM floorplan_objects WHERE floorplan_id = ?`).run(input.floorplanId);
    sqliteDb.prepare(`DELETE FROM floorplans WHERE id = ?`).run(input.floorplanId);

    return { ok: true as const };
  });
  return run();
}
