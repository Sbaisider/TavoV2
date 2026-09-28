import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { checkinByCode } from "@/services/pr.service";
import { withIdempotency } from "@/lib/idempotency";

/**
 * POST /api/club/[clubSlug]/pr-checkin  body: { code }
 *
 * Check-in in cassa tramite codice ingresso (digitato o letto dal QR con
 * lettore-tastiera). Solo ruoli approver. Risposta ok include nome/pax/lista
 * per conferma visiva immediata in cassa.
 *
 * Idempotenza (H2): con header `Idempotency-Key` un doppio scan/click dello stesso
 * codice restituisce la prima risposta invece di rieseguire il check-in.
 */
export const POST = withTenantRoute<{ clubSlug: string }>(
  {
    approver: true,
    roleMessage: "Solo owner, admin o manager possono fare check-in",
  },
  async (request, ctx) => {
    const body = (await request.json().catch(() => null)) as { code?: string } | null;
    const code = body?.code?.trim();
    if (!code) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "Codice obbligatorio", ctx.requestId),
        { status: 400 }
      );
    }

    // withIdempotency resta nell'handler (non l'opzione del wrapper): la chiave
    // porta bodyForHash ({ code }) e la validazione gira a ogni chiamata.
    return withIdempotency(
      request,
      {
        scope: "pr-checkin",
        tenantId: ctx.tenant.id,
        userId: ctx.userId,
        requestId: ctx.requestId,
        bodyForHash: { code },
      },
      async () => {
        const result = await checkinByCode(ctx.userId, ctx.tenant.id, code, ctx.membership.scope);
        if (!result.ok) {
          const status =
            result.code === "NOT_FOUND"
              ? 404
              : result.code === "LOCATION_SCOPE_FORBIDDEN"
                ? 403
                : 409;
          return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), {
            status,
          });
        }
        return NextResponse.json(jsonSuccess({ entry: result.entry }, ctx.requestId));
      }
    );
  }
);
