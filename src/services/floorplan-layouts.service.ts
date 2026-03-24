/**
 * Admin floorplan layout service (Step 12A-12B).
 * Official template per tenant: draft / publish / archive; JSON source of truth; derived tables sync.
 */

import { randomUUID } from "crypto";
import { db, sqliteDb } from "@/db";
import { auditLog } from "@/db/schema";
import * as floorplanLayoutsRepo from "@/repos/floorplan-layouts.repo";
import * as floorplanLayoutTablesRepo from "@/repos/floorplan-layout-tables.repo";
import * as tenantsRepo from "@/repos/tenants.repo";
import type { FloorplanLayout } from "@/db/schema";
import {
  validateFloorplanLayoutJson,
  createEmptyLayoutJson,
  extractTableObjectsFromLayout,
  type FloorplanLayoutJson,
} from "@/lib/floorplan-layout-schema";

export const LAYOUT_ERROR_CODES = {
  FORBIDDEN: "FORBIDDEN",
  TENANT_NOT_FOUND: "TENANT_NOT_FOUND",
  LAYOUT_NOT_FOUND: "LAYOUT_NOT_FOUND",
  LAYOUT_NOT_DRAFT: "LAYOUT_NOT_DRAFT",
  LAYOUT_ALREADY_PUBLISHED: "LAYOUT_ALREADY_PUBLISHED",
  NO_PUBLISHED_LAYOUT: "NO_PUBLISHED_LAYOUT",
  INVALID_FLOORPLAN_LAYOUT: "INVALID_FLOORPLAN_LAYOUT",
  INVALID_FLOORPLAN_STATUS: "INVALID_FLOORPLAN_STATUS",
  PUBLISH_CONFLICT: "PUBLISH_CONFLICT",
} as const;

export type LayoutErrorCode = (typeof LAYOUT_ERROR_CODES)[keyof typeof LAYOUT_ERROR_CODES];

// --- Create draft ---

export type CreateDraftLayoutInput = {
  tenantId: string;
  name: string;
  createdByUserId: string;
  /** Parsed and validated by service; pass unknown from API. */
  layoutJson?: unknown;
  sourceRequestId?: string | null;
};

export type CreateDraftLayoutResult =
  | { ok: true; layout: FloorplanLayout }
  | { ok: false; code: LayoutErrorCode; message: string; details?: unknown };

export async function createDraftLayout(
  input: CreateDraftLayoutInput
): Promise<CreateDraftLayoutResult> {
  const tenant = await tenantsRepo.findById(input.tenantId);
  if (!tenant) {
    return { ok: false, code: LAYOUT_ERROR_CODES.TENANT_NOT_FOUND, message: "Tenant non trovato" };
  }

  const rawJson = input.layoutJson ?? null;
  let layoutJson: FloorplanLayoutJson;
  if (rawJson) {
    const validated = validateFloorplanLayoutJson(rawJson);
    if (!validated.ok) {
      return {
        ok: false,
        code: LAYOUT_ERROR_CODES.INVALID_FLOORPLAN_LAYOUT,
        message: "Layout JSON non valido",
        details: validated.details,
      };
    }
    layoutJson = validated.data;
  } else {
    layoutJson = createEmptyLayoutJson(1600, 900, input.name || "");
  }

  const nextVersion =
    (await floorplanLayoutsRepo.getMaxVersionByTenantId(input.tenantId)) + 1;
  const id = randomUUID();
  const now = new Date().toISOString();

  await floorplanLayoutsRepo.create({
    id,
    tenantId: input.tenantId,
    version: nextVersion,
    status: "draft",
    name: (input.name || "").trim() || "Draft",
    layoutJson: JSON.stringify(layoutJson),
    sourceRequestId: input.sourceRequestId ?? null,
    createdByUserId: input.createdByUserId,
    publishedAt: null,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
  });

  const layout = await floorplanLayoutsRepo.getById(id);
  if (!layout) throw new Error("createDraftLayout: insert succeeded but getById failed");

  await db.insert(auditLog).values({
    id: randomUUID(),
    tenantId: input.tenantId,
    actorUserId: input.createdByUserId,
    action: "floorplan_layout.draft_created",
    entityType: "floorplan_layout",
    entityId: id,
    metaJson: JSON.stringify({ version: nextVersion, name: layout.name }),
    createdAt: now,
  });

  return { ok: true, layout };
}

// --- Update draft ---

export type UpdateDraftLayoutInput = {
  name?: string | null;
  /** Parsed and validated by service; pass unknown from API. */
  layoutJson?: unknown;
};

export type UpdateDraftLayoutResult =
  | { ok: true; layout: FloorplanLayout }
  | { ok: false; code: LayoutErrorCode; message: string; details?: unknown };

export async function updateDraftLayout(
  layoutId: string,
  input: UpdateDraftLayoutInput,
  _actorUserId: string
): Promise<UpdateDraftLayoutResult> {
  const layout = await floorplanLayoutsRepo.getById(layoutId);
  if (!layout) {
    return { ok: false, code: LAYOUT_ERROR_CODES.LAYOUT_NOT_FOUND, message: "Layout non trovato" };
  }
  if (layout.status !== "draft") {
    return {
      ok: false,
      code: LAYOUT_ERROR_CODES.LAYOUT_NOT_DRAFT,
      message: "Solo i layout in bozza possono essere modificati",
    };
  }

  let layoutJsonStr = layout.layoutJson;
  let name = layout.name;

  if (input.layoutJson != null) {
    const validated = validateFloorplanLayoutJson(input.layoutJson);
    if (!validated.ok) {
      return {
        ok: false,
        code: LAYOUT_ERROR_CODES.INVALID_FLOORPLAN_LAYOUT,
        message: "Layout JSON non valido",
        details: validated.details,
      };
    }
    layoutJsonStr = JSON.stringify(validated.data);
  }
  if (input.name !== undefined) {
    name = (input.name ?? "").trim() || layout.name;
  }

  const now = new Date().toISOString();
  await floorplanLayoutsRepo.update(layoutId, {
    name,
    layoutJson: layoutJsonStr,
    updatedAt: now,
  });

  const updated = await floorplanLayoutsRepo.getById(layoutId);
  if (!updated) throw new Error("updateDraftLayout: update succeeded but getById failed");

  await db.insert(auditLog).values({
    id: randomUUID(),
    tenantId: layout.tenantId,
    actorUserId: _actorUserId,
    action: "floorplan_layout.draft_updated",
    entityType: "floorplan_layout",
    entityId: layoutId,
    metaJson: JSON.stringify({ version: layout.version }),
    createdAt: now,
  });

  return { ok: true, layout: updated };
}

// --- Get by id (tenant-safe) ---

export async function getLayoutById(
  layoutId: string,
  tenantId?: string
): Promise<FloorplanLayout | null> {
  if (tenantId) {
    return floorplanLayoutsRepo.getByIdAndTenantId(layoutId, tenantId);
  }
  return floorplanLayoutsRepo.getById(layoutId);
}

// --- List by tenant ---

export async function listLayoutsByTenant(tenantId: string): Promise<FloorplanLayout[]> {
  return floorplanLayoutsRepo.listByTenantId(tenantId);
}

// --- Get published (for club or admin) ---

export async function getPublishedLayoutByTenant(
  tenantId: string
): Promise<FloorplanLayout | null> {
  return floorplanLayoutsRepo.getPublishedByTenantId(tenantId);
}

// --- Publish ---

export type PublishLayoutResult =
  | { ok: true; layout: FloorplanLayout }
  | { ok: false; code: LayoutErrorCode; message: string; details?: unknown };

export async function publishLayout(
  layoutId: string,
  actorUserId: string
): Promise<PublishLayoutResult> {
  const layout = await floorplanLayoutsRepo.getById(layoutId);
  if (!layout) {
    return { ok: false, code: LAYOUT_ERROR_CODES.LAYOUT_NOT_FOUND, message: "Layout non trovato" };
  }
  if (layout.status !== "draft") {
    return {
      ok: false,
      code: LAYOUT_ERROR_CODES.LAYOUT_NOT_DRAFT,
      message: "Solo i layout in bozza possono essere pubblicati",
    };
  }

  const validated = validateFloorplanLayoutJson(JSON.parse(layout.layoutJson) as unknown);
  if (!validated.ok) {
    return {
      ok: false,
      code: LAYOUT_ERROR_CODES.INVALID_FLOORPLAN_LAYOUT,
      message: "Layout JSON non valido",
      details: validated.details,
    };
  }

  const now = new Date().toISOString();
  const currentPublished = await floorplanLayoutsRepo.getPublishedByTenantId(layout.tenantId);
  const tableRows = extractTableObjectsFromLayout(validated.data);
  const insertRows = tableRows.map((row) => ({
    id: randomUUID(),
    tenantId: layout.tenantId,
    floorplanLayoutId: layoutId,
    objectId: row.objectId,
    label: row.label,
    zoneId: row.zoneId,
    zoneName: row.zoneName,
    capacity: row.capacity,
    shape: row.shape,
    baseX: row.baseX,
    baseY: row.baseY,
    width: row.width,
    height: row.height,
    rotation: row.rotation,
    createdAt: now,
    updatedAt: now,
  }));

  try {
    sqliteDb.transaction(() => {
      if (currentPublished && currentPublished.id !== layoutId) {
        sqliteDb
          .prepare(
            `UPDATE floorplan_layouts SET status = 'archived', archived_at = ?, updated_at = ? WHERE id = ?`
          )
          .run(now, now, currentPublished.id);
        sqliteDb
          .prepare(
            `INSERT INTO audit_log (id, tenant_id, actor_user_id, action, entity_type, entity_id, meta_json, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            randomUUID(),
            layout.tenantId,
            actorUserId,
            "floorplan_layout.archived_replaced",
            "floorplan_layout",
            currentPublished.id,
            JSON.stringify({ replacedBy: layoutId }),
            now
          );
      }
      sqliteDb
        .prepare(
          `UPDATE floorplan_layouts SET status = 'published', published_at = ?, updated_at = ? WHERE id = ?`
        )
        .run(now, now, layoutId);
      sqliteDb
        .prepare(`DELETE FROM floorplan_layout_tables WHERE floorplan_layout_id = ?`)
        .run(layoutId);
      const insertStmt = sqliteDb.prepare(
        `INSERT INTO floorplan_layout_tables (id, tenant_id, floorplan_layout_id, object_id, label, zone_id, zone_name, capacity, shape, base_x, base_y, width, height, rotation, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const row of insertRows) {
        insertStmt.run(
          row.id,
          row.tenantId,
          row.floorplanLayoutId,
          row.objectId,
          row.label,
          row.zoneId,
          row.zoneName,
          row.capacity,
          row.shape,
          row.baseX,
          row.baseY,
          row.width,
          row.height,
          row.rotation,
          row.createdAt,
          row.updatedAt
        );
      }
      sqliteDb
        .prepare(
          `INSERT INTO audit_log (id, tenant_id, actor_user_id, action, entity_type, entity_id, meta_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          randomUUID(),
          layout.tenantId,
          actorUserId,
          "floorplan_layout.published",
          "floorplan_layout",
          layoutId,
          JSON.stringify({ version: layout.version, name: layout.name }),
          now
        );
    })();
  } catch (txErr) {
    return {
      ok: false,
      code: LAYOUT_ERROR_CODES.PUBLISH_CONFLICT,
      message: "Pubblicazione non riuscita",
      details: txErr instanceof Error ? txErr.message : String(txErr),
    };
  }

  const published = await floorplanLayoutsRepo.getById(layoutId);
  if (!published) throw new Error("publishLayout: transaction succeeded but getById failed");
  return { ok: true, layout: published };
}

// --- Clone (new draft from existing version) ---

export type CloneLayoutResult =
  | { ok: true; layout: FloorplanLayout }
  | { ok: false; code: LayoutErrorCode; message: string };

export async function cloneLayoutVersion(
  layoutId: string,
  actorUserId: string
): Promise<CloneLayoutResult> {
  const source = await floorplanLayoutsRepo.getById(layoutId);
  if (!source) {
    return { ok: false, code: LAYOUT_ERROR_CODES.LAYOUT_NOT_FOUND, message: "Layout non trovato" };
  }

  const nextVersion =
    (await floorplanLayoutsRepo.getMaxVersionByTenantId(source.tenantId)) + 1;
  const id = randomUUID();
  const now = new Date().toISOString();
  const name = `${source.name} (copia v${nextVersion})`;

  await floorplanLayoutsRepo.create({
    id,
    tenantId: source.tenantId,
    version: nextVersion,
    status: "draft",
    name,
    layoutJson: source.layoutJson,
    sourceRequestId: null,
    createdByUserId: actorUserId,
    publishedAt: null,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
  });

  const layout = await floorplanLayoutsRepo.getById(id);
  if (!layout) throw new Error("cloneLayoutVersion: insert succeeded but getById failed");

  await db.insert(auditLog).values({
    id: randomUUID(),
    tenantId: source.tenantId,
    actorUserId,
    action: "floorplan_layout.cloned",
    entityType: "floorplan_layout",
    entityId: id,
    metaJson: JSON.stringify({ sourceLayoutId: layoutId, version: nextVersion }),
    createdAt: now,
  });

  return { ok: true, layout };
}
