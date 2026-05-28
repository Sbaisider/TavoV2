import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * GET /preview?key=XXX
 *
 * Se la query `key` matcha `process.env.PREVIEW_KEY`, setta il cookie
 * `tavo_preview=1` (httpOnly, 30gg) e redirige a /. Da quel momento il
 * browser bypassa il gate soft-launch nel middleware.
 *
 * Se la key è assente o sbagliata → redirect silenzioso a /. Nessun
 * messaggio di errore: non leak sul funzionamento dell'endpoint.
 *
 * Per uscire dal preview mode: GET /preview/exit.
 */

const COOKIE_NAME = "tavo_preview";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 giorni

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const key = url.searchParams.get("key");
  const expected = process.env.PREVIEW_KEY;

  // Senza PREVIEW_KEY configurata, o key sbagliata → silenziosamente alla home.
  if (!expected || !key || key !== expected) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  const response = NextResponse.redirect(new URL("/", request.url));
  response.cookies.set(COOKIE_NAME, "1", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: COOKIE_MAX_AGE,
  });
  return response;
}
