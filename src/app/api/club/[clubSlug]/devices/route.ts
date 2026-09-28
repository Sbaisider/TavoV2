import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { statusForServiceCode } from "@/lib/club-route";
import { listDevices, createDevice } from "@/services/devices.service";

/**
 * GET  /api/club/[clubSlug]/devices → dispositivi del locale (approver)
 * POST /api/club/[clubSlug]/devices → crea dispositivo { name } → ritorna pairing code (approver)
 */

export const GET = withTenantRoute<{ clubSlug: string }>(
  { approver: true },
  async (_request, ctx) => {
    const devices = await listDevices(ctx.tenant.id);
    return NextResponse.json(jsonSuccess({ devices }, ctx.requestId));
  }
);

export const POST = withTenantRoute<{ clubSlug: string }>(
  { approver: true },
  async (request, ctx) => {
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
);
