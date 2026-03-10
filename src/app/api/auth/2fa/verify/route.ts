import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { getCookieName, getCookieOptions } from "@/lib/auth";
import { verify2fa as verify2faService, AuthError, AuthErrorCode } from "@/services/auth.service";

export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("VALIDATION_ERROR", "Corpo JSON non valido", requestId),
      { status: 400 }
    );
  }
  try {
    const result = await verify2faService(body as Record<string, unknown>);
    const response = NextResponse.json(
      jsonSuccess(
        { user: result.user, tenant: result.tenant, role: result.role, redirectTo: result.redirectTo },
        requestId
      ),
      { status: 200 }
    );
    response.cookies.set(getCookieName(), result.sessionToken, getCookieOptions());
    return response;
  } catch (e) {
    if (e instanceof AuthError) {
      if (
        e.code === AuthErrorCode.TWO_FACTOR_INVALID ||
        e.code === AuthErrorCode.CHALLENGE_EXPIRED ||
        e.code === AuthErrorCode.VALIDATION_ERROR
      ) {
        return NextResponse.json(
          jsonErrorStructured(e.code, e.message, requestId, e.details),
          { status: 400 }
        );
      }
    }
    return NextResponse.json(jsonError("Errore interno", requestId), { status: 500 });
  }
}
