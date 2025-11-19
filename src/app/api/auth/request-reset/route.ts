import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { createEmailToken } from "@/lib/tokens";
import { sendMail } from "@/lib/mail";

const BASE_URL = process.env.APP_BASE_URL || "http://localhost:3000";

export async function POST(req: Request) {
  try {
    const { email } = await req.json();
    if (!email) return NextResponse.json({ ok: true }); // non rivelare

    const [u] = await db.select().from(users).where(eq(users.email, email));
    if (u) {
      const { token } = await createEmailToken(u.id, "reset");
      const link = `${BASE_URL}/console/reset?token=${encodeURIComponent(token)}`;
      await sendMail({
        to: email,
        subject: "Reset password • Tavò",
        html: `<p>Per reimpostare la password clicca il link:</p>
               <p><a href="${link}">${link}</a></p>`,
        text: `Reset password: ${link}`,
      });
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ ok: true });
  }
}
