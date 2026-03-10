import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { getClubBySlug } from "@/services/public.service";

type Params = { params: Promise<{ slug: string }> };

/**
 * GET /api/public/clubs/[slug]
 * Public, no auth. Returns club detail + active PR lists.
 */
export async function GET(request: NextRequest, { params }: Params) {
  const requestId = getOrCreateRequestId(request.headers);
  const { slug } = await params;
  if (!slug) {
    return NextResponse.json(
      jsonErrorStructured("VALIDATION_ERROR", "Slug is required", requestId),
      { status: 400 }
    );
  }
  const result = await getClubBySlug(slug);
  if (!result) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Club not found or not published", requestId),
      { status: 404 }
    );
  }
  return NextResponse.json(jsonSuccess(result, requestId));
}
