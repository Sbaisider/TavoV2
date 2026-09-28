import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as floorplanRequestsRepo from "@/repos/floorplan-requests.repo";
import {
  createRequestForTenant,
  FLOORPLAN_REQUEST_ERROR_CODES,
} from "@/services/floorplan-requests.service";

/** Club roles allowed to create floorplan requests (owner/manager only; admin excluded for this feature). */
const ALLOWED_ROLES = ["owner", "manager"] as const;

/** GET /api/floorplan-requests?tenantId=... — list requests for the club (any member). Prefer GET /api/club/[clubSlug]/floorplan-requests for slug-based tenant resolution. */
export const GET = withTenantRoute({ tenantFrom: "query" }, async (_request, ctx) => {
  const list = await floorplanRequestsRepo.listByTenantId(ctx.tenant.id);
  return NextResponse.json(jsonSuccess(list, ctx.requestId));
});

/** POST /api/floorplan-requests — create floorplan request (owner/admin/manager). Body.tenantId must be a club the user belongs to; prefer POST /api/club/[clubSlug]/floorplan-requests for slug-based resolution. */
export const POST = withTenantRoute(
  {
    tenantFrom: "body",
    roles: ALLOWED_ROLES,
    roleMessage: "Solo owner o manager possono richiedere una piantina",
  },
  async (request, ctx) => {
    let body: Record<string, unknown>;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "Invalid JSON body", ctx.requestId),
        { status: 400 }
      );
    }
    const locationId = typeof body.locationId === "string" ? body.locationId.trim() || null : null;
    const noteFromUser = typeof body.noteFromUser === "string" ? body.noteFromUser.trim() || null : null;

    const result = await createRequestForTenant({
      tenantId: ctx.tenant.id,
      requestedByUserId: ctx.userId,
      locationId,
      noteFromUser,
    });

    if (!result.ok) {
      const status =
        result.code === FLOORPLAN_REQUEST_ERROR_CODES.FLOORPLAN_ALREADY_EXISTS ||
        result.code === FLOORPLAN_REQUEST_ERROR_CODES.FLOORPLAN_REQUEST_ALREADY_PENDING
          ? 409
          : 400;
      return NextResponse.json(
        jsonErrorStructured(result.code, result.message, ctx.requestId),
        { status }
      );
    }

    return NextResponse.json(jsonSuccess(result.request, ctx.requestId));
  }
);
