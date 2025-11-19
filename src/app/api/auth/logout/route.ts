import { withHandler } from "../../utils/withHandler";
import { respond } from "../../utils/errors";
import { clearSessionCookie } from "@/lib/auth";
export const POST = withHandler(async (_req, { requestId }) => { clearSessionCookie(); return respond({ done: true }, requestId); });
