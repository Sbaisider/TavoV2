import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireTenantRole } from "@/lib/rbac";
import { SERATA_OPERATIONAL_ROLES } from "@/lib/session";
import * as eventsRepo from "@/repos/events.repo";
import { deleteEvent, ERROR_CODES } from "@/services/event.service";

const ALLOWED_ROLES = SERATA_OPERATIONAL_ROLES;

type Params = { params: Promise<{ eventId: string }> };

export async function DELETE(request: NextRequest, { params }: Params) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const { eventId } = await params;
  if (!eventId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "eventId is required", requestId),
      { status: 400 }
    );
  }

  const event = await eventsRepo.findById(eventId);
  if (!event) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Event not found", requestId),
      { status: 404 }
    );
  }

  const ctx = await requireTenantRole(event.tenantId, auth.session, ALLOWED_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured(
        "FORBIDDEN",
        "Non autorizzato: solo owner o manager possono eliminare una serata",
        requestId
      ),
      { status: 403 }
    );
  }

  const result = await deleteEvent(eventId, auth.session.uid);

  if (result.ok) {
    return NextResponse.json(jsonSuccess({ ok: true }, requestId));
  }

  switch (result.code) {
    case ERROR_CODES.EVENT_NOT_FOUND:
      return NextResponse.json(
        jsonErrorStructured("NOT_FOUND", result.error, requestId),
        { status: 404 }
      );
    case ERROR_CODES.DELETE_NOT_ALLOWED:
      return NextResponse.json(
        jsonErrorStructured("DELETE_NOT_ALLOWED", result.error, requestId),
        { status: 400 }
      );
    default:
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", result.error, requestId),
        { status: 400 }
      );
  }
}
