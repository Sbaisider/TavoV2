import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";

/**
 * Soft launch gate + auth guards.
 *
 * Pubblico a tutti (visibile senza nulla):
 *   /, /servizi, /contatti, /privacy, /termini
 *   /preview, /preview/exit  (servono a entrare/uscire dal preview mode)
 *
 * Tutto il resto (inclusi /accedi, /registrati, /prezzi, /discoteche,
 * /app, /console, /impostazioni) richiede:
 *   - cookie `tavo_preview=1` (settato visitando /preview?key=PREVIEW_KEY), OPPURE
 *   - una session attiva (utenti già loggati: bypass automatico).
 *
 * /app/* mantiene inoltre il guard auth+role esistente: senza session
 * redirect a /accedi; sotto /app/admin senza ruolo admin → /app.
 *
 * Quando il gate nega, redirect a / (non 404): UX più dolce per il visitatore
 * che ha cliccato un link interno residuo. Per togliere il soft launch:
 * svuotare PUBLIC_PATHS o rimuovere il blocco "gate denied".
 */

const PUBLIC_PATHS = new Set<string>([
  "/",
  "/servizi",
  "/contatti",
  "/privacy",
  "/termini",
  "/preview",
  "/preview/exit",
]);

const PREVIEW_COOKIE = "tavo_preview";

function isStaticOrApi(pathname: string): boolean {
  if (pathname.startsWith("/_next")) return true;
  if (pathname.startsWith("/api")) return true;
  if (pathname === "/favicon.ico") return true;
  if (pathname === "/robots.txt") return true;
  if (pathname === "/sitemap.xml") return true;
  // qualsiasi richiesta con un'estensione (.png, .svg, .css, .js, .woff2, ...)
  if (/\.[a-zA-Z0-9]+$/.test(pathname)) return true;
  return false;
}

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  if (isStaticOrApi(pathname)) return NextResponse.next();
  if (PUBLIC_PATHS.has(pathname)) return NextResponse.next();

  const session = await getSessionFromRequest(request);

  // /app/* — guard esistente (session + role). La session funge anche da
  // bypass automatico del gate soft-launch.
  if (pathname.startsWith("/app")) {
    if (!session) {
      const loginUrl = new URL("/accedi", request.url);
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }
    if (pathname.startsWith("/app/admin") && session.role !== "admin") {
      return NextResponse.redirect(new URL("/app", request.url));
    }
    return NextResponse.next();
  }

  // Soft launch gate: cookie preview o session attiva → passa.
  const hasPreview = request.cookies.get(PREVIEW_COOKIE)?.value === "1";
  if (hasPreview || session) return NextResponse.next();

  // Gate denied → redirect alla home.
  return NextResponse.redirect(new URL("/", request.url));
}

export const config = {
  // Run su tutte le route eccetto asset interni Next; il filtraggio fine
  // (PUBLIC_PATHS / static / api) avviene dentro la funzione.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
