import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireAdmin } from "@/lib/admin-guard";
import * as floorplanRequestsRepo from "@/repos/floorplan-requests.repo";
import * as floorplanTemplatesRepo from "@/repos/floorplan-templates.repo";
import * as globalFloorplanLayoutsRepo from "@/repos/global-floorplan-layouts.repo";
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
  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }
  const admin = await requireAdmin(auth.session);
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

  // Indica se assignedTemplateId punta al binario nuovo (global layout) o al legacy (template).
  // Serve per evitare di scrivere un id di layout in colonne con FK verso floorplan_templates.
  let assignedKind: "layout" | "template" | null = null;
  // Pre-fetch e validazioni FUORI transazione (async). Dentro la transaction
  // facciamo solo writes sincroni via sqliteDb così, se qualcosa fallisce,
  // niente orfani: l'intera operazione viene rolled-back atomicamente.
  let preparedApproval: {
    floorplanId: string;
    locId: string;
    sourceName: string;
    sourceW: number;
    sourceH: number;
    sourceTemplateId: string | null;
    objects: ReturnType<typeof documentToFloorplanObjects>;
  } | null = null;

  if (status === "APPROVED" && assignedTemplateId) {
    // Risolve la piantina come global layout (binario A) con fallback ai vecchi floorplan_templates
    // per backward compat con eventuali richieste storiche.
    const layout = await globalFloorplanLayoutsRepo.getById(assignedTemplateId);
    const template = layout ? null : await floorplanTemplatesRepo.getById(assignedTemplateId);
    if (!layout && !template) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "Piantina non trovata", requestId),
        { status: 400 }
      );
    }
    assignedKind = layout ? "layout" : "template";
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
    const docJson = layout ? layout.data : template!.documentJson;
    const sourceName = layout ? layout.name : template!.name;
    const doc = parseDocumentJson(docJson);
    preparedApproval = {
      floorplanId: crypto.randomUUID(),
      locId,
      sourceName,
      sourceW: doc.canvas?.w ?? (template?.canvasW ?? 1920),
      sourceH: doc.canvas?.h ?? (template?.canvasH ?? 1080),
      // ATTENZIONE: floorplans.source_template_id ha FK verso floorplan_templates.id.
      // Per i global layout (binario A) deve restare NULL.
      sourceTemplateId: layout ? null : assignedTemplateId,
      objects: documentToFloorplanObjects(doc),
    };
  }

  // ATTENZIONE: floorplan_requests.assigned_template_id ha una FK verso floorplan_templates.id.
  // Per i nuovi global_floorplan_layouts NON possiamo scrivere il loro id qui o la FK fallisce.
  // Lasciamo null in quel caso — la fonte di verità del "cosa è stato creato" è createdFloorplanId.
  const persistedAssignedTemplateId =
    assignedKind === "template" ? assignedTemplateId : null;

  let createdFloorplanId: string | null = null;

  try {
    const runTx = sqliteDb.transaction(() => {
      if (preparedApproval) {
        const p = preparedApproval;
        sqliteDb
          .prepare(
            `INSERT INTO floorplans (
              id, tenant_id, location_id, source_template_id, name, version,
              width, height, background_image, is_active, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, '1', ?, ?, NULL, 1, ?, ?)`
          )
          .run(
            p.floorplanId,
            req.tenantId,
            p.locId,
            p.sourceTemplateId,
            p.sourceName,
            p.sourceW,
            p.sourceH,
            now,
            now
          );

        if (p.objects.length > 0) {
          const insObj = sqliteDb.prepare(
            `INSERT INTO floorplan_objects (
              id, tenant_id, floorplan_id, type, is_locked, x, y, width, height,
              rotation, label, meta_json, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          );
          for (const o of p.objects) {
            insObj.run(
              o.id,
              req.tenantId,
              p.floorplanId,
              o.type,
              o.isLocked ? 1 : 0,
              o.x,
              o.y,
              o.width,
              o.height,
              o.rotation,
              o.label,
              o.metaJson,
              now,
              now
            );
          }
        }
        createdFloorplanId = p.floorplanId;
      }

      sqliteDb
        .prepare(
          `UPDATE floorplan_requests
             SET status = ?,
                 reviewed_at = ?,
                 reviewed_by_user_id = ?,
                 note_from_admin = ?,
                 assigned_template_id = ?,
                 created_floorplan_id = ?
           WHERE id = ?`
        )
        .run(
          status,
          now,
          auth.session.uid,
          noteFromAdmin,
          persistedAssignedTemplateId,
          createdFloorplanId,
          id
        );
    });

    runTx();
  } catch (err) {
    console.error("[admin/floorplan-requests] approval transaction failed:", err);
    return NextResponse.json(
      jsonErrorStructured(
        "INTERNAL",
        "Impossibile aggiornare la richiesta. Riprova.",
        requestId
      ),
      { status: 500 }
    );
  }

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
