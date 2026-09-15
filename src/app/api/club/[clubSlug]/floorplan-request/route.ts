import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import { getLatestRequestForTenant } from "@/services/floorplan-requests.service";
import type { ClubFloorplanRequestDto } from "@/lib/club-floorplan-request.dto";

type Params = { params: Promise<{ clubSlug: string }> };

function toDto(row: NonNullable<Awaited<ReturnType<typeof getLatestRequestForTenant>>>): ClubFloorplanRequestDto {
  const note =
    row.status === "REJECTED" && row.noteFromAdmin?.trim()
      ? row.noteFromAdmin.trim()
      : undefined;
  return {
    id: row.id,
    status: row.status,
    ...(note ? { note } : {}),
    createdAt: row.createdAt,
  };
}

/**
 * GET /api/club/[clubSlug]/floorplan-request
 * Latest floorplan request for the club, or null. Tenant from slug; any member may read.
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

  const latest = await getLatestRequestForTenant(tenant.id);
  const data: ClubFloorplanRequestDto | null = latest ? toDto(latest) : null;
  return NextResponse.json(jsonSuccess(data, requestId));
}
