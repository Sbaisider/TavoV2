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
  const allowed = await getTenantsForUser(sess.uid);
  if (!allowed.includes(tenantId)) throw new HttpError(403, "FORBIDDEN", "Tenant non valido");
  const roles = await getRolesForUserTenant(sess.uid, tenantId);
  const token = await createToken({ uid: sess.uid, un: sess.un, tid: tenantId, roles });
  setSessionCookie(token);
  return respond({ tenantSelected: tenantId, roles }, requestId);
});
