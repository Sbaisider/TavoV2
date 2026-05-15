import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth, requireAdmin } from "@/lib/auth";
import * as floorplanRequestsRepo from "@/repos/floorplan-requests.repo";
import * as floorplanTemplatesRepo from "@/repos/floorplan-templates.repo";
import * as floorplansRepo from "@/repos/floorplans.repo";
import * as floorplanObjectsRepo from "@/repos/floorplan-objects.repo";
import * as locationsRepo from "@/repos/locations.repo";
import { sqliteDb } from "@/db";
import { parseDocumentJson } from "@/lib/floorPlanDocument";
import { documentToFloorplanObjects } from "@/services/floorplan-assignment.service";
import {
  sendFloorplanRequestApprovedEmail,
  sendFloorplanRequestRejectedEmail,
} from "@/lib/mailer";

type Params = { params: Promise<{ id: string }> };

/**
 * PATCH /api/admin/floorplan-requests/:id
 * Review request: approve (optional assign template → create derived floorplan) or reject.
 * Platform admin only.
 */
export async function PATCH(request: NextRequest, { params }: Params) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }
  const admin = requireAdmin(auth.session);
  if (!admin.allowed) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo amministratori piattaforma", requestId),
      { status: 403 }
    );
  }
  const { id } = await params;
  const req = await floorplanRequestsRepo.getById(id);
  if (!req) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Richiesta non trovata", requestId),
      { status: 404 }
    );
  }
  if (req.status !== "PENDING") {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "La richiesta è già stata esaminata", requestId),
      { status: 400 }
    );
  }
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Invalid JSON body", requestId),
      { status: 400 }
    );
  }
  const status = body.status === "APPROVED" || body.status === "REJECTED" ? body.status : null;
  if (!status) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "status must be APPROVED or REJECTED", requestId),
      { status: 400 }
    );
  }
  const now = new Date().toISOString();
  const noteFromAdmin = typeof body.noteFromAdmin === "string" ? body.noteFromAdmin.trim() || null : null;
  const assignedTemplateId = typeof body.assignedTemplateId === "string" ? body.assignedTemplateId.trim() || null : null;

  let createdFloorplanId: string | null = null;

  if (status === "APPROVED" && assignedTemplateId) {
    const template = await floorplanTemplatesRepo.getById(assignedTemplateId);
    if (!template) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "Template non trovato", requestId),
        { status: 400 }
      );
    }
    const locationIdFromBody = typeof body.locationId === "string" ? body.locationId.trim() || null : null;
    const locationId = req.locationId ?? locationIdFromBody;
    const location = locationId ? await locationsRepo.getById(locationId) : null;
    const locId = location?.id ?? locationId;
    if (!locId) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "La richiesta non ha una sede; specificane una o rifiuta.", requestId),
        { status: 400 }
      );
    }
    if (location && location.tenantId !== req.tenantId) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "La sede non appartiene al club della richiesta", requestId),
        { status: 400 }
      );
    }
    const doc = parseDocumentJson(template.documentJson);
    const objects = documentToFloorplanObjects(doc);
    const floorplanId = crypto.randomUUID();
    await floorplansRepo.create({
      id: floorplanId,
      tenantId: req.tenantId,
      locationId: locId,
      sourceTemplateId: assignedTemplateId,
      name: template.name,
      version: "1",
      width: template.canvasW,
      height: template.canvasH,
      backgroundImage: null,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });
    if (objects.length > 0) {
      await floorplanObjectsRepo.replaceAllForFloorplan(
        floorplanId,
        req.tenantId,
        objects.map((o) => ({
          id: o.id,
          type: o.type,
          x: o.x,
          y: o.y,
          width: o.width,
          height: o.height,
          rotation: o.rotation,
          label: o.label,
          metaJson: o.metaJson,
        }))
      );
    }
    createdFloorplanId = floorplanId;
  }

  await floorplanRequestsRepo.update(id, {
    status,
    reviewedAt: now,
    reviewedByUserId: auth.session.uid,
    noteFromAdmin,
    assignedTemplateId: assignedTemplateId ?? undefined,
    createdFloorplanId: createdFloorplanId ?? undefined,
  });

  const updated = await floorplanRequestsRepo.getById(id);

  // Email "noreply" al richiedente — fire-and-forget, non blocca la response.
  const requesterRow = sqliteDb
    .prepare(`SELECT email, display_name AS displayName FROM users WHERE id = ?`)
    .get(req.requestedByUserId) as { email: string; displayName: string } | undefined;
  const tenantRow = sqliteDb
    .prepare(`SELECT name FROM tenants WHERE id = ?`)
    .get(req.tenantId) as { name: string } | undefined;
  if (requesterRow?.email) {
    if (status === "APPROVED") {
      sendFloorplanRequestApprovedEmail({
        to: requesterRow.email,
        displayName: requesterRow.displayName,
        clubName: tenantRow?.name ?? null,
      }).catch((err) => {
        console.error("[admin/floorplan-requests] approved email failed:", err);
      });
    } else if (status === "REJECTED") {
      sendFloorplanRequestRejectedEmail({
        to: requesterRow.email,
        displayName: requesterRow.displayName,
        clubName: tenantRow?.name ?? null,
        noteFromAdmin,
      }).catch((err) => {
        console.error("[admin/floorplan-requests] rejected email failed:", err);
      });
    }
  } else {
    console.warn("[admin/floorplan-requests] requester email non trovata — email NON inviata", req.requestedByUserId);
  }

  return NextResponse.json(jsonSuccess(updated!, requestId));
}
