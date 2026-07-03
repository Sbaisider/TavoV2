import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireVerifiedEmail } from "@/lib/policies";
import * as usersRepo from "@/repos/users.repo";
import { twoFASetup, AuthError, AuthErrorCode } from "@/services/auth.service";
import QRCode from "qrcode";

export async function GET(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }
  const user = await usersRepo.findById(auth.session.uid);
  const policy = requireVerifiedEmail({ session: auth.session, emailVerified: Boolean(user?.emailVerifiedAt) });
  if (!policy.allowed) {
    return NextResponse.json(
      jsonErrorStructured("EMAIL_NOT_VERIFIED", policy.reason, requestId),
      { status: 403 }
    );
  }
  try {
    const result = await twoFASetup(auth.session.uid);
    const dataUrl = await QRCode.toDataURL(result.otpauthUrl, { width: 200, margin: 1 });
    return NextResponse.json(
      jsonSuccess({ otpauthUrl: result.otpauthUrl, qrDataUrl: dataUrl }, requestId),
      { status: 200 }
    );
  } catch (e) {
    if (e instanceof AuthError) {
      return NextResponse.json(
        jsonErrorStructured(e.code, e.message, requestId),
        { status: 401 }
      );
    }
    return NextResponse.json(jsonError("Errore interno", requestId), { status: 500 });
  }
}
