import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { jsonSuccess, jsonErrorStructured, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { getCookieName, getCookieOptions } from "@/lib/auth";
import { verify2fa as verify2faService, AuthError, AuthErrorCode } from "@/services/auth.service";

const bodySchema = z.object({
  challengeId: z.string().uuid(),
  code: z.string().length(6, "Codice a 6 cifre"),
});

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
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    const msg = parsed.error.flatten().fieldErrors.code?.join(" ") || "Codice non valido";
    return NextResponse.json(
      jsonErrorStructured("VALIDATION_ERROR", msg, requestId, parsed.error.flatten()),
      { status: 400 }
    );
  }
  try {
    const result = await verify2faService(parsed.data);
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
