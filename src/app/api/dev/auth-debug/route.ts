// src/app/api/dev/auth-debug/route.ts
/*
TEST MANUALE:
1. GET /api/dev/auth-debug (prima login) -> cookiePresent: false
2. Fai login
3. GET /api/dev/auth-debug (dopo login) -> cookiePresent: true + decoded
*/
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, decodeSessionToken } from "@/lib/auth";

export async function GET() {
  // Solo in development
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  try {
    const jar = await cookies();
    const token = jar.get(SESSION_COOKIE)?.value;

    const cookiePresent = !!token;

    let decoded: {
      sub: string | null;
      username: string | null;
      tid: string | null;
      roles: string[] | null;
      isPlatformAdmin: boolean | null;
    } | null = null;

    let decodeError: string | null = null;

    if (token) {
      try {
        const session = await decodeSessionToken(token);
        if (session) {
          decoded = {
            sub: session.id,
            username: session.username,
            tid: session.tid || null,
            roles: session.roles || null,
            isPlatformAdmin: session.isPlatformAdmin,
          };
        } else {
          decodeError = "Decode returned null (invalid token structure)";
        }
      } catch (err: unknown) {
        decodeError = err instanceof Error ? err.message : "Unknown decode error";
      }
    }

    return NextResponse.json({
      ok: true,
      data: {
        cookiePresent,
        cookieName: SESSION_COOKIE,
        tokenDecoded: decoded,
        decodeError: decodeError || null,
        note: decodeError
          ? "Cookie presente ma decode fallito. Token potrebbe essere scaduto o invalido."
          : cookiePresent && decoded
          ? "Cookie valido e decodificato correttamente."
          : cookiePresent && !decoded
          ? "Cookie presente ma decode fallito."
          : "Cookie non presente. Fai login per creare sessione.",
      },
    });
  } catch (error: unknown) {
    console.error("[DEV/AUTH-DEBUG] error:", error);
    return NextResponse.json(
      {
        ok: false,
        error: "SERVER_ERROR",
        message: error instanceof Error ? error.message : "Errore sconosciuto",
      },
      { status: 500 }
    );
  }
}
