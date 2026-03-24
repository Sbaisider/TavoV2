import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as floorplanLayoutsService from "@/services/floorplan-layouts.service";

type Params = { params: Promise<{ clubSlug: string }> };

/**
 * GET /api/club/[clubSlug]/floorplan
 * Return the published floorplan layout for the club (tenant resolved from clubSlug).
 * Read-only; any club member can view. Returns 404-style payload when no published layout exists.
 */
export async function GET(request: NextRequest, { params }: Params) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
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

  const ctx = await requireMembership(tenant.id, auth.session);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Accesso non autorizzato", requestId),
      { status: 403 }
    );
  }

  const layout = await floorplanLayoutsService.getPublishedLayoutByTenant(tenant.id);
  if (!layout) {
    return NextResponse.json(
      jsonSuccess(
        { layout: null, message: "Nessuna piantina pubblicata per questo club." },
        requestId
      )
    );
  }
  return NextResponse.json(jsonSuccess({ layout }, requestId));
}
