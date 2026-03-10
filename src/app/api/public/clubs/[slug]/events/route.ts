import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { listPublicEventsForClub } from "@/services/public.service";

type Params = { params: Promise<{ slug: string }> };

export async function GET(request: Request, { params }: Params) {
  const requestId = getOrCreateRequestId(request.headers);
  const { slug } = await params;
  if (!slug) {
    return NextResponse.json(
      jsonError("Slug is required", requestId),
      { status: 400 }
    );
  }
  const events = await listPublicEventsForClub(slug);
  if (events === null) {
    return NextResponse.json(
      jsonError("Club not found or not published", requestId),
      { status: 404 }
    );
  }
  return NextResponse.json(jsonSuccess(events, requestId));
}
