import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { statusForServiceCode } from "@/lib/club-route";
import { revokeDevice } from "@/services/devices.service";

/**
 * POST /api/club/[clubSlug]/devices/[deviceId]/revoke → revoca dispositivo (approver).
 * Stacca anche gli operatori che hanno sbloccato un turno su quel device.
 */
export const POST = withTenantRoute<{ clubSlug: string; deviceId: string }>(
  { approver: true },
  async (request, ctx) => {
    const result = await revokeDevice({
      tenantId: ctx.tenant.id,
      deviceId: ctx.params.deviceId,
      actorUserId: ctx.userId,
    });
    if (!result.ok) {
      return NextResponse.json(
        jsonErrorStructured(result.code, result.message, ctx.requestId),
        { status: statusForServiceCode(result.code) }
      );
    }
    return NextResponse.json(jsonSuccess({ revoked: true }, ctx.requestId));
  }
);
