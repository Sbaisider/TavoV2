import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { resolveClubApprover, statusForServiceCode } from "@/lib/club-route";
import { revokeDevice } from "@/services/devices.service";

/**
 * POST /api/club/[clubSlug]/devices/[deviceId]/revoke → revoca dispositivo (approver).
 * Stacca anche gli operatori che hanno sbloccato un turno su quel device.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string; deviceId: string }> }
) {
  const { clubSlug, deviceId } = await params;
  const resolved = await resolveClubApprover(request, clubSlug);
  if ("error" in resolved) return resolved.error;
  const { ctx } = resolved;

  const result = await revokeDevice({
    tenantId: ctx.tenant.id,
    deviceId,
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
