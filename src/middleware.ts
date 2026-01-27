import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth";

// Middleware per verificare autenticazione su route /console (escluso /console/login)
export async function middleware(req: NextRequest) {
  const pathname = req.nextUrl.pathname;

  // Skip middleware per route pubbliche
  if (
    pathname.startsWith("/api/") ||
    pathname.startsWith("/_next/") ||
    pathname.startsWith("/favicon.ico") ||
    pathname === "/console/login" ||
    pathname === "/console/signup" ||
    pathname === "/console/2fa"
  ) {
    return NextResponse.next();
  }

  // Per route /console/* verifica cookie sessione
  if (pathname.startsWith("/console")) {
    const token = req.cookies.get(SESSION_COOKIE)?.value;
    const isDev = process.env.NODE_ENV === "development";

    if (!token) {
      // Cookie non presente → redirect a login
      if (isDev) {
        console.log("[MIDDLEWARE] No cookie found, redirecting to login");
      }
      const url = req.nextUrl.clone();
      url.pathname = "/console/login";
      url.searchParams.set("reason", "no_session");
      return NextResponse.redirect(url);
    }

    // Cookie presente: lascia passare (la validazione completa avviene in page.tsx)
    // Il middleware non decodifica il token per performance, solo verifica presenza
    return NextResponse.next();
  }

  // Altre route: passa dritte
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
