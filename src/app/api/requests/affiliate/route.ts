import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { createAffiliateRequest } from "@/services/requests.service";

export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session || auth.session.userId === undefined) {
    return NextResponse.json(
      jsonError("Unauthorized", requestId),
      { status: 401 }
    );
  }
  const userId = auth.session.userId;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonError("Invalid JSON body", requestId),
      { status: 400 }
    );
  }
  const {
    clubName,
    city,
    address,
    instagram,
    contactPhone,
    noteFromUser,
  } = body as Record<string, unknown>;
  if (!clubName) {
    return NextResponse.json(
      jsonError("clubName is required", requestId),
      { status: 400 }
    );
  }
  const result = await createAffiliateRequest(userId, {
    clubName: String(clubName),
    city: city != null ? String(city) : undefined,
    address: address != null ? String(address) : undefined,
    instagram: instagram != null ? String(instagram) : undefined,
    contactPhone: contactPhone != null ? String(contactPhone) : undefined,
    noteFromUser: noteFromUser != null ? String(noteFromUser) : undefined,
  });
  if ("error" in result) {
    return NextResponse.json(
      jsonError(result.error, requestId),
      { status: 400 }
    );
  }
  return NextResponse.json(jsonSuccess({ id: result.id }, requestId));
}
