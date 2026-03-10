import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { register as registerService, AuthError, AuthErrorCode } from "@/services/auth.service";

export const runtime = "nodejs";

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
    const result = await registerService(body as Record<string, unknown>);
    return NextResponse.json(
      jsonSuccess({ status: result.status }, requestId),
      { status: 201 }
    );
  } catch (e) {
    if (e instanceof AuthError) {
      if (e.code === AuthErrorCode.EMAIL_EXISTS || e.code === AuthErrorCode.TENANT_SLUG_EXISTS) {
        return NextResponse.json(
          jsonErrorStructured(e.code, e.message, requestId, e.details),
          { status: 409 }
        );
      }
      if (e.code === AuthErrorCode.VALIDATION_ERROR) {
        return NextResponse.json(
          jsonErrorStructured(e.code, e.message, requestId, e.details),
          { status: 400 }
        );
      }
    }
    // Hard error logging with requestId and DB error code (if present) for debugging 500s
    const errorInfo: Record<string, unknown> = { requestId, error: e as unknown };
    if (e && typeof e === "object" && "code" in e) {
      // SqliteError and similar drivers usually expose a `code` property.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      errorInfo.code = (e as any).code;
    }
    console.error("[/api/auth/register] Unhandled error", errorInfo);
    return NextResponse.json(
      jsonError("Errore interno", requestId),
      { status: 500 }
    );
  }
}
