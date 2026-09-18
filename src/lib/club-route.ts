/**
 * Helper condiviso per le route /api/club/[clubSlug]/* che richiedono un
 * approver (owner/admin/manager) del club. Risolve in un colpo solo:
 * session → tenant (da slug) → membership → gate approver.
 *
 * Ritorna { error } (NextResponse già pronta con lo status corretto) oppure
 * { ctx } con il contesto risolto.
 */
import { NextRequest, NextResponse } from "next/server";
import { jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership, requireApproverRole } from "@/lib/rbac";
import type { ActorLocationScope } from "@/lib/location-scope";
import * as tenantsRepo from "@/repos/tenants.repo";

export type ClubApproverContext = {
  requestId: string;
  userId: string;
  tenant: { id: string; name: string; slug: string };
  membership: { id: string; role: string; tenantId: string; scope: ActorLocationScope };
};

export async function resolveClubApprover(
  request: NextRequest,
  clubSlug: string
): Promise<{ error: NextResponse } | { ctx: ClubApproverContext }> {
  const requestId = getOrCreateRequestId(request.headers);
  // TS-0.1: sessione fresca — applica revoca utente (tokens_valid_after) e device PIN.
  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return {
      error: NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), {
        status: 401,
      }),
    };
  }
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return {
      error: NextResponse.json(jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId), {
        status: 404,
      }),
    };
  }
  const mctx = await requireMembership(tenant.id, auth.session);
  if (!mctx) {
    return {
      error: NextResponse.json(jsonErrorStructured("FORBIDDEN", "Accesso al club negato", requestId), {
        status: 403,
      }),
    };
  }
  if (!requireApproverRole(mctx.membership.role)) {
    return {
      error: NextResponse.json(
        jsonErrorStructured("FORBIDDEN", "Solo owner, admin o manager possono gestire il team", requestId),
        { status: 403 }
      ),
    };
  }
  return {
    ctx: {
      requestId,
      userId: auth.session.uid,
      tenant: { id: tenant.id, name: tenant.name, slug: tenant.slug },
      membership: mctx.membership,
    },
  };
}

/** Mappa i codici di errore dei service di team allo status HTTP. */
export function statusForServiceCode(code: string): number {
  switch (code) {
    case "VALIDATION_ERROR":
    case "BAD_REQUEST":
      return 400;
    case "FORBIDDEN":
      return 403;
    case "NOT_FOUND":
      return 404;
    case "ALREADY_MEMBER":
    case "INVITE_EXISTS":
    case "LAST_OWNER":
    case "LIMIT_REACHED":
      return 409;
    case "MODULE_NOT_ACTIVE":
    case "FEATURE_NOT_INCLUDED":
      return 403;
    case "TENANT_SUSPENDED":
      return 423;
    default:
      return 400;
  }
}
