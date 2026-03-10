import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { listClubs } from "@/services/public.service";

/**
 * GET /api/public/clubs?limit=&q=
 * Public, no auth. Returns published clubs with optional limit and search.
 */
export async function GET(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const { searchParams } = new URL(request.url);
  const limitParam = searchParams.get("limit");
  const q = searchParams.get("q") ?? undefined;
  const limit = limitParam ? Math.min(100, Math.max(1, parseInt(limitParam, 10) || 50)) : undefined;
  const clubs = await listClubs({ limit, q });
  return NextResponse.json(jsonSuccess({ clubs }, requestId));
}
