import { withHandler } from "../../utils/withHandler";
import { respond, HttpError } from "../../utils/errors";
import { z } from "zod";
import { db } from "@/lib/db";
import { leads } from "@/db/schema";

const Body = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  phone: z.string().optional(),
  message: z.string().min(10)
});

export const POST = withHandler(async (req, { requestId }) => {
  const contentType = req.headers.get("content-type") || "";
  let data: z.infer<typeof Body>;

  if (contentType.includes("application/json")) {
    data = Body.parse(await req.json());
  } else {
    const form = await req.formData();
    data = Body.parse({
      name: form.get("name"),
      email: form.get("email"),
      phone: form.get("phone") || undefined,
      message: form.get("message")
    });
  }

  await db.insert(leads).values(data);
  return respond({ received: true }, requestId);
});
