import { EVENT_ORDER_SOURCE_UI } from "@/lib/orders/order-source";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { postDraftOrderForSource } from "../post-draft-order";

/**
 * POST /api/club/[clubSlug]/event-orders/from-serata
 * Crea o riusa bozza ordine con fonte Serate → prenotazione (impostata dal server).
 */
export const POST = withTenantRoute<{ clubSlug: string }>({}, async (request, ctx) =>
  postDraftOrderForSource(request, ctx, EVENT_ORDER_SOURCE_UI.SERATA_PRENOTAZIONE)
);
