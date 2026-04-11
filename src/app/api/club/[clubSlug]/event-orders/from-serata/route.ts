import { NextRequest } from "next/server";
import { EVENT_ORDER_SOURCE_UI } from "@/lib/orders/order-source";
import { postDraftOrderForSource } from "../post-draft-order";

/**
 * POST /api/club/[clubSlug]/event-orders/from-serata
 * Crea o riusa bozza ordine con fonte Serate → prenotazione (impostata dal server).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const { clubSlug } = await params;
  return postDraftOrderForSource(request, clubSlug, EVENT_ORDER_SOURCE_UI.SERATA_PRENOTAZIONE);
}
