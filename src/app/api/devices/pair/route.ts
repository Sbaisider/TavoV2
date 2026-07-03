import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { getDeviceCookieName, getDeviceCookieOptions } from "@/lib/auth";
import { pairDevice } from "@/services/devices.service";

/**
 * POST /api/devices/pair — il tablet invia il pairing code → riceve il cookie
 * tavo_device (a lunga durata). Nessuna sessione utente richiesta.
 */
export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const body = (await request.json().catch(() => null)) as { code?: string } | null;
  if (!body?.code) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "code obbligatorio", requestId),
      { status: 400 }
    );
  }
  const result = await pairDevice(body.code);
  if (!result.ok) {
    const status =
      result.code === "PAIRING_EXPIRED"
        ? 410
        : result.code === "VALIDATION_ERROR"
          ? 400
          : result.code === "PAIRING_USED"
            ? 409
            : 404;
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status }
    );
  }
  const response = NextResponse.json(jsonSuccess({ paired: true }, requestId));
  response.cookies.set(getDeviceCookieName(), result.token, getDeviceCookieOptions());
  return response;
}
