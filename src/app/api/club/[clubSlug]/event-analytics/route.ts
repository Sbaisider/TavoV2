import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as eventsRepo from "@/repos/events.repo";
import { getEventAnalytics } from "@/services/event-analytics.service";

/**
 * GET /api/club/[clubSlug]/event-analytics?eventId=...
 *
 * Analytics aggregate di una singola serata (prenotazioni, ordini, top
 * prodotti, breakdown zone). Lettura aperta a qualsiasi membro del tenant,
 * come i warehouse-reports.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const { clubSlug } = await params;
  const requestId = getOrCreateRequestId(request.headers);

  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId),
      { status: 404 }
    );
  }

  const ctx = await requireMembership(tenant.id, auth.session);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Accesso al club negato", requestId),
      { status: 403 }
    );
  }

  const eventId = request.nextUrl.searchParams.get("eventId");
  if (!eventId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Parametro eventId obbligatorio", requestId),
      { status: 400 }
    );
  }
  const event = await eventsRepo.getById(eventId);
  if (!event || event.tenantId !== tenant.id) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Serata non trovata", requestId),
      { status: 404 }
    );
  }

  const analytics = await getEventAnalytics(tenant.id, eventId);
  return NextResponse.json(jsonSuccess({ event: { id: event.id, name: event.name, status: event.status }, analytics }, requestId));
}
