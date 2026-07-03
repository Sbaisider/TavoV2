import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { getCookieName, getClearCookieOptions } from "@/lib/auth";

/**
 * POST /api/devices/lock — termina il turno dell'operatore: cancella tavo_session.
 * Il cookie tavo_device resta → il tablet torna alla lock screen, non al pairing.
 */
export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const response = NextResponse.json(jsonSuccess({ locked: true }, requestId));
  response.cookies.set(getCookieName(), "", getClearCookieOptions());
  return response;
}
