import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireTenantRole } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as tableRequestsService from "@/services/table-requests.service";

/** Owner, manager, pr, cassa can PATCH. PR can only update own requests and cannot change status. */
const TABLE_REQUEST_PATCH_ROLES = tableRequestsService.TABLE_REQUEST_VIEW_ROLES;

type Params = { params: Promise<{ clubSlug: string; id: string }> };

/**
 * PATCH /api/club/[clubSlug]/table-requests/[id]
 * Update status/notes/PR name/expectedArrival. Operational status only by owner/manager/cassa during active event.
 */
export async function PATCH(request: NextRequest, { params }: Params) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const { clubSlug, id } = await params;
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId),
      { status: 404 }
    );
  }

  const ctx = await requireTenantRole(tenant.id, auth.session, TABLE_REQUEST_PATCH_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured(
        "FORBIDDEN",
        "Solo owner, manager, PR o cassa possono modificare le richieste tavolo",
        requestId
      ),
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Corpo JSON non valido", requestId),
      { status: 400 }
    );
  }

  const status =
    typeof body.status === "string" &&
    ["PENDING", "CONFIRMED", "ARRIVED", "CANCELLED", "NO_SHOW"].includes(body.status)
      ? (body.status as "PENDING" | "CONFIRMED" | "ARRIVED" | "CANCELLED" | "NO_SHOW")
      : undefined;
  const guestName =
    body.guestName === undefined || body.guestName === null
      ? undefined
      : typeof body.guestName === "string"
        ? body.guestName
        : undefined;
  const peopleCount =
    body.peopleCount === undefined || body.peopleCount === null
      ? undefined
      : Number.isFinite(Number(body.peopleCount))
        ? Number(body.peopleCount)
        : undefined;
  const requestedZone =
    body.requestedZone === undefined || body.requestedZone === null
      ? undefined
      : typeof body.requestedZone === "string"
        ? body.requestedZone
        : undefined;

  const result = await tableRequestsService.updateTableRequest(
    tenant.id,
    id,
    {
      status,
      guestName,
      peopleCount,
      requestedZone,
      notes:
        body.notes === undefined || body.notes === null
          ? undefined
          : typeof body.notes === "string"
            ? body.notes
            : undefined,
      prName:
        body.prName === undefined || body.prName === null
          ? undefined
          : typeof body.prName === "string"
            ? body.prName
            : undefined,
      expectedArrival:
        body.expectedArrival === undefined || body.expectedArrival === null
          ? undefined
          : typeof body.expectedArrival === "string"
            ? body.expectedArrival
            : undefined,
    },
    auth.session.uid,
    ctx.membership.role
  );

  if (!result.ok) {
    const statusCode =
      result.code === tableRequestsService.TABLE_REQUEST_ERROR_CODES.TABLE_REQUEST_NOT_FOUND
        ? 404
        : result.code === tableRequestsService.TABLE_REQUEST_ERROR_CODES.FORBIDDEN
          ? 403
          : result.code === tableRequestsService.TABLE_REQUEST_ERROR_CODES.EVENT_NOT_OPEN
            ? 409
            : 400;
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status: statusCode }
    );
  }

  return NextResponse.json(jsonSuccess(result.request, requestId));
}

