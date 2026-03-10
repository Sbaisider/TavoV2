import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";

/**
 * Route guards:
 * - /console/admin/* → admin only (role === 'admin'); else redirect to /app
 * - /app/admin/* → admin only; else redirect to /app
 * - /console/* and /app/* → require session; else redirect to /accedi
 * - Console (non-admin) membership check is done server-side in layout (cannot DB in Edge).
 */
export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  if (!pathname.startsWith("/app") && !pathname.startsWith("/console")) {
    return NextResponse.next();
  }

  const session = await getSessionFromRequest(request);
  if (!session) {
    const loginUrl = new URL("/accedi", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (pathname.startsWith("/console/admin")) {
    if (session.role !== "admin") {
      return NextResponse.redirect(new URL("/app", request.url));
    }
  }

  if (pathname.startsWith("/app/admin")) {
    if (session.role !== "admin") {
      return NextResponse.redirect(new URL("/app", request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/app/:path*", "/console/:path*"],
};
