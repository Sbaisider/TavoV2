import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireTenantRole } from "@/lib/rbac";
import { LIVE_TABLE_EDIT_ROLES } from "@/lib/session";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as eventExtraTablesService from "@/services/event-extra-tables.service";
import { LIVE_CONTEXT_CODES } from "@/services/events/live-context.service";

const patchBodySchema = z.object({
  name: z.string().min(1).optional(),
  capacity: z.number().int().nonnegative().optional(),
  zone: z.string().trim().optional().nullable(),
  mapCanvasX: z.number().int().optional().nullable(),
  mapCanvasY: z.number().int().optional().nullable(),
  mapCanvasW: z.number().int().optional().nullable(),
  mapCanvasH: z.number().int().optional().nullable(),
  mapCanvasRotation: z.number().int().optional().nullable(),
});

function map409(result: { code: string; message: string }, requestId: string) {
  return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId), { status: 409 });
}

/**
 * PATCH /api/club/[clubSlug]/event-extra-tables/[id]
 * Metadati e/o posizione overlay mappa serata (non altera la piantina standard della sede).
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string; id: string }> }
) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const { clubSlug, id } = await params;
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId),
      { status: 404 }
    );
  }

  const ctx = await requireTenantRole(tenant.id, auth.session, LIVE_TABLE_EDIT_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured(
        "FORBIDDEN",
        "Solo owner, manager o cassa possono aggiornare i tavoli extra",
        requestId
      ),
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("VALIDATION_ERROR", "Corpo JSON non valido", requestId),
      { status: 400 }
    );
  }

  const parsed = patchBodySchema.safeParse(body);
  if (!parsed.success) {
    const flat = parsed.error.flatten();
    const msg =
      Object.values(flat.fieldErrors)
        .flat()
        .join(" ") || "Dati non validi";
    return NextResponse.json(
      jsonErrorStructured("VALIDATION_ERROR", msg, requestId, flat),
      { status: 400 }
    );
  }

  const result = await eventExtraTablesService.patchEventExtraTable(tenant.id, id, parsed.data);
  if (result.ok) {
    return NextResponse.json(jsonSuccess({ table: result.table }, requestId));
  }

  if (result.code === "NOT_FOUND") {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status: 404 }
    );
  }

  if (
    result.code === LIVE_CONTEXT_CODES.EVENT_NOT_OPEN ||
    result.code === LIVE_CONTEXT_CODES.EVENT_CLOSED ||
    result.code === LIVE_CONTEXT_CODES.EVENT_NOT_OPERABLE
  ) {
    return map409(result, requestId);
  }

  return NextResponse.json(
    jsonErrorStructured(result.code, result.message, requestId),
    { status: 400 }
  );
}

/**
 * DELETE /api/club/[clubSlug]/event-extra-tables/[id]
 */
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string; id: string }> }
) {
  const requestId = getOrCreateRequestId(_request.headers);
  const auth = await requireAuth(_request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const { clubSlug, id } = await params;
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId),
      { status: 404 }
    );
  }

  const ctx = await requireTenantRole(tenant.id, auth.session, LIVE_TABLE_EDIT_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured(
        "FORBIDDEN",
        "Solo owner, manager o cassa possono rimuovere i tavoli extra",
        requestId
      ),
      { status: 403 }
    );
  }

  const result = await eventExtraTablesService.deleteEventExtraTable(tenant.id, id);
  if (result.ok) {
    return NextResponse.json(jsonSuccess({ deleted: true }, requestId));
  }

  if (result.code === "NOT_FOUND") {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status: 404 }
    );
  }

  if (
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
