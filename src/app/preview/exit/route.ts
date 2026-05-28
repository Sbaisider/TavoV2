import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * GET /preview/exit
 *
 * Pulisce il cookie `tavo_preview` e redirige a /. Da quel momento il
 * browser torna a vedere il sito come un visitatore normale (solo Home,
 * Servizi, Contatti, legal).
 */

export async function GET(request: NextRequest) {
  const response = NextResponse.redirect(new URL("/", request.url));
  response.cookies.set("tavo_preview", "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}
