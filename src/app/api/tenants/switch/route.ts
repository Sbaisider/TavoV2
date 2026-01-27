import { withHandler } from "../../utils/withHandler";
import { respond, HttpError } from "../../utils/errors";
import { z } from "zod";
import { createToken, readSession, setSessionCookie } from "@/lib/auth";
import { getRolesForUserTenant, getTenantsForUser } from "@/services/auth.service";

const Body = z.object({ tenantId: z.string().uuid() });

export const POST = withHandler(async (req, { requestId }) => {
  const sess = await readSession();
  if (!sess) throw new HttpError(401, "UNAUTHENTICATED", "Non autenticato");
  const { tenantId } = Body.parse(await req.json());
  const allowed = await getTenantsForUser(sess.id);
  if (!allowed.includes(tenantId)) throw new HttpError(403, "FORBIDDEN", "Tenant non valido");
  const roles = await getRolesForUserTenant(sess.id, tenantId);
  const token = await createToken({
    id: sess.id,
    username: sess.username,
    isPlatformAdmin: sess.isPlatformAdmin,
    tid: tenantId,
    roles,
  });
  setSessionCookie(token);
  return respond({ tenantSelected: tenantId, roles }, requestId);
});
