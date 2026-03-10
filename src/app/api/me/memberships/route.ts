import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import * as userTenantsRepo from "@/repos/userTenants.repo";
import * as tenantsRepo from "@/repos/tenants.repo";

/**
 * GET /api/me/memberships — logged-in user's tenant memberships.
 */
export async function GET(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }
  const memberships = await userTenantsRepo.findAllByUserId(auth.session.uid);
  const withTenant = await Promise.all(
    memberships.map(async (m) => {
      const tenant = await tenantsRepo.findById(m.tenantId);
      return {
        tenantId: m.tenantId,
        role: m.role,
        tenantName: tenant?.name ?? null,
        tenantSlug: tenant?.slug ?? null,
        tenantType: tenant?.type ?? null,
      };
    })
  );
  return NextResponse.json(jsonSuccess({ memberships: withTenant }, requestId));
}
