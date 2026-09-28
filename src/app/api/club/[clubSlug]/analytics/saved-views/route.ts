import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { listSavedViews, createSavedView } from "@/services/analytics-saved-views.service";

/**
 * Viste salvate Analytics (H.8), per-utente.
 *   GET  → elenco delle viste dell'utente per questo club.
 *   POST → crea una vista { name, serataId?, from?, to? }.
 * Ogni membro gestisce solo le proprie viste (nessun gate di ruolo).
 */
export const GET = withTenantRoute<{ clubSlug: string }>({}, async (_request, ctx) => {
  const views = listSavedViews(ctx.tenant.id, ctx.userId);
  return NextResponse.json(jsonSuccess({ views }, ctx.requestId));
});

export const POST = withTenantRoute<{ clubSlug: string }>({}, async (request, ctx) => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "JSON non valido", ctx.requestId), { status: 400 });
  }
  const rec = body !== null && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};

  const name = typeof rec.name === "string" ? rec.name.trim() : "";
  if (name.length === 0) {
    return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "Nome vista obbligatorio", ctx.requestId), { status: 400 });
  }
  if (name.length > 80) {
    return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "Nome vista troppo lungo (max 80)", ctx.requestId), { status: 400 });
  }

  const serataId = typeof rec.serataId === "string" && rec.serataId ? rec.serataId : null;
  const rangeFrom = typeof rec.from === "string" && rec.from ? rec.from : null;
  const rangeTo = typeof rec.to === "string" && rec.to ? rec.to : null;

  if (!serataId && !(rangeFrom && rangeTo)) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Serve una serata o un intervallo (from+to)", ctx.requestId),
      { status: 400 }
    );
  }

  const view = createSavedView({ tenantId: ctx.tenant.id, userId: ctx.userId, name, serataId, rangeFrom, rangeTo });
  return NextResponse.json(jsonSuccess({ view }, ctx.requestId));
});
