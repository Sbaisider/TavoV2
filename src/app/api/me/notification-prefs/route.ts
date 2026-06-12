import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { db } from "@/db";
import { userNotificationPrefs } from "@/db/schema";

/**
 * GET/PUT /api/me/notification-prefs — preferenze notifiche dell'utente.
 *
 * Shape: { [categoria]: { email: boolean, push: boolean } }. Le categorie
 * note sono validate; il merge coi default resta nel client (che conosce
 * anche le categorie aggiunte in versioni più nuove).
 */

const channelSchema = z.object({ email: z.boolean(), push: z.boolean() });
const prefsSchema = z.record(z.string().min(1).max(50), channelSchema);

export async function GET(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session || auth.session.userId === undefined) {
    return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), {
      status: 401,
    });
  }

  const row = await db.query.userNotificationPrefs.findFirst({
    where: eq(userNotificationPrefs.userId, auth.session.userId),
  });
  let prefs: unknown = null;
  if (row) {
    try {
      prefs = JSON.parse(row.prefsJson);
    } catch {
      prefs = null;
    }
  }
  return NextResponse.json(jsonSuccess({ prefs }, requestId));
}

export async function PUT(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session || auth.session.userId === undefined) {
    return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), {
      status: 401,
    });
  }
  const userId = auth.session.userId;

  const body = await request.json().catch(() => null);
  const parsed = prefsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Formato preferenze non valido", requestId),
      { status: 400 }
    );
  }
  // Sicurezza email non disattivabile (stessa regola dichiarata in UI).
  const prefs = { ...parsed.data };
  if (prefs.security) prefs.security = { ...prefs.security, email: true };

  const now = new Date().toISOString();
  const json = JSON.stringify(prefs);
  await db
    .insert(userNotificationPrefs)
    .values({ userId, prefsJson: json, updatedAt: now })
    .onConflictDoUpdate({
      target: userNotificationPrefs.userId,
      set: { prefsJson: json, updatedAt: now },
    });

  return NextResponse.json(jsonSuccess({ prefs }, requestId));
}
