import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireMembership, requireTenantRole } from "@/lib/rbac";
import * as floorplansRepo from "@/repos/floorplans.repo";
import * as locationsRepo from "@/repos/locations.repo";
import { FLOORPLAN_CONFIG_ROLES } from "@/lib/session";

/** Club roles allowed to create/edit floorplans (owner/manager only). */
const ALLOWED_ROLES = FLOORPLAN_CONFIG_ROLES;

/** GET /api/floorplans?tenantId=... or ?locationId=... — list floorplans (any member can view). */
export async function GET(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const tenantId = request.nextUrl.searchParams.get("tenantId");
  const locationId = request.nextUrl.searchParams.get("locationId");

  if (locationId) {
    const location = await locationsRepo.getById(locationId);
    if (!location) {
      return NextResponse.json(
        jsonErrorStructured("NOT_FOUND", "Sede non trovata", requestId),
        { status: 404 }
      );
    }
    const ctx = await requireMembership(location.tenantId, auth.session);
    if (!ctx) {
      return NextResponse.json(
        jsonErrorStructured("FORBIDDEN", "Accesso non autorizzato", requestId),
        { status: 403 }
      );
    }
    const list = await floorplansRepo.listByLocationId(locationId);
    return NextResponse.json(jsonSuccess(list, requestId));
  }

  if (!tenantId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "tenantId or locationId is required", requestId),
      { status: 400 }
    );
  }

  const ctx = await requireMembership(tenantId, auth.session);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Accesso non autorizzato a questo spazio", requestId),
      { status: 403 }
    );
  }

  const list = await floorplansRepo.listByTenantId(tenantId);
  return NextResponse.json(jsonSuccess(list, requestId));
}

/** POST /api/floorplans — create a floorplan (owner/admin/manager). */
export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Invalid JSON body", requestId),
      { status: 400 }
    );
  }

  const { tenantId, locationId, name, version, width, height, backgroundImage } = body;
  if (
    typeof tenantId !== "string" ||
    typeof locationId !== "string" ||
    typeof name !== "string" ||
    typeof width !== "number" ||
    typeof height !== "number"
  ) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "tenantId, locationId, name, width, height are required", requestId),
      { status: 400 }
    );
  }

  const location = await locationsRepo.getById(locationId);
  if (!location || location.tenantId !== tenantId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Sede non trovata o non appartiene a questo club", requestId),
      { status: 400 }
    );
  }

  const ctx = await requireTenantRole(tenantId, auth.session, ALLOWED_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner o manager possono creare piantine", requestId),
      { status: 403 }
    );
  }

  const versionStr = typeof version === "string" ? version.trim() || "1" : "1";
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || w < 1 || w > 10000 || !Number.isFinite(h) || h < 1 || h > 10000) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "width e height devono essere numeri tra 1 e 10000", requestId),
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
    tenantId,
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
        tenantId,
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
      requestId
    )
  );
}
