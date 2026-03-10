import { NextRequest, NextResponse } from "next/server";
import { getOrCreateRequestId } from "@/lib/request-id";
import { hashToken } from "@/lib/tokens";
import { verifyEmail } from "@/services/auth.service";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const baseUrl = request.url;
  const successUrl = new URL("/accedi?verified=1", baseUrl);
  const invalidUrl = new URL("/registrati?error=verify_invalid", baseUrl);
  const expiredUrl = new URL("/registrati?error=verify_expired", baseUrl);

  const { searchParams } = new URL(request.url);
  const token = searchParams.get("token");
  if (!token) {
    if (process.env.NODE_ENV !== "production") {
      console.log("[auth/email/verify] no token, redirect →", invalidUrl.toString());
    }
    return NextResponse.redirect(invalidUrl, 302);
  }

  const result = await verifyEmail(token);
  const tokenHashPrefix = hashToken(token).slice(0, 12) + "…";

  let location: URL;
  switch (result.status) {
    case "VERIFIED":
    case "ALREADY_VERIFIED":
      location = successUrl;
      break;
    case "INVALID":
      location = invalidUrl;
      break;
    case "EXPIRED":
      location = expiredUrl;
      break;
    default:
      location = invalidUrl;
  }

  if (process.env.NODE_ENV !== "production") {
    console.log("[auth/email/verify]", {
      tokenHashPrefix,
      "result.status": result.status,
      Location: location.toString(),
    });
  }

  return NextResponse.redirect(location, 302);
}
