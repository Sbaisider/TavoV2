import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import {
  getTenantAiSettingsView,
  setExternalConsent,
} from "@/modules/core/ai/tenant-ai-settings.service";

const READ_ROLES = ["owner", "admin", "manager"] as const;

/**
 * GET /api/club/[clubSlug]/ai-settings
 * Stato AI del club: feature di piano, consenso, budget e spesa del mese.
 */
export const GET = withTenantRoute<{ clubSlug: string }>(
  { roles: READ_ROLES, roleMessage: "Solo owner, admin o manager vedono le impostazioni AI" },
  async (_request, ctx) => {
    const view = await getTenantAiSettingsView(ctx.tenant.id);
    return NextResponse.json(jsonSuccess(view, ctx.requestId));
  }
);

/**
 * PATCH /api/club/[clubSlug]/ai-settings
 * Body: { allowExternalConfidential: boolean }
 * Concede o revoca il consenso all'invio di dati confidential a provider
 * esterni (G-07). Decisione legale del titolare: solo owner.
 */
export const PATCH = withTenantRoute<{ clubSlug: string }>(
  { roles: ["owner"], roleMessage: "Solo l'owner può modificare il consenso AI" },
  async (request, ctx) => {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "JSON non valido", ctx.requestId),
        { status: 400 }
      );
    }
    const allow = (body as Record<string, unknown> | null)?.allowExternalConfidential;
    if (typeof allow !== "boolean") {
      return NextResponse.json(
        jsonErrorStructured(
          "BAD_REQUEST",
          "allowExternalConfidential deve essere true o false",
          ctx.requestId
        ),
        { status: 400 }
      );
    }

    await setExternalConsent({ tenantId: ctx.tenant.id, userId: ctx.userId, allow });
    const view = await getTenantAiSettingsView(ctx.tenant.id);
    return NextResponse.json(jsonSuccess(view, ctx.requestId));
  }
);
