// GET /api/floorplans/:id - get one (404 if not found or soft-deleted)
// PUT /api/floorplans/:id - update (version required; 409 on conflict)
// DELETE /api/floorplans/:id - soft delete
import { NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth";
import { requireTenantFeature } from "@/lib/featureGuards";
import { db } from "@/lib/db";
import { floorplans, auditLog } from "@/db/schema";
import { and, eq, isNull, sql } from "drizzle-orm";
import { HttpError } from "@/app/api/utils/errors";
import { respond, fail } from "@/app/api/utils/errors";
import {
  parseFloorplanDataJson,
  buildDataJsonFromBody,
} from "@/app/api/floorplans/data";
function rowToData(r: typeof floorplans.$inferSelect) {
  const data = parseFloorplanDataJson(r.dataJson);
  return {
    id: r.id,
    name: r.name,
    mapWidth: r.mapWidth,
    mapHeight: r.mapHeight,
    version: r.version,
    tables: data.tables,
    columns: data.columns,
    settings: data.settings,
    isSaved: r.isSaved,
    savedAt: r.savedAt ? new Date(r.savedAt).getTime() : null,
    createdAt: r.createdAt ? new Date(r.createdAt).getTime() : 0,
    updatedAt: r.updatedAt ? new Date(r.updatedAt).getTime() : 0,
  };
}

async function getOne(
  tenantId: string,
  id: string
): Promise<typeof floorplans.$inferSelect | null> {
  const rows = await db
    .select()
    .from(floorplans)
    .where(
      and(
        eq(floorplans.tenantId, tenantId),
        eq(floorplans.id, id),
        isNull(floorplans.deletedAt)
      )
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAuthContext(req);
    await requireTenantFeature(ctx.tenantId, "floorplan");

    const { id } = await params;
    const row = await getOne(ctx.tenantId, id);
    if (!row) {
      return fail("NOT_FOUND", "Piantina non trovata", 404);
    }

    return respond(rowToData(row));
  } catch (err) {
    if (err instanceof HttpError) {
      return fail(err.code, err.message, err.status);
    }
    throw err;
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAuthContext(req);
    await requireTenantFeature(ctx.tenantId, "floorplan");

    const { id } = await params;
    const row = await getOne(ctx.tenantId, id);
    if (!row) {
      return fail("NOT_FOUND", "Piantina non trovata", 404);
    }

    const body = await req.json().catch(() => ({}));
    const clientVersion =
      typeof body.version === "number"
        ? body.version
        : Number.parseInt(String(body.version), 10);
    if (Number.isNaN(clientVersion) || clientVersion < 1) {
      return fail("BAD_REQUEST", "version obbligatoria e deve essere un intero >= 1", 400);
    }

    let dataJson: string;
    try {
      dataJson = buildDataJsonFromBody(body);
    } catch {
      return fail("INVALID_JSON", "dataJson non valido", 400);
    }
    const name =
      body.name !== undefined
        ? String(body.name).trim() || row.name
        : row.name;
    const mapWidth =
      body.mapWidth !== undefined
        ? Math.max(100, Math.min(2000, Number(body.mapWidth) ?? row.mapWidth))
        : row.mapWidth;
    const mapHeight =
      body.mapHeight !== undefined
        ? Math.max(100, Math.min(2000, Number(body.mapHeight) ?? row.mapHeight))
        : row.mapHeight;

    const beforeJson = row.dataJson;
    const updatedAt = new Date();

    const [updated] = await db
      .update(floorplans)
      .set({
        dataJson,
        name,
        mapWidth,
        mapHeight,
        version: sql`${floorplans.version} + 1`,
        updatedAt,
      })
      .where(
        and(
          eq(floorplans.id, id),
          eq(floorplans.tenantId, ctx.tenantId),
          eq(floorplans.version, clientVersion),
          isNull(floorplans.deletedAt)
        )
      )
      .returning();

    if (!updated) {
      return fail("VERSION_CONFLICT", "Versione non aggiornata; ricarica e riprova", 409);
    }

    await db.insert(auditLog).values({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId ?? null,
      action: "FLOORPLAN_UPDATE",
      entityType: "floorplan",
      entityId: id,
      beforeJson,
      afterJson: dataJson,
    });

    return respond(rowToData(updated));
  } catch (err) {
    if (err instanceof HttpError) {
      return fail(err.code, err.message, err.status);
    }
    throw err;
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAuthContext(req);
    await requireTenantFeature(ctx.tenantId, "floorplan");

    const { id } = await params;
    const row = await getOne(ctx.tenantId, id);
    if (!row) {
      return fail("NOT_FOUND", "Piantina non trovata", 404);
    }

    const updatedAt = new Date();
    await db
      .update(floorplans)
      .set({ deletedAt: updatedAt, updatedAt })
      .where(
        and(
          eq(floorplans.tenantId, ctx.tenantId),
          eq(floorplans.id, id)
        )
      );

    await db.insert(auditLog).values({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId ?? null,
      action: "FLOORPLAN_DELETE",
      entityType: "floorplan",
      entityId: id,
      beforeJson: row.dataJson,
      afterJson: null,
    });

    return respond({ deleted: true });
  } catch (err) {
    if (err instanceof HttpError) {
      return fail(err.code, err.message, err.status);
    }
    throw err;
  }
}
