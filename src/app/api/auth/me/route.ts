import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { me as meService, AuthError, AuthErrorCode } from "@/services/auth.service";

export async function GET(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione non valida o scaduta", requestId),
      { status: 401 }
    );
  }
  const session = auth.session;
  try {
    const result = await meService({ uid: session.uid, role: session.role, tenantId: session.tenantId, pa: session.pa });
    return NextResponse.json(
      jsonSuccess(
        {
          user: result.user,
          tenant: result.tenant,
          role: result.role,
          emailVerified: result.emailVerified,
          totpEnabled: result.totpEnabled,
        },
        requestId
      ),
      { status: 200 }
    );
  } catch (e) {
    if (e instanceof AuthError && e.code === AuthErrorCode.INVALID_CREDENTIALS) {
      return NextResponse.json(
        jsonErrorStructured("UNAUTHORIZED", e.message, requestId),
        { status: 401 }
      );
    }
    return NextResponse.json(
      jsonError("Errore interno", requestId),
      { status: 500 }
    );
  }
}
