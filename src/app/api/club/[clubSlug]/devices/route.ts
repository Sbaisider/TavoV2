import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { resolveClubApprover, statusForServiceCode } from "@/lib/club-route";
import { listDevices, createDevice } from "@/services/devices.service";

/**
 * GET  /api/club/[clubSlug]/devices → dispositivi del locale (approver)
 * POST /api/club/[clubSlug]/devices → crea dispositivo { name } → ritorna pairing code (approver)
 */

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const { clubSlug } = await params;
  const resolved = await resolveClubApprover(request, clubSlug);
  if ("error" in resolved) return resolved.error;
  const { ctx } = resolved;
  const devices = await listDevices(ctx.tenant.id);
  return NextResponse.json(jsonSuccess({ devices }, ctx.requestId));
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const { clubSlug } = await params;
  const resolved = await resolveClubApprover(request, clubSlug);
  if ("error" in resolved) return resolved.error;
  const { ctx } = resolved;

  const body = (await request.json().catch(() => null)) as { name?: string } | null;
  if (!body?.name) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "name obbligatorio", ctx.requestId),
      { status: 400 }
    );
  }
  const result = await createDevice({
    tenantId: ctx.tenant.id,
    name: body.name,
    actorUserId: ctx.userId,
  });
  if (!result.ok) {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, ctx.requestId),
      { status: statusForServiceCode(result.code) }
    );
  }
  // pairingCode mostrato UNA volta al client (non più recuperabile).
  return NextResponse.json(
    jsonSuccess({ deviceId: result.deviceId, pairingCode: result.pairingCode }, ctx.requestId)
  );
}
