import { NextRequest, NextResponse } from "next/server";
import { jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { reportError } from "@/lib/error-reporter";

/**
 * Wrapper per route handler API (H6).
 *
 * Cattura qualunque eccezione non gestita, la inoltra al sink errori
 * (src/lib/error-reporter.ts) e restituisce un 500 nel formato standard
 * { ok:false, error, requestId } invece di una stack trace grezza di Next.
 *
 * Uso:
 *   export const POST = withApiErrorHandling("event-orders.walkin", async (request, { params }) => { ... });
 */

type RouteHandler<C> = (request: NextRequest, context: C) => Promise<NextResponse> | NextResponse;

export function withApiErrorHandling<C>(route: string, handler: RouteHandler<C>): RouteHandler<C> {
  return async (request: NextRequest, context: C): Promise<NextResponse> => {
    const requestId = getOrCreateRequestId(request.headers);
    try {
      return await handler(request, context);
    } catch (err) {
      await reportError(err, { requestId, route, method: request.method });
      return NextResponse.json(
        jsonErrorStructured("INTERNAL", "Errore interno del server", requestId),
        { status: 500 }
      );
    }
  };
}
