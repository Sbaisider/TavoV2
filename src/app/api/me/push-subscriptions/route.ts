import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import * as pushSubsRepo from "@/repos/push-subscriptions.repo";

/**
 * POST   /api/me/push-subscriptions — salva/aggiorna la PushSubscription del
 *        browser corrente (shape di PushSubscription.toJSON()).
 * DELETE /api/me/push-subscriptions — rimuove la subscription (unsubscribe).
 */

const subscriptionSchema = z.object({
  endpoint: z.string().url().max(2000),
  keys: z.object({
    p256dh: z.string().min(1).max(500),
    auth: z.string().min(1).max(500),
  }),
  // Presente nel toJSON() del browser ma non ci serve.
  expirationTime: z.union([z.number(), z.null()]).optional(),
});

export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session || auth.session.userId === undefined) {
    return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), {
      status: 401,
    });
  }

  const body = await request.json().catch(() => null);
  const parsed = subscriptionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Subscription non valida", requestId),
      { status: 400 }
    );
  }

  pushSubsRepo.upsert({
    userId: auth.session.userId,
    endpoint: parsed.data.endpoint,
    p256dh: parsed.data.keys.p256dh,
    auth: parsed.data.keys.auth,
    userAgent: request.headers.get("user-agent"),
  });

  return NextResponse.json(jsonSuccess({ ok: true }, requestId));
}

const deleteSchema = z.object({ endpoint: z.string().url().max(2000) });

export async function DELETE(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session || auth.session.userId === undefined) {
    return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), {
      status: 401,
    });
  }

  const body = await request.json().catch(() => null);
  const parsed = deleteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Endpoint mancante", requestId),
      { status: 400 }
    );
  }

  pushSubsRepo.deleteByEndpointForUser(parsed.data.endpoint, auth.session.userId);
  return NextResponse.json(jsonSuccess({ ok: true }, requestId));
}
