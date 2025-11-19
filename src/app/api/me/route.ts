import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { jwtVerify } from "jose";

const SECRET = new TextEncoder().encode(process.env.JWT_SECRET);
const COOKIE = "tavo_session";

export async function GET() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return NextResponse.json({ ok: false }, { status: 401 });

  try {
    const { payload } = await jwtVerify(token, SECRET);
    return NextResponse.json({
      ok: true,
      user: {
        id: payload.sub,
        username: payload.username,
        isPlatformAdmin: payload.isPlatformAdmin === true
      }
    });
  } catch {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
}
