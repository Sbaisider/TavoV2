import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { getDeviceFromRequest, getCookieName, getCookieOptions } from "@/lib/auth";
import { unlockOperator } from "@/services/devices.service";

/** Durata della sessione operatore (turno). */
const OPERATOR_SESSION_MAX_AGE_S = 12 * 60 * 60;

/**
 * POST /api/devices/unlock — l'operatore sblocca il turno con { staffUserId, pin }.
 * Gate: cookie tavo_device. Successo → setta tavo_session (via='pin') + redirectTo.
 */
export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const device = await getDeviceFromRequest(request);
  if (!device) {
    return NextResponse.json(
      jsonErrorStructured("DEVICE_REQUIRED", "Dispositivo non abbinato", requestId),
      { status: 401 }
    );
  }
  const body = (await request.json().catch(() => null)) as {
    staffUserId?: string;
    pin?: string;
  } | null;
  if (!body?.staffUserId || !body?.pin) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "staffUserId e pin obbligatori", requestId),
      { status: 400 }
    );
  }
  const result = await unlockOperator({
    deviceId: device.deviceId,
    tenantId: device.tenantId,
    staffUserId: body.staffUserId,
    pin: body.pin,
  });
  if (!result.ok) {
    const status =
      result.code === "RATE_LIMITED"
        ? 429
        : result.code === "AUTH_LOCKED"
          ? 423
          : result.code === "NOT_FOUND"
            ? 404
            : result.code === "BAD_REQUEST"
              ? 400
              : 401; // DEVICE_INVALID, INVALID_PIN
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status }
    );
  }
  const response = NextResponse.json(
    jsonSuccess({ redirectTo: result.redirectTo, role: result.role }, requestId)
  );
  response.cookies.set(getCookieName(), result.token, {
    ...getCookieOptions(),
    maxAge: OPERATOR_SESSION_MAX_AGE_S,
  });
  return response;
}
