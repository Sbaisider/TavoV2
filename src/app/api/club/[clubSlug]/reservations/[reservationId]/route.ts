import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireTenantRole } from "@/lib/rbac";
import { RESERVATION_CREATE_ROLES } from "@/lib/session";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as reservationsService from "@/services/reservations.service";
import {
  UPDATE_RESERVATION_PATCH_DETAIL_KEYS,
  type PaxPaymentMethod,
  type UpdateReservationPatchDetailKey,
  type UpdateReservationPayload,
} from "@/services/reservations.service";
import { LIVE_CONTEXT_CODES } from "@/services/events/live-context.service";
import {
  VENUE_TABLE_LOCATION_MISMATCH_CODE,
  VENUE_TABLE_ALREADY_HELD_CODE,
} from "@/services/club-tables-audit.service";
import {
  RESERVATION_NOT_OPERABLE_CODE,
  RESERVATION_STATUS_TRANSITION_INVALID_CODE,
} from "@/services/reservation-status-machine";
import {
  RESERVATION_EXPECTED_UPDATED_AT_REQUIRED_CODE,
  RESERVATION_STALE_WRITE_CODE,
} from "@/lib/optimistic-write-codes";

const patchStatusSchema = z
  .object({
    status: z.enum(["RESERVED", "SEATED", "CANCELLED"]),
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

function mapUpdateErrorToResponse(
  result: { ok: false; code: string; message: string; currentUpdatedAt?: string },
  requestId: string
) {
  const { code, message } = result;
  if (code === RESERVATION_STALE_WRITE_CODE) {
    return NextResponse.json(
      jsonErrorStructured(code, message, requestId, {
        currentUpdatedAt: result.currentUpdatedAt ?? "",
      }),
      { status: 409 }
    );
  }
  if (code === RESERVATION_EXPECTED_UPDATED_AT_REQUIRED_CODE) {
    return NextResponse.json(jsonErrorStructured(code, message, requestId), { status: 400 });
  }
  if (code === reservationsService.RESERVATION_NOT_FOUND_CODE) {
    return NextResponse.json(jsonErrorStructured(code, message, requestId), { status: 404 });
  }
  if (code === "BAD_REQUEST") {
    return NextResponse.json(jsonErrorStructured(code, message, requestId), { status: 400 });
  }
  if (code === "VENUE_TABLE_NOT_FOUND" || code === "EVENT_NOT_FOUND") {
    return NextResponse.json(jsonErrorStructured(code, message, requestId), { status: 404 });
  }
  if (
    code === LIVE_CONTEXT_CODES.NO_ACTIVE_EVENT ||
    code === LIVE_CONTEXT_CODES.EVENT_NOT_OPEN ||
    code === LIVE_CONTEXT_CODES.EVENT_CLOSED ||
    code === LIVE_CONTEXT_CODES.EVENT_NOT_OPERABLE
  ) {
    return NextResponse.json(jsonErrorStructured(code, message, requestId), { status: 409 });
  }
  if (code === LIVE_CONTEXT_CODES.EVENT_NOT_FOUND) {
    return NextResponse.json(jsonErrorStructured(code, message, requestId), { status: 404 });
  }
  if (code === VENUE_TABLE_ALREADY_HELD_CODE || code === VENUE_TABLE_LOCATION_MISMATCH_CODE) {
    return NextResponse.json(jsonErrorStructured(code, message, requestId), { status: 409 });
  }
  if (code === RESERVATION_NOT_OPERABLE_CODE) {
    return NextResponse.json(jsonErrorStructured(code, message, requestId), { status: 409 });
  }
  return NextResponse.json(jsonErrorStructured(code, message, requestId), { status: 400 });
}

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
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const { clubSlug, reservationId } = await params;
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId),
      { status: 404 }
    );
  }

  const ctx = await requireTenantRole(tenant.id, auth.session, RESERVATION_CREATE_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner o manager possono aggiornare prenotazioni", requestId),
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Invalid JSON body", requestId),
      { status: 400 }
    );
  }

  const statusParsed = patchStatusSchema.safeParse(body);
  if (statusParsed.success) {
    const result = await reservationsService.transitionReservationStatus(
      tenant.id,
      reservationId,
      statusParsed.data.status,
      statusParsed.data.expectedUpdatedAt
    );

    if (result.ok) {
      return NextResponse.json(jsonSuccess(result.reservation, requestId));
    }

    if (result.code === reservationsService.RESERVATION_NOT_FOUND_CODE) {
      return NextResponse.json(
        jsonErrorStructured(result.code, result.message, requestId),
        { status: 404 }
      );
    }

    if (
      result.code === LIVE_CONTEXT_CODES.NO_ACTIVE_EVENT ||
      result.code === LIVE_CONTEXT_CODES.EVENT_NOT_OPEN ||
      result.code === LIVE_CONTEXT_CODES.EVENT_CLOSED ||
      result.code === LIVE_CONTEXT_CODES.EVENT_NOT_OPERABLE
    ) {
      return NextResponse.json(
        jsonErrorStructured(result.code, result.message, requestId),
        { status: 409 }
      );
    }

    if (result.code === LIVE_CONTEXT_CODES.EVENT_NOT_FOUND) {
      return NextResponse.json(
        jsonErrorStructured(result.code, result.message, requestId),
        { status: 404 }
      );
    }

    if (result.code === RESERVATION_STATUS_TRANSITION_INVALID_CODE) {
      return NextResponse.json(
        jsonErrorStructured(result.code, result.message, requestId),
        { status: 400 }
      );
    }

    if (result.code === RESERVATION_NOT_OPERABLE_CODE) {
      return NextResponse.json(
        jsonErrorStructured(result.code, result.message, requestId),
        { status: 409 }
      );
    }

    if (result.code === VENUE_TABLE_ALREADY_HELD_CODE) {
      return NextResponse.json(
        jsonErrorStructured(result.code, result.message, requestId),
        { status: 409 }
      );
    }

    if (result.code === VENUE_TABLE_LOCATION_MISMATCH_CODE) {
      return NextResponse.json(
        jsonErrorStructured(result.code, result.message, requestId),
        { status: 409 }
      );
    }

    return mapUpdateErrorToResponse(result, requestId);
  }

  const detailsParsed = patchDetailsSchema.safeParse(body);
  if (!detailsParsed.success) {
    return NextResponse.json(
      jsonErrorStructured(
        "BAD_REQUEST",
        "Body non valido: usa { status, expectedUpdatedAt } oppure { venueTableId, expectedUpdatedAt, ... }",
        requestId
      ),
      { status: 400 }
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
    return NextResponse.json(jsonSuccess(result.reservation, requestId));
  }

  return mapUpdateErrorToResponse(result, requestId);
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
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const { clubSlug, reservationId } = await params;
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId),
      { status: 404 }
    );
  }

  const ctx = await requireTenantRole(tenant.id, auth.session, RESERVATION_CREATE_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner o manager possono eliminare prenotazioni", requestId),
      { status: 403 }
    );
  }

  const result = await reservationsService.deleteReservation(tenant.id, reservationId);
  if (result.ok) {
    return NextResponse.json(jsonSuccess({ deleted: true }, requestId));
  }

  if (result.code === reservationsService.RESERVATION_NOT_FOUND_CODE) {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status: 404 }
    );
  }

  if (
    result.code === LIVE_CONTEXT_CODES.NO_ACTIVE_EVENT ||
    result.code === LIVE_CONTEXT_CODES.EVENT_NOT_OPEN ||
    result.code === LIVE_CONTEXT_CODES.EVENT_CLOSED ||
    result.code === LIVE_CONTEXT_CODES.EVENT_NOT_OPERABLE
  ) {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status: 409 }
    );
  }

  return NextResponse.json(
    jsonErrorStructured(result.code, result.message, requestId),
    { status: 400 }
  );
}
