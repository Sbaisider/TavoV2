import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtVerify } from "jose";

const COOKIE_NAME = "tavo_session";
const SECRET = new TextEncoder().encode(process.env.JWT_SECRET || "dev-secret");

async function getUserFromRequest(req: NextRequest) {
  const token = req.cookies.get(COOKIE_NAME)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, SECRET);
    return {
      id: payload.sub as string,
      username: (payload as any).username as string,
      isPlatformAdmin: !!(payload as any).isPlatformAdmin,
    };
  } catch {
    return null;
  }
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Rotte sempre pubbliche
  if (
    pathname === "/" ||
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon") ||
    pathname.startsWith("/images") ||
    pathname.startsWith("/tenants") ||
    pathname === "/console/login" ||
    pathname.startsWith("/api/auth") ||
    pathname.startsWith("/api/tenants")
  ) {
    return NextResponse.next();
  }

  // Proteggi tutta la console
  if (pathname.startsWith("/console")) {
    const user = await getUserFromRequest(req);
    if (!user) {
      const url = new URL("/console/login", req.url);
      return NextResponse.redirect(url);
    }

    // Admin-only
    if (
      (pathname.startsWith("/console/admin") ||
        pathname.startsWith("/api/admin")) &&
      !user.isPlatformAdmin
    ) {
      const url = new URL("/console/app", req.url);
      return NextResponse.redirect(url);
    }

    return NextResponse.next();
  }

  // Per tutto il resto, passa
  return NextResponse.next();
}

export const config = {
  // Applica il middleware a tutto tranne statiche
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
