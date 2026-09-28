import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonSuccess } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { guardReservationInScope } from "@/lib/club-scope-guard";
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
 * Permesso: policy cambusa MANAGE_TABLE_RESERVATIONS (fino a TS-5.3).
 */
export const POST = withTenantRoute<{ clubSlug: string; reservationId: string }>(
  {},
  async (request, ctx) => {
    const { reservationId } = ctx.params;

    const perm = canPerformCambusaOperation(CambusaOperation.MANAGE_TABLE_RESERVATIONS, {
      membershipRole: ctx.membership.role as TenantMembershipRole,
      sessionUserId: ctx.userId,
    });
    if (!perm.allowed) {
      return nextResponseForAppErrorCode(perm.code, perm.message, ctx.requestId);
    }

    const scopeErr = await guardReservationInScope(
      ctx.membership.scope,
      ctx.tenant.id,
      reservationId,
      ctx.requestId
    );
    if (scopeErr) return scopeErr;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return nextResponseForAppErrorCode(
        CambusaOrdersErrorCode.INVALID_JSON_BODY,
        "Invalid JSON body",
        ctx.requestId
      );
    }

    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return nextResponseForAppErrorCode(
        CambusaOrdersErrorCode.BAD_REQUEST,
        "Body non valido: usa { expectedUpdatedAt }",
        ctx.requestId
      );
    }

    const result = await markReservationCoverFullyPaid(
      ctx.tenant.id,
      reservationId,
      parsed.data.expectedUpdatedAt
    );

    if (result.ok) {
      publishSerataSync(ctx.tenant.id, result.reservation.eventId, ["reservations", "live"]);
      return NextResponse.json(jsonSuccess(result.reservation, ctx.requestId));
    }

    return nextResponseForServiceError(result, ctx.requestId);
  }
);
