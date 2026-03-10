import { NextResponse } from "next/server";
import { jsonSuccess } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { getCookieName, getClearCookieOptions } from "@/lib/auth";

export async function POST() {
  const requestId = getOrCreateRequestId(undefined);
  const response = NextResponse.json(jsonSuccess({ ok: true }, requestId), { status: 200 });
  response.cookies.set(getCookieName(), "", getClearCookieOptions());
  return response;
}
