import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { jsonSuccess } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership } from "@/lib/rbac";
import { guardReservationInScope } from "@/lib/club-scope-guard";
import * as tenantsRepo from "@/repos/tenants.repo";
import { markReservationCoverFullyPaid } from "@/services/reservation-payments.service";
import { CambusaOrdersErrorCode } from "@/lib/cambusa/error-codes";
import {
  CambusaOperation,
  canPerformCambusaOperation,
  type TenantMembershipRole,
} from "@/lib/cambusa/permissions";
import {
  nextResponseForAppErrorCode,
  nextResponseForServiceError,
} from "@/lib/cambusa/api-error-response";
import { publishSerataSync } from "@/lib/serata-sync-bus";

const bodySchema = z.object({ expectedUpdatedAt: z.string().min(1) }).strict();

/**
 * POST /api/club/[clubSlug]/reservations/[reservationId]/mark-paid
 *
 * T3 — "Marca pagamento completo": imposta paxPaid=true per tutti i pax del cover.
 * Guard ottimistica via expectedUpdatedAt; richiede serata operabile e prenotazione attiva.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string; reservationId: string }> }
) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return nextResponseForAppErrorCode(
      CambusaOrdersErrorCode.UNAUTHORIZED,
      "Sessione richiesta",
      requestId
    );
  }

  const { clubSlug, reservationId } = await params;
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return nextResponseForAppErrorCode(CambusaOrdersErrorCode.NOT_FOUND, "Club non trovato", requestId);
  }

  const membershipCtx = await requireMembership(tenant.id, auth.session);
  if (!membershipCtx) {
    return nextResponseForAppErrorCode(
      CambusaOrdersErrorCode.FORBIDDEN,
      "Accesso al club negato",
      requestId
    );
  }
  const perm = canPerformCambusaOperation(CambusaOperation.MANAGE_TABLE_RESERVATIONS, {
    membershipRole: membershipCtx.membership.role as TenantMembershipRole,
    sessionUserId: auth.session.uid,
  });
  if (!perm.allowed) {
    return nextResponseForAppErrorCode(perm.code, perm.message, requestId);
  }

  const scopeErr = await guardReservationInScope(
    membershipCtx.membership.scope,
    tenant.id,
    reservationId,
    requestId
  );
  if (scopeErr) return scopeErr;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return nextResponseForAppErrorCode(
      CambusaOrdersErrorCode.INVALID_JSON_BODY,
      "Invalid JSON body",
      requestId
    );
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return nextResponseForAppErrorCode(
      CambusaOrdersErrorCode.BAD_REQUEST,
      "Body non valido: usa { expectedUpdatedAt }",
      requestId
    );
  }

  const result = await markReservationCoverFullyPaid(
    tenant.id,
    reservationId,
    parsed.data.expectedUpdatedAt
  );

  if (result.ok) {
    publishSerataSync(tenant.id, result.reservation.eventId, ["reservations", "live"]);
    return NextResponse.json(jsonSuccess(result.reservation, requestId));
  }

  return nextResponseForServiceError(result, requestId);
}
