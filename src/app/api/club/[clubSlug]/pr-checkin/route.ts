import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership, requireApproverRole } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import { checkinByCode } from "@/services/pr.service";
import { withApiErrorHandling } from "@/lib/api-handler";
import { withIdempotency } from "@/lib/idempotency";

/**
 * POST /api/club/[clubSlug]/pr-checkin  body: { code }
 *
 * Check-in in cassa tramite codice ingresso (digitato o letto dal QR con
 * lettore-tastiera). Solo ruoli approver. Risposta ok include nome/pax/lista
 * per conferma visiva immediata in cassa.
 *
 * Idempotenza (H2): con header `Idempotency-Key` un doppio scan/click dello stesso
 * codice restituisce la prima risposta invece di rieseguire il check-in.
 */
export const POST = withApiErrorHandling(
  "pr-checkin",
  async (request: NextRequest, { params }: { params: Promise<{ clubSlug: string }> }) => {
  const { clubSlug } = await params;
  const requestId = getOrCreateRequestId(request.headers);

  const auth = await requireFreshAuth(request);
  if (!auth.session || auth.session.userId === undefined) {
    return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), {
      status: 401,
    });
  }
  const userId = auth.session.userId;
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId), {
      status: 404,
    });
  }
  const ctx = await requireMembership(tenant.id, auth.session);
  if (!ctx || !requireApproverRole(ctx.membership.role)) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner, admin o manager possono fare check-in", requestId),
      { status: 403 }
    );
  }

  const body = (await request.json().catch(() => null)) as { code?: string } | null;
  const code = body?.code?.trim();
  if (!code) {
    return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "Codice obbligatorio", requestId), {
      status: 400,
    });
  }

  return withIdempotency(
    request,
    { scope: "pr-checkin", tenantId: tenant.id, userId, requestId, bodyForHash: { code } },
    async () => {
      const result = await checkinByCode(userId, tenant.id, code, ctx.membership.scope);
      if (!result.ok) {
        const status =
          result.code === "NOT_FOUND"
            ? 404
            : result.code === "LOCATION_SCOPE_FORBIDDEN"
              ? 403
              : 409;
        return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId), {
          status,
        });
      }
      return NextResponse.json(jsonSuccess({ entry: result.entry }, requestId));
    }
  );
  }
);
