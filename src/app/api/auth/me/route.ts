import { withHandler } from "../../utils/withHandler";
import { respond, HttpError } from "../../utils/errors";
import { readSession } from "@/lib/auth";
export const GET = withHandler(async (_req, { requestId }) => {
  const sess = await readSession();
  if (!sess) throw new HttpError(401, "UNAUTHENTICATED", "Non autenticato");
  return respond({ session: sess }, requestId);
});
