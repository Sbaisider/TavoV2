import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership, requireTenantRole } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as floorplanRequestsRepo from "@/repos/floorplan-requests.repo";
import {
  createRequestForTenant,
  FLOORPLAN_REQUEST_ERROR_CODES,
} from "@/services/floorplan-requests.service";

/** Club roles allowed for floorplan requests (owner/manager only). */
const ALLOWED_ROLES = ["owner", "manager"] as const;

type Params = { params: Promise<{ clubSlug: string }> };

/**
 * GET /api/club/[clubSlug]/floorplan-requests
 * List floorplan requests for the club. Tenant is resolved server-side from clubSlug.
 * Any member of the club can list; no client-supplied tenantId.
 */
export async function GET(request: NextRequest, { params }: Params) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }
  const { clubSlug } = await params;
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId),
      { status: 404 }
    );
  }
  if (tenant.type !== "club") {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Questo spazio non è un club", requestId),
      { status: 403 }
    );
  }
  const ctx = await requireMembership(tenant.id, auth.session);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Accesso non autorizzato a questo club", requestId),
      { status: 403 }
    );
  }
  const list = await floorplanRequestsRepo.listByTenantId(tenant.id);
  return NextResponse.json(jsonSuccess(list, requestId));
}

/**
 * POST /api/club/[clubSlug]/floorplan-requests
 * Create a floorplan request for the club. Tenant is resolved server-side from clubSlug.
 * Body: { locationId?: string, noteFromUser?: string }. No tenantId in body.
 */
export async function POST(request: NextRequest, { params }: Params) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }
  const { clubSlug } = await params;
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId),
      { status: 404 }
    );
  }
  if (tenant.type !== "club") {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Questo spazio non è un club", requestId),
      { status: 403 }
    );
  }
  const ctx = await requireTenantRole(tenant.id, auth.session, ALLOWED_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner o manager possono richiedere una piantina", requestId),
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

  const locationId = typeof body.locationId === "string" ? body.locationId.trim() || null : null;
  const noteFromUser = typeof body.noteFromUser === "string" ? body.noteFromUser.trim() || null : null;

  const result = await createRequestForTenant({
    tenantId: tenant.id,
    requestedByUserId: auth.session.uid,
    locationId,
    noteFromUser,
  });

  if (!result.ok) {
    const status =
      result.code === FLOORPLAN_REQUEST_ERROR_CODES.FLOORPLAN_ALREADY_EXISTS ||
      result.code === FLOORPLAN_REQUEST_ERROR_CODES.FLOORPLAN_REQUEST_ALREADY_PENDING
        ? 409
        : 400;
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status }
    );
  }

  return NextResponse.json(jsonSuccess(result.request, requestId));
}
