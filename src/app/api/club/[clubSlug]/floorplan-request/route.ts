import { NextResponse } from "next/server";
import { jsonSuccess } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { getLatestRequestForTenant } from "@/services/floorplan-requests.service";
import type { ClubFloorplanRequestDto } from "@/lib/club-floorplan-request.dto";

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
export const GET = withTenantRoute<{ clubSlug: string }>({}, async (request, ctx) => {
  const latest = await getLatestRequestForTenant(ctx.tenant.id);
  const data: ClubFloorplanRequestDto | null = latest ? toDto(latest) : null;
  return NextResponse.json(jsonSuccess(data, ctx.requestId));
});
