/**
 * GET /api/auth/email/change/verify?token=...
 *
 * Endpoint pubblico: l'utente arriva qui cliccando il link nell'email inviata
 * al NUOVO indirizzo. Conferma il cambio email e redirige a /app/account?email_changed=1.
 */
import { NextRequest, NextResponse } from "next/server";
import { confirmEmailChange, AuthError, AuthErrorCode } from "@/services/auth.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin;
  const token = request.nextUrl.searchParams.get("token");

  if (!token) {
    return NextResponse.redirect(`${baseUrl}/accedi?email_change_error=MISSING_TOKEN`);
  }

  try {
    await confirmEmailChange(token);
    return NextResponse.redirect(`${baseUrl}/app/account?email_changed=1`);
  } catch (e) {
    if (e instanceof AuthError) {
      const code =
        e.code === AuthErrorCode.EMAIL_CHANGE_EMAIL_TAKEN
          ? "EMAIL_TAKEN"
          : "TOKEN_INVALID";
      return NextResponse.redirect(`${baseUrl}/accedi?email_change_error=${code}`);
    }
    console.error("[/api/auth/email/change/verify] error", { error: e });
    return NextResponse.redirect(`${baseUrl}/accedi?email_change_error=SERVER_ERROR`);
  }
}
