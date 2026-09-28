import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { statusForServiceCode } from "@/lib/club-route";
import { resetOperatorPin } from "@/services/members.service";

type RouteParams = { clubSlug: string; userId: string };

/**
 * PATCH /api/club/[clubSlug]/operators/[userId]/pin → reset PIN operatore { pin } (approver).
 */
export const PATCH = withTenantRoute<RouteParams>({ approver: true }, async (request, ctx) => {
  const body = (await request.json().catch(() => null)) as { pin?: string } | null;
  if (!body?.pin) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "pin obbligatorio", ctx.requestId),
      { status: 400 }
    );
  }
  const result = await resetOperatorPin({
    tenantId: ctx.tenant.id,
    targetUserId: ctx.params.userId,
    pin: body.pin,
    actorUserId: ctx.userId,
    actorRole: ctx.membership.role,
  });
  if (!result.ok) {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, ctx.requestId),
      { status: statusForServiceCode(result.code) }
    );
  }
  return NextResponse.json(jsonSuccess({ updated: true }, ctx.requestId));
});
