import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { sqliteDb } from "@/db";

/**
 * POST /api/me/pr-list-entries — l'utente loggato si iscrive a una lista PR pubblica.
 * Body: { prListId: string, pax?: number }
 *
 * Regole:
 * - Auth richiesta.
 * - La lista PR deve esistere ed avere visibility = 'PUBLIC'.
 * - L'evento collegato deve essere PUBLIC + status in (scheduled, open) + date_end >= now.
 * - Niente doppie iscrizioni attive (REQUESTED|APPROVED|CHECKED_IN) sulla stessa lista.
 * - Entry creata con status = 'REQUESTED' (in attesa di approvazione PR/staff).
 */
export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), { status: 401 });
  }

  let body: { prListId?: string; pax?: number };
  try {
    body = (await request.json()) as { prListId?: string; pax?: number };
  } catch {
    return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "Corpo JSON non valido", requestId), { status: 400 });
  }

  const prListId = typeof body.prListId === "string" ? body.prListId.trim() : "";
  const pax = Math.max(1, Math.min(20, Number.isFinite(body.pax as number) ? Math.floor(body.pax as number) : 1));
  if (!prListId) {
    return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "prListId obbligatorio", requestId), { status: 400 });
  }

  // Validate list + event
  const row = sqliteDb
    .prepare(`
      SELECT
        pl.id         AS prListId,
        pl.tenant_id  AS tenantId,
        pl.event_id   AS eventId,
        pl.visibility AS listVisibility,
        e.visibility  AS eventVisibility,
        e.status      AS eventStatus,
        e.date_end    AS eventDateEnd
      FROM pr_lists pl
      INNER JOIN events e ON e.id = pl.event_id
      WHERE pl.id = ?
      LIMIT 1
    `)
    .get(prListId) as
    | {
        prListId: string;
        tenantId: string;
        eventId: string;
        listVisibility: string;
        eventVisibility: string;
        eventStatus: string;
        eventDateEnd: string;
      }
    | undefined;

  if (!row) {
    return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Lista non trovata", requestId), { status: 404 });
  }
  if (row.listVisibility !== "PUBLIC") {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Questa lista non è pubblica", requestId),
      { status: 403 }
    );
  }
  if (row.eventVisibility !== "PUBLIC" || !["scheduled", "open"].includes(row.eventStatus)) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "L'evento non accetta iscrizioni in questo momento", requestId),
      { status: 403 }
    );
  }
  if (new Date(row.eventDateEnd).getTime() < Date.now()) {
    return NextResponse.json(
      jsonErrorStructured("GONE", "L'evento è già concluso", requestId),
      { status: 410 }
    );
  }

  // Check duplicate (active entry already on this list for this user)
  const existing = sqliteDb
    .prepare(
      `SELECT id, status FROM pr_list_entries
       WHERE pr_list_id = ? AND user_id = ? AND status IN ('REQUESTED','APPROVED','CHECKED_IN')
       LIMIT 1`
    )
    .get(prListId, auth.session.uid) as { id: string; status: string } | undefined;
  if (existing) {
    return NextResponse.json(
      jsonErrorStructured("CONFLICT", "Sei già iscritto a questa lista", requestId),
      { status: 409 }
    );
  }

  // Insert
  const id = randomUUID();
  const ts = new Date().toISOString();
  try {
    sqliteDb
      .prepare(
        `INSERT INTO pr_list_entries (id, tenant_id, event_id, pr_list_id, user_id, guest_name, pax, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, row.tenantId, row.eventId, row.prListId, auth.session.uid, null, pax, "REQUESTED", ts);
  } catch (err) {
    console.error("[pr-list-entries] insert failed:", err);
    return NextResponse.json(jsonErrorStructured("INTERNAL", "Iscrizione non riuscita", requestId), { status: 500 });
  }

  return NextResponse.json(jsonSuccess({ id, status: "REQUESTED" }, requestId));
}
