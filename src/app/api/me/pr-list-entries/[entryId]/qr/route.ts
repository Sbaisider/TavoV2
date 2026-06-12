import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { db } from "@/db";
import { prListEntries } from "@/db/schema";
import { eq } from "drizzle-orm";
import { ensureCheckinCode } from "@/services/pr.service";

/**
 * GET /api/me/pr-list-entries/[entryId]/qr
 *
 * Codice ingresso + QR (data URL PNG) per un'entry dell'utente loggato.
 * Solo per entry proprie con status APPROVED o CHECKED_IN. Il codice viene
 * generato lazy se l'entry è stata approvata prima della migration 0053.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ entryId: string }> }
) {
  const { entryId } = await params;
  const requestId = getOrCreateRequestId(request.headers);

  const auth = await requireAuth(request);
  if (!auth.session || auth.session.userId === undefined) {
    return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), {
      status: 401,
    });
  }

  const entry = await db.query.prListEntries.findFirst({
    where: eq(prListEntries.id, entryId),
    columns: { id: true, userId: true, status: true },
  });
  if (!entry || entry.userId !== auth.session.userId) {
    return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Iscrizione non trovata", requestId), {
      status: 404,
    });
  }
  if (entry.status !== "APPROVED" && entry.status !== "CHECKED_IN") {
    return NextResponse.json(
      jsonErrorStructured("NOT_APPROVED", "Il QR è disponibile solo per iscrizioni approvate", requestId),
      { status: 409 }
    );
  }

  const code = await ensureCheckinCode(entry.id);
  if (!code) {
    return NextResponse.json(
      jsonErrorStructured("INTERNAL", "Generazione codice fallita, riprova", requestId),
      { status: 500 }
    );
  }

  const qrDataUrl = await QRCode.toDataURL(code, {
    errorCorrectionLevel: "M",
    margin: 1,
    scale: 6,
  });
  return NextResponse.json(
    jsonSuccess({ code, qrDataUrl, status: entry.status }, requestId)
  );
}
