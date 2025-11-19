// src/app/api/admin/impersona/route.ts
import { withHandler, respond, HttpError } from "../../utils/withHandler";
import { z } from "zod";
import { setSessionCookie } from "@/lib/auth";

const Body = z.object({ tenantId: z.string().uuid() });

export const POST = withHandler(async (req, { requestId, session }) => {
  if (!session?.pa) throw new HttpError(403, "Solo admin di piattaforma");
  const { tenantId } = Body.parse(await req.json());

  await setSessionCookie(
    await (async () => {
      // riscrivi lo stesso token con tid e ruolo admin del tenant
      const payload = { ...session, tid: tenantId, roles: ["admin"] };
      const { createToken } = await import("@/lib/auth");
      return createToken(payload as any);
    })()
  );

  return respond({ ok: true }, requestId);
});
