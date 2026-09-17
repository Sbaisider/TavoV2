import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireAdmin } from "@/lib/admin-guard";
import * as globalLayoutsRepo from "@/repos/global-floorplan-layouts.repo";
import * as assignmentsRepo from "@/repos/floorplan-assignments.repo";
import type { FloorPlanDocument } from "@/lib/floorPlanDocument";
import { documentToJson, parseDocumentJson } from "@/lib/floorPlanDocument";

async function requirePlatformAdmin(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return {
      requestId,
      denied: NextResponse.json(
        jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
        { status: 401 }
      ),
    };
  }
  const admin = await requireAdmin(auth.session);
  if (!admin.allowed) {
    return {
      requestId,
      denied: NextResponse.json(
        jsonErrorStructured("FORBIDDEN", "Solo amministratori piattaforma", requestId),
        { status: 403 }
      ),
    };
  }
  return { requestId, denied: null as NextResponse<unknown> | null };
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requirePlatformAdmin(request);
  if (guard.denied) return guard.denied;

  const { id } = await context.params;
  const layoutId = id.trim();
  if (!layoutId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Layout id obbligatorio", guard.requestId),
      { status: 400 }
    );
  }

  const row = await globalLayoutsRepo.getById(layoutId);
  if (!row) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Layout globale non trovato", guard.requestId),
      { status: 404 }
    );
  }

  const parsedData = parseDocumentJson(row.data);
  return NextResponse.json(
    jsonSuccess(
      {
        id: row.id,
        name: row.name,
        data: parsedData,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      },
      guard.requestId
    )
  );
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requirePlatformAdmin(request);
  if (guard.denied) return guard.denied;

  const { id } = await context.params;
  const layoutId = id.trim();
  if (!layoutId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Layout id obbligatorio", guard.requestId),
      { status: 400 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Invalid JSON body", guard.requestId),
      { status: 400 }
    );
  }

  const patch: { name?: string; data?: string; updatedAt: string } = {
    updatedAt: new Date().toISOString(),
  };
  if (typeof body.name === "string") {
    const name = body.name.trim();
    if (!name || name.length > 200) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "Nome layout obbligatorio (max 200 caratteri)", guard.requestId),
        { status: 400 }
      );
    }
    patch.name = name;
  }
  if (body.data != null) {
    if (typeof body.data !== "object") {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "data deve essere un oggetto documento", guard.requestId),
        { status: 400 }
      );
    }
    try {
      patch.data = documentToJson(parseDocumentJson(JSON.stringify(body.data as FloorPlanDocument)));
    } catch {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "Documento piantina non valido", guard.requestId),
        { status: 400 }
      );
    }
  }
  if (patch.name == null && patch.data == null) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Fornisci almeno uno tra name o data", guard.requestId),
      { status: 400 }
    );
  }

  const existing = await globalLayoutsRepo.getById(layoutId);
  if (!existing) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Layout globale non trovato", guard.requestId),
      { status: 404 }
    );
  }

  await globalLayoutsRepo.updateById(layoutId, patch);
  return NextResponse.json(jsonSuccess({ id: layoutId, updatedAt: patch.updatedAt }, guard.requestId));
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requirePlatformAdmin(request);
  if (guard.denied) return guard.denied;

  const { id } = await context.params;
  const layoutId = id.trim();
  if (!layoutId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Layout id obbligatorio", guard.requestId),
      { status: 400 }
    );
  }

  const existing = await globalLayoutsRepo.getById(layoutId);
  if (!existing) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Layout globale non trovato", guard.requestId),
      { status: 404 }
    );
  }

  try {
    const activeAssignments = await assignmentsRepo.countActiveByLayoutId(layoutId);
    if (activeAssignments > 0) {
      return NextResponse.json(
        jsonErrorStructured(
          "LAYOUT_IN_USE",
          `Impossibile eliminare: layout assegnato a ${activeAssignments} sede${activeAssignments > 1 ? "i" : ""}.`,
          guard.requestId
        ),
        { status: 409 }
      );
    }
    await globalLayoutsRepo.deleteById(layoutId);
    return NextResponse.json(jsonSuccess({ id: layoutId, deleted: true }, guard.requestId));
  } catch {
    return NextResponse.json(
      jsonErrorStructured("DELETE_FAILED", "Eliminazione layout non riuscita", guard.requestId),
      { status: 500 }
    );
  }
}
