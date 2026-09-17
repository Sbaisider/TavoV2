import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import { listSavedViews, createSavedView } from "@/services/analytics-saved-views.service";

/**
 * Viste salvate Analytics (H.8), per-utente.
 *   GET  → elenco delle viste dell'utente per questo club.
 *   POST → crea una vista { name, serataId?, from?, to? }.
 * Ogni membro gestisce solo le proprie viste (nessun gate di ruolo).
 */
async function resolve(request: NextRequest, clubSlug: string, requestId: string) {
  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return { error: NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), { status: 401 }) };
  }
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return { error: NextResponse.json(jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId), { status: 404 }) };
  }
  const ctx = await requireMembership(tenant.id, auth.session);
  if (!ctx) {
    return { error: NextResponse.json(jsonErrorStructured("FORBIDDEN", "Accesso al club negato", requestId), { status: 403 }) };
  }
  return { tenantId: tenant.id, userId: auth.session.uid };
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const { clubSlug } = await params;
  const requestId = getOrCreateRequestId(request.headers);
  const r = await resolve(request, clubSlug, requestId);
  if ("error" in r) return r.error;

  const views = listSavedViews(r.tenantId, r.userId);
  return NextResponse.json(jsonSuccess({ views }, requestId));
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const { clubSlug } = await params;
  const requestId = getOrCreateRequestId(request.headers);
  const r = await resolve(request, clubSlug, requestId);
  if ("error" in r) return r.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "JSON non valido", requestId), { status: 400 });
  }
  const rec = body !== null && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};

  const name = typeof rec.name === "string" ? rec.name.trim() : "";
  if (name.length === 0) {
    return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "Nome vista obbligatorio", requestId), { status: 400 });
  }
  if (name.length > 80) {
    return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "Nome vista troppo lungo (max 80)", requestId), { status: 400 });
  }

  const serataId = typeof rec.serataId === "string" && rec.serataId ? rec.serataId : null;
  const rangeFrom = typeof rec.from === "string" && rec.from ? rec.from : null;
  const rangeTo = typeof rec.to === "string" && rec.to ? rec.to : null;

  if (!serataId && !(rangeFrom && rangeTo)) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Serve una serata o un intervallo (from+to)", requestId),
      { status: 400 }
    );
  }

  const view = createSavedView({ tenantId: r.tenantId, userId: r.userId, name, serataId, rangeFrom, rangeTo });
  return NextResponse.json(jsonSuccess({ view }, requestId));
}
