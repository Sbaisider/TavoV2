import { NextRequest, NextResponse } from "next/server";
import { jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as eventsRepo from "@/repos/events.repo";
import { subscribeSerataSync } from "@/lib/serata-sync-bus";

export const dynamic = "force-dynamic";

/** Sotto i 40s di finestra freshness lato client (serata-stream-status.ts). */
const HEARTBEAT_MS = 25_000;

/**
 * GET /api/club/[clubSlug]/serata-stream?eventId=...
 * Stream SSE per la sync realtime multi-client della serata (B.9).
 *
 * Eventi:
 * - `connected`: handshake iniziale `{ eventId }`.
 * - `sync`: `{ eventId, domains, ts }` — una mutazione ha toccato i domini indicati; il client rifà il fetch.
 * - `hb`: heartbeat ogni 25s (il client lo usa per sapere che lo stream è vivo e saltare il polling).
 *
 * Lettura: basta la membership del club (come GET live-tables).
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const { clubSlug } = await params;
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId),
      { status: 404 }
    );
  }

  const ctx = await requireMembership(tenant.id, auth.session);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Accesso non autorizzato", requestId),
      { status: 403 }
    );
  }

  const eventId = (request.nextUrl.searchParams.get("eventId") || "").trim();
  if (!eventId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "eventId è obbligatorio", requestId),
      { status: 400 }
    );
  }

  const event = await eventsRepo.getById(eventId);
  if (!event || event.tenantId !== tenant.id) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Serata non trovata", requestId),
      { status: 404 }
    );
  }

  const encoder = new TextEncoder();
  let unsubscribe: () => void = () => {};
  let heartbeat: ReturnType<typeof setInterval> | null = null;
  let closed = false;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (eventName: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        } catch {
          /* controller già chiuso: la cleanup arriva da abort/cancel */
        }
      };

      const close = () => {
        if (closed) return;
        closed = true;
        if (heartbeat) clearInterval(heartbeat);
        heartbeat = null;
        unsubscribe();
        try {
          controller.close();
        } catch {
          /* già chiuso */
        }
      };

      controller.enqueue(encoder.encode("retry: 3000\n\n"));
      send("connected", { eventId });

      unsubscribe = subscribeSerataSync(tenant.id, eventId, (msg) => send("sync", msg));
      heartbeat = setInterval(() => send("hb", { ts: Date.now() }), HEARTBEAT_MS);

      request.signal.addEventListener("abort", close);
    },
    cancel() {
      closed = true;
      if (heartbeat) clearInterval(heartbeat);
      heartbeat = null;
      unsubscribe();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
