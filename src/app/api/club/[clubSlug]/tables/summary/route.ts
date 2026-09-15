import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as clubTablesSummaryService from "@/services/club-tables-summary.service";

type Params = { params: Promise<{ clubSlug: string }> };

/**
 * GET /api/club/[clubSlug]/tables/summary
 * Club-side operational summary for /tavoli (open event, location, layout assignment, table count).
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

  const ctx = await requireMembership(tenant.id, auth.session);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Accesso non autorizzato", requestId),
      { status: 403 }
    );
  }

  const includeAudit =
    request.nextUrl.searchParams.get("audit") === "1" ||
    request.nextUrl.searchParams.get("audit") === "true";

  const result = await clubTablesSummaryService.getOpenTablesSummaryForClub(clubSlug, {
    includeAudit,
  });
  if (!result.ok) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", result.message, requestId),
      { status: 404 }
    );
  }

  return NextResponse.json(jsonSuccess(result.summary, requestId));
}
