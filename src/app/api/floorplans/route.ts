import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { requireAdmin } from "@/lib/admin-guard";
import * as floorplansRepo from "@/repos/floorplans.repo";
import * as locationsRepo from "@/repos/locations.repo";

/** GET /api/floorplans?tenantId=... or ?locationId=... — list floorplans (any member can view). */
export const GET = withTenantRoute(
  {
    tenantFrom: "resolver",
    // locationId ha la precedenza (come prima): il tenant si deriva dalla sede;
    // altrimenti si usa il tenantId passato in query.
    tenantResolver: async (request) => {
      const locationId = request.nextUrl.searchParams.get("locationId");
      if (locationId) return (await locationsRepo.getById(locationId))?.tenantId ?? null;
      return request.nextUrl.searchParams.get("tenantId");
    },
  },
  async (request, ctx) => {
    const locationId = request.nextUrl.searchParams.get("locationId");

    if (locationId) {
      const location = await locationsRepo.getById(locationId);
      if (!location) {
        return NextResponse.json(
          jsonErrorStructured("NOT_FOUND", "Sede non trovata", ctx.requestId),
          { status: 404 }
        );
      }
      const list = await floorplansRepo.listByLocationId(locationId);
      return NextResponse.json(jsonSuccess(list, ctx.requestId));
    }

    const list = await floorplansRepo.listByTenantId(ctx.tenant.id);
    return NextResponse.json(jsonSuccess(list, ctx.requestId));
  }
);

/** POST /api/floorplans — create a floorplan (owner/admin/manager). */
export const POST = withTenantRoute({ tenantFrom: "body" }, async (request, ctx) => {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Invalid JSON body", ctx.requestId),
      { status: 400 }
    );
  }

  const { locationId, name, version, width, height, backgroundImage } = body;
  if (
    typeof locationId !== "string" ||
    typeof name !== "string" ||
    typeof width !== "number" ||
    typeof height !== "number"
  ) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "tenantId, locationId, name, width, height are required", ctx.requestId),
      { status: 400 }
    );
  }

  const location = await locationsRepo.getById(locationId);
  if (!location || location.tenantId !== ctx.tenant.id) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Sede non trovata o non appartiene a questo club", ctx.requestId),
      { status: 400 }
    );
  }

  const admin = await requireAdmin(ctx.session);
  if (!admin.allowed) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo platform admin possono creare piantine", ctx.requestId),
      { status: admin.status }
    );
  }

  const versionStr = typeof version === "string" ? version.trim() || "1" : "1";
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || w < 1 || w > 10000 || !Number.isFinite(h) || h < 1 || h > 10000) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "width e height devono essere numeri tra 1 e 10000", ctx.requestId),
      { status: 400 }
    );
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const bgImage =
    backgroundImage === undefined || backgroundImage === null
      ? null
      : typeof backgroundImage === "string"
        ? backgroundImage.trim() || null
        : null;

  await floorplansRepo.create({
    id,
    tenantId: ctx.tenant.id,
    locationId,
    sourceTemplateId: null,
    name: name.trim(),
    version: versionStr,
    width: Math.round(w),
    height: Math.round(h),
    backgroundImage: bgImage,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  });

  const floorplan = await floorplansRepo.getById(id);
  return NextResponse.json(
    jsonSuccess(
      floorplan ?? {
        id,
        tenantId: ctx.tenant.id,
        locationId,
        name: name.trim(),
        version: versionStr,
        width: Math.round(w),
        height: Math.round(h),
        backgroundImage: bgImage,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
      ctx.requestId
    )
  );
});
