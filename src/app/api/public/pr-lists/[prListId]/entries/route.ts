import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { createEntry } from "@/services/pr.service";

type Params = { params: Promise<{ prListId: string }> };

export async function POST(request: NextRequest, { params }: Params) {
  const requestId = getOrCreateRequestId(request.headers);
  const { prListId } = await params;
  if (!prListId) {
    return NextResponse.json(
      jsonError("prListId is required", requestId),
      { status: 400 }
    );
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonError("Invalid JSON body", requestId),
      { status: 400 }
    );
  }
  const { pax, userId, guestName } = body as Record<string, unknown>;
  if (pax == null) {
    return NextResponse.json(
      jsonError("pax is required", requestId),
      { status: 400 }
    );
  }
  const result = await createEntry({
    prListId,
    pax: Number(pax),
    userId: userId != null ? String(userId) : undefined,
    guestName: guestName != null ? String(guestName) : undefined,
  });
  if ("error" in result) {
    return NextResponse.json(
      jsonError(result.error, requestId),
      { status: 400 }
    );
  }
  return NextResponse.json(jsonSuccess({ id: result.id }, requestId));
}
