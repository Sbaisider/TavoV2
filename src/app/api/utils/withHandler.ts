// src/app/api/utils/withHandler.ts
import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type Ctx = {
  requestId: string;
  session: Awaited<ReturnType<typeof readSession>>; // Session | null
};

export function respond(data: unknown, requestId?: string, status = 200) {
  return NextResponse.json({ ok: true, data, requestId }, { status });
}

export function withHandler<
  H extends (req: Request, ctx: Ctx) => Promise<Response>
>(handler: H) {
  return async (req: Request) => {
    const requestId =
      req.headers.get("x-request-id") ?? crypto.randomUUID();
    try {
      const session = await readSession();
      return await handler(req, { requestId, session });
    } catch (e: any) {
      if (e instanceof HttpError) {
        return NextResponse.json(
          { ok: false, error: { message: e.message }, requestId },
          { status: e.status }
        );
      }
      console.error("API error", e);
      return NextResponse.json(
        { ok: false, error: { message: "Errore" }, requestId },
        { status: 500 }
      );
    }
  };
}
