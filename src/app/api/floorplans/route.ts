// GET /api/floorplans - list floorplans for tenant (excludes soft-deleted)
// POST /api/floorplans - create floorplan
import { NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth";
import { requireTenantFeature } from "@/lib/featureGuards";
import { db } from "@/lib/db";
import { floorplans, auditLog } from "@/db/schema";
import { eq, asc, and, isNull } from "drizzle-orm";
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

export async function GET(req: NextRequest) {
  try {
    const ctx = await getAuthContext(req);
    await requireTenantFeature(ctx.tenantId, "floorplan");

    const list = await db
      .select()
      .from(floorplans)
      .where(
        and(eq(floorplans.tenantId, ctx.tenantId), isNull(floorplans.deletedAt))
      )
      .orderBy(asc(floorplans.updatedAt));

    return respond({
      floorplans: list.map(rowToData),
    });
  } catch (err) {
    if (err instanceof HttpError) {
      return fail(err.code, err.message, err.status);
    }
    throw err;
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await getAuthContext(req);
    await requireTenantFeature(ctx.tenantId, "floorplan");

    const body = await req.json().catch(() => ({}));
    const name = String(body.name ?? "Piantina").trim() || "Piantina";
    const mapWidth = Math.max(100, Math.min(2000, Number(body.mapWidth) || 850));
    const mapHeight = Math.max(100, Math.min(2000, Number(body.mapHeight) || 700));
    let dataJson: string;
    try {
      dataJson = buildDataJsonFromBody(body);
    } catch (e) {
      return fail("INVALID_JSON", "dataJson non valido", 400);
    }
    const isSaved = Boolean(body.isSaved);
    const savedAt =
      body.savedAt != null ? new Date(Number(body.savedAt)) : null;

    const [inserted] = await db
      .insert(floorplans)
      .values({
        tenantId: ctx.tenantId,
        name,
        mapWidth,
        mapHeight,
        dataJson,
        version: 1,
        isSaved,
        savedAt,
      })
      .returning();

    if (!inserted) {
      return fail("SERVER_ERROR", "Inserimento fallito", 500);
    }

    await db.insert(auditLog).values({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId ?? null,
      action: "FLOORPLAN_CREATE",
      entityType: "floorplan",
      entityId: inserted.id,
      beforeJson: null,
      afterJson: dataJson,
    });

    return respond(rowToData(inserted), 201);
  } catch (err) {
    if (err instanceof HttpError) {
      return fail(err.code, err.message, err.status);
    }
    throw err;
  }
}
