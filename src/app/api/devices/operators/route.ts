import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { getDeviceFromRequest } from "@/lib/auth";
import { isDeviceRevoked } from "@/lib/auth-guards";
import { listOperators } from "@/services/devices.service";

/**
 * GET /api/devices/operators — lista operatori del tenant del dispositivo (per la
 * lock screen del kiosk). Gate: cookie tavo_device valido e device non revocato.
 */
export async function GET(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const device = await getDeviceFromRequest(request);
  if (!device) {
    return NextResponse.json(
      jsonErrorStructured("DEVICE_REQUIRED", "Dispositivo non abbinato", requestId),
      { status: 401 }
    );
  }
  if (await isDeviceRevoked(device.deviceId)) {
    return NextResponse.json(
      jsonErrorStructured("DEVICE_REVOKED", "Dispositivo revocato", requestId),
      { status: 401 }
    );
  }
  const operators = await listOperators(device.tenantId);
  return NextResponse.json(jsonSuccess({ operators }, requestId));
}
