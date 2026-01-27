// src/app/api/admin/impersona/route.ts
import { withHandler, respond, HttpError } from "../../utils/withHandler";
import { z } from "zod";
import { setSessionCookie } from "@/lib/auth";

const Body = z.object({ tenantId: z.string().uuid() });

export const POST = withHandler(async (req, { requestId, session }) => {
  if (!session?.isPlatformAdmin) throw new HttpError(403, "Solo admin di piattaforma");
  const { tenantId } = Body.parse(await req.json());

  const { createToken } = await import("@/lib/auth");
  const newToken = await createToken({
    id: session.id,
    username: session.username,
    isPlatformAdmin: session.isPlatformAdmin,
    tid: tenantId,
    roles: ["admin"],
  });

  await setSessionCookie(newToken);

  return respond({ ok: true }, requestId);
});
