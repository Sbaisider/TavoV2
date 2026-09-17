import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { jsonSuccess } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership } from "@/lib/rbac";
import { guardReservationInScope } from "@/lib/club-scope-guard";
import * as tenantsRepo from "@/repos/tenants.repo";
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

/**
 * PATCH /api/club/[clubSlug]/reservations/[reservationId]
 * - Body `{ status, expectedUpdatedAt }`: transizione stato — `transitionReservationStatus`.
 * - Body con `venueTableId`, `expectedUpdatedAt` e campi prenotazione: `updateReservation` (PATCH non distruttiva + guard ottimistica Task 5.4).
 */
export async function PATCH(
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
  const reservationPerm = canPerformCambusaOperation(CambusaOperation.MANAGE_TABLE_RESERVATIONS, {
    membershipRole: membershipCtx.membership.role as TenantMembershipRole,
    sessionUserId: auth.session.uid,
  });
  if (!reservationPerm.allowed) {
    return nextResponseForAppErrorCode(reservationPerm.code, reservationPerm.message, requestId);
  }

  // SC2: block LIMITED members from acting on reservations outside their location scope.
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

  const statusParsed = patchStatusSchema.safeParse(body);
  if (statusParsed.success) {
    const result = await reservationsService.transitionReservationStatus(
      tenant.id,
      reservationId,
      statusParsed.data.status,
      statusParsed.data.expectedUpdatedAt,
      auth.session.uid
    );

    if (result.ok) {
      publishSerataSync(tenant.id, result.reservation.eventId, ["reservations", "live"]);
      return NextResponse.json(jsonSuccess(result.reservation, requestId));
    }

    return nextResponseForServiceError(result, requestId);
  }

  const detailsParsed = patchDetailsSchema.safeParse(body);
  if (!detailsParsed.success) {
    return nextResponseForAppErrorCode(
      CambusaOrdersErrorCode.BAD_REQUEST,
      "Body non valido: usa { status, expectedUpdatedAt } oppure { venueTableId, expectedUpdatedAt, ... }",
      requestId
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

  const result = await reservationsService.updateReservation(tenant.id, reservationId, {
    venueTableId: d.venueTableId.trim(),
    expectedUpdatedAt: d.expectedUpdatedAt,
    detailKeys,
    details,
  });

  if (result.ok) {
    publishSerataSync(tenant.id, result.reservation.eventId, ["reservations", "live"]);
    return NextResponse.json(jsonSuccess(result.reservation, requestId));
  }

  return nextResponseForServiceError(result, requestId);
}

/**
 * DELETE /api/club/[clubSlug]/reservations/[reservationId]
 * Elimina la prenotazione e riconcilia la riga live del tavolo.
 */
export async function DELETE(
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
  const reservationPerm = canPerformCambusaOperation(CambusaOperation.MANAGE_TABLE_RESERVATIONS, {
    membershipRole: membershipCtx.membership.role as TenantMembershipRole,
    sessionUserId: auth.session.uid,
  });
  if (!reservationPerm.allowed) {
    return nextResponseForAppErrorCode(reservationPerm.code, reservationPerm.message, requestId);
  }

  // SC2: block LIMITED members from acting on reservations outside their location scope.
  const scopeErr = await guardReservationInScope(
    membershipCtx.membership.scope,
    tenant.id,
    reservationId,
    requestId
  );
  if (scopeErr) return scopeErr;

  const result = await reservationsService.deleteReservation(tenant.id, reservationId, auth.session.uid);
  if (result.ok) {
    publishSerataSync(tenant.id, result.eventId, ["reservations", "live"]);
    return NextResponse.json(jsonSuccess({ deleted: true }, requestId));
  }

  return nextResponseForServiceError(result, requestId);
}
