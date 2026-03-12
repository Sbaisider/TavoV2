import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireTenantRole } from "@/lib/rbac";
import { SERATA_OPERATIONAL_ROLES } from "@/lib/session";
import * as eventsRepo from "@/repos/events.repo";
import { transitionEventStatus, ERROR_CODES } from "@/services/event.service";
import type { EventStatus } from "@/repos/events.repo";

const ALLOWED_ROLES = SERATA_OPERATIONAL_ROLES;

const VALID_STATUSES: EventStatus[] = ["draft", "scheduled", "open", "closed", "cancelled"];

type Params = { params: Promise<{ eventId: string }> };

export async function POST(request: NextRequest, { params }: Params) {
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
      jsonErrorStructured("FORBIDDEN", "Non autorizzato: solo owner o manager possono cambiare lo stato dell'evento", requestId),
      { status: 403 }
    );
  }

  let body: { status?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Invalid JSON body", requestId),
      { status: 400 }
    );
  }

  const status = body?.status;
  if (typeof status !== "string" || !VALID_STATUSES.includes(status as EventStatus)) {
    return NextResponse.json(
      jsonErrorStructured(
        "BAD_REQUEST",
        "status is required and must be one of: draft, scheduled, open, closed, cancelled",
        requestId
      ),
      { status: 400 }
    );
  }

  const result = await transitionEventStatus(eventId, status as EventStatus, auth.session.uid);

  if (result.ok) {
    return NextResponse.json(jsonSuccess({ ok: true }, requestId));
  }

  switch (result.code) {
    case ERROR_CODES.EVENT_NOT_FOUND:
      return NextResponse.json(
        jsonErrorStructured("NOT_FOUND", result.error, requestId),
        { status: 404 }
      );
    case ERROR_CODES.INVALID_TRANSITION:
      return NextResponse.json(
        jsonErrorStructured("INVALID_TRANSITION", result.error, requestId, result.details),
        { status: 400 }
      );
    case ERROR_CODES.OPEN_EVENT_CONFLICT:
      return NextResponse.json(
        jsonErrorStructured("OPEN_EVENT_CONFLICT", result.error, requestId, result.details),
        { status: 409 }
      );
    default:
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", result.error, requestId),
        { status: 400 }
      );
  }
}
