import { withHandler } from "../utils/withHandler";
import { respond } from "../utils/errors";
export const GET = withHandler(async (_req, { requestId }) => respond({ status: "up" }, requestId));
