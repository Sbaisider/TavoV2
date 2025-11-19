export class HttpError extends Error {
  status: number; code: string;
  constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
}
export const respond = (data: unknown, requestId: string) => Response.json({ ok: true, data, requestId });
export const fail = (e: unknown, requestId: string) => {
  const err = e instanceof HttpError ? e : new HttpError(500, "INTERNAL", "Errore interno");
  return Response.json({ ok: false, error: { code: err.code, message: err.message }, requestId }, { status: err.status });
};
