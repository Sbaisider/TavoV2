import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { FINANCE_READ_ROLES } from "@/lib/session";
import * as clubTablesSummaryService from "@/services/club-tables-summary.service";

/**
 * GET /api/club/[clubSlug]/tables/summary
 * Club-side operational summary for /tavoli (open event, location, layout assignment, table count).
 * TS-0.1: dati finanziari leggibili solo dai ruoli in FINANCE_READ_ROLES.
 */
export const GET = withTenantRoute<{ clubSlug: string }>(
  { roles: FINANCE_READ_ROLES, roleMessage: "Accesso non autorizzato" },
  async (request, ctx) => {
    const includeAudit =
      request.nextUrl.searchParams.get("audit") === "1" ||
      request.nextUrl.searchParams.get("audit") === "true";

    const result = await clubTablesSummaryService.getOpenTablesSummaryForClub(ctx.tenant.slug, {
      includeAudit,
    });
    if (!result.ok) {
      return NextResponse.json(jsonErrorStructured("NOT_FOUND", result.message, ctx.requestId), {
        status: 404,
      });
    }

    return NextResponse.json(jsonSuccess(result.summary, ctx.requestId));
  }
);
