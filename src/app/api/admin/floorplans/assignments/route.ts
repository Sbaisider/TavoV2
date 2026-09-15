import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireAdmin } from "@/lib/admin-guard";
import * as assignmentsService from "@/services/admin-floorplan-assignment.service";

function mapAssignmentErrorToStatus(code: string): number {
  if (code === assignmentsService.ADMIN_ASSIGNMENT_CODES.CLUB_NOT_FOUND) return 404;
  if (
    code === assignmentsService.ADMIN_ASSIGNMENT_CODES.LOCATION_NOT_FOUND ||
    code === assignmentsService.ADMIN_ASSIGNMENT_CODES.LAYOUT_NOT_FOUND
  ) {
    return 404;
  }
  if (code === assignmentsService.ADMIN_ASSIGNMENT_CODES.ASSIGNMENT_FAILED) {
    return 500;
  }
  return 400;
}

/**
 * GET /api/admin/floorplans/assignments?clubSlug=...
 * Returns club list and, when clubSlug is provided, locations + layout assignment snapshot.
 */
export async function GET(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }
  const admin = await requireAdmin(auth.session);
  if (!admin.allowed) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo amministratori piattaforma", requestId),
      { status: 403 }
    );
  }

  const clubSlug = request.nextUrl.searchParams.get("clubSlug")?.trim() ?? "";
  const clubs = await assignmentsService.listClubsWithLocationsAndAssignments();

  if (!clubSlug) {
    return NextResponse.json(jsonSuccess({ clubs, selectedClub: null }, requestId));
  }

  const selected = await assignmentsService.listLocationsForClub(clubSlug);
  if (!selected.ok) {
    return NextResponse.json(
      jsonErrorStructured(selected.code, selected.message, requestId),
      { status: mapAssignmentErrorToStatus(selected.code) }
    );
  }

  return NextResponse.json(
    jsonSuccess({ clubs, selectedClub: selected.snapshot }, requestId)
  );
}

/**
 * POST /api/admin/floorplans/assignments
 * Body: { clubSlug, locationId, layoutId }
 */
export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }
  const admin = await requireAdmin(auth.session);
  if (!admin.allowed) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo amministratori piattaforma", requestId),
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Invalid JSON body", requestId),
      { status: 400 }
    );
  }

  const clubSlug = typeof body.clubSlug === "string" ? body.clubSlug.trim() : "";
  const locationId = typeof body.locationId === "string" ? body.locationId.trim() : "";
  const layoutId = typeof body.layoutId === "string" ? body.layoutId.trim() : "";
  if (!clubSlug || !locationId || !layoutId) {
    return NextResponse.json(
      jsonErrorStructured(
        "BAD_REQUEST",
        "clubSlug, locationId e layoutId sono obbligatori",
        requestId
      ),
      { status: 400 }
    );
  }

  const result = await assignmentsService.assignLayoutToLocation({
    clubSlug,
    locationId,
    layoutId,
  });
  if (!result.ok) {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status: mapAssignmentErrorToStatus(result.code) }
    );
  }

  return NextResponse.json(jsonSuccess(result.assignment, requestId));
}

/**
 * DELETE /api/admin/floorplans/assignments
 * Body: { clubSlug, locationId }
 */
export async function DELETE(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }
  const admin = await requireAdmin(auth.session);
  if (!admin.allowed) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo amministratori piattaforma", requestId),
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Invalid JSON body", requestId),
      { status: 400 }
    );
  }

  const clubSlug = typeof body.clubSlug === "string" ? body.clubSlug.trim() : "";
  const locationId = typeof body.locationId === "string" ? body.locationId.trim() : "";
  const floorplanId = typeof body.floorplanId === "string" ? body.floorplanId.trim() : "";
  if (!clubSlug || !locationId || !floorplanId) {
    return NextResponse.json(
      jsonErrorStructured(
        "BAD_REQUEST",
        "clubSlug, locationId e floorplanId sono obbligatori",
        requestId
      ),
      { status: 400 }
    );
  }

  const result = await assignmentsService.unassignLayoutFromLocation({
    clubSlug,
    locationId,
    floorplanId,
  });
  if (!result.ok) {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status: mapAssignmentErrorToStatus(result.code) }
    );
  }

  return NextResponse.json(jsonSuccess(result.assignment, requestId));
}
