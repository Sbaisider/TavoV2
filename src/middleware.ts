import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";

/**
 * Route guards:
 * - /app/admin/* → platform admin only (claim `pa` del JWT, senza DB all'edge;
 *   il ricontrollo su platform_admins avviene lato node in requireAdminSession);
 *   else redirect to /app
 * - /app/* → require session; else redirect to /accedi
 */
export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  if (!pathname.startsWith("/app")) {
    return NextResponse.next();
  }

  const session = await getSessionFromRequest(request);
  if (!session) {
    const loginUrl = new URL("/accedi", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (pathname.startsWith("/app/admin")) {
    if (session.pa !== true) {
      return NextResponse.redirect(new URL("/app", request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/app", "/app/:path*"],
};
