import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonSuccess } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { guardReservationInScope } from "@/lib/club-scope-guard";
import * as reservationsService from "@/services/reservations.service";
import {
  UPDATE_RESERVATION_PATCH_DETAIL_KEYS,
  type PaxPaymentMethod,
  type UpdateReservationPatchDetailKey,
  type UpdateReservationPayload,
} from "@/services/reservations.service";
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

const patchStatusSchema = z
  .object({
    status: z.enum(["RESERVED", "SEATED", "CANCELLED", "NO_SHOW"]),
    expectedUpdatedAt: z.string().min(1),
  })
  .strict();

const patchDetailsSchema = z.object({
  venueTableId: z.string().min(1),
  expectedUpdatedAt: z.string().min(1),
  guestName: z.string().nullable().optional(),
  pax: z.number().int().min(0).optional(),
  notes: z.string().nullable().optional(),
  prName: z.string().nullable().optional(),
  zone: z.string().nullable().optional(),
  paxPaymentMethods: z.array(z.enum(["carta", "contanti"])).nullable().optional(),
  paxPrices: z.array(z.coerce.number()).nullable().optional(),
  paxPaid: z.array(z.boolean()).nullable().optional(),
});

type RouteParams = { clubSlug: string; reservationId: string };

/**
 * PATCH /api/club/[clubSlug]/reservations/[reservationId]
 * - Body `{ status, expectedUpdatedAt }`: transizione stato — `transitionReservationStatus`.
 * - Body con `venueTableId`, `expectedUpdatedAt` e campi prenotazione: `updateReservation` (PATCH non distruttiva + guard ottimistica Task 5.4).
 *
 * Il permesso resta la policy cambusa MANAGE_TABLE_RESERVATIONS (fino a TS-5.3).
 */
export const PATCH = withTenantRoute<RouteParams>({}, async (request, ctx) => {
  const { reservationId } = ctx.params;

  const reservationPerm = canPerformCambusaOperation(CambusaOperation.MANAGE_TABLE_RESERVATIONS, {
    membershipRole: ctx.membership.role as TenantMembershipRole,
    sessionUserId: ctx.userId,
  });
  if (!reservationPerm.allowed) {
    return nextResponseForAppErrorCode(reservationPerm.code, reservationPerm.message, ctx.requestId);
  }

  // SC2: block LIMITED members from acting on reservations outside their location scope.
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

  const statusParsed = patchStatusSchema.safeParse(body);
  if (statusParsed.success) {
    const result = await reservationsService.transitionReservationStatus(
      ctx.tenant.id,
      reservationId,
      statusParsed.data.status,
      statusParsed.data.expectedUpdatedAt,
      ctx.userId
    );

    if (result.ok) {
      publishSerataSync(ctx.tenant.id, result.reservation.eventId, ["reservations", "live"]);
      return NextResponse.json(jsonSuccess(result.reservation, ctx.requestId));
    }

    return nextResponseForServiceError(result, ctx.requestId);
  }

  const detailsParsed = patchDetailsSchema.safeParse(body);
  if (!detailsParsed.success) {
    return nextResponseForAppErrorCode(
      CambusaOrdersErrorCode.BAD_REQUEST,
      "Body non valido: usa { status, expectedUpdatedAt } oppure { venueTableId, expectedUpdatedAt, ... }",
      ctx.requestId
    );
  }

  const d = detailsParsed.data;

  const detailKeys = new Set<UpdateReservationPatchDetailKey>();
  if (body !== null && typeof body === "object" && !Array.isArray(body)) {
    const raw = body as Record<string, unknown>;
    for (const k of UPDATE_RESERVATION_PATCH_DETAIL_KEYS) {
      if (Object.prototype.hasOwnProperty.call(raw, k)) {
        detailKeys.add(k);
      }
    }
  }

  const details: UpdateReservationPayload["details"] = {};
  if (detailKeys.has("guestName")) details.guestName = d.guestName ?? null;
  if (detailKeys.has("pax")) details.pax = d.pax;
  if (detailKeys.has("notes")) details.notes = d.notes ?? null;
  if (detailKeys.has("prName")) details.prName = d.prName ?? null;
  if (detailKeys.has("zone")) details.zone = d.zone ?? null;
  if (detailKeys.has("paxPaymentMethods")) {
    details.paxPaymentMethods = (d.paxPaymentMethods ?? null) as PaxPaymentMethod[] | null;
  }
  if (detailKeys.has("paxPrices")) {
    details.paxPrices = d.paxPrices ?? null;
  }
  if (detailKeys.has("paxPaid")) {
    details.paxPaid = d.paxPaid ?? null;
  }

  const result = await reservationsService.updateReservation(ctx.tenant.id, reservationId, {
    venueTableId: d.venueTableId.trim(),
    expectedUpdatedAt: d.expectedUpdatedAt,
    detailKeys,
    details,
  });

  if (result.ok) {
    publishSerataSync(ctx.tenant.id, result.reservation.eventId, ["reservations", "live"]);
    return NextResponse.json(jsonSuccess(result.reservation, ctx.requestId));
  }

  return nextResponseForServiceError(result, ctx.requestId);
});

/**
 * DELETE /api/club/[clubSlug]/reservations/[reservationId]
 * Elimina la prenotazione e riconcilia la riga live del tavolo.
 */
export const DELETE = withTenantRoute<RouteParams>({}, async (request, ctx) => {
  const { reservationId } = ctx.params;

  const reservationPerm = canPerformCambusaOperation(CambusaOperation.MANAGE_TABLE_RESERVATIONS, {
    membershipRole: ctx.membership.role as TenantMembershipRole,
    sessionUserId: ctx.userId,
  });
  if (!reservationPerm.allowed) {
    return nextResponseForAppErrorCode(reservationPerm.code, reservationPerm.message, ctx.requestId);
  }

  // SC2: block LIMITED members from acting on reservations outside their location scope.
  const scopeErr = await guardReservationInScope(
    ctx.membership.scope,
    ctx.tenant.id,
    reservationId,
    ctx.requestId
  );
  if (scopeErr) return scopeErr;

  const result = await reservationsService.deleteReservation(ctx.tenant.id, reservationId, ctx.userId);
  if (result.ok) {
    publishSerataSync(ctx.tenant.id, result.eventId, ["reservations", "live"]);
    return NextResponse.json(jsonSuccess({ deleted: true }, ctx.requestId));
  }

  return nextResponseForServiceError(result, ctx.requestId);
});
