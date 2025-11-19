import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";

const COOKIE = "tavo_session";
const SECRET = new TextEncoder().encode(process.env.JWT_SECRET);

export type Session = {
  uid: string;      // user id
  un: string;       // username o email
  tid?: string;     // tenant selezionato
  roles?: string[]; // ruoli nel tenant
  pa?: boolean;     // platform admin
};

export async function createToken(payload: Session) {
  return await new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(SECRET);
}

export async function readSession(): Promise<Session | null> {
  const jar = await cookies();
  const val = jar.get(COOKIE)?.value;
  if (!val) return null;
  try {
    const { payload } = await jwtVerify(val, SECRET);
    return payload as Session;
  } catch {
    return null;
  }
}

export async function setSessionCookie(token: string) {
  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });
}

export async function clearSessionCookie() {
  const jar = await cookies();
  jar.set(COOKIE, "", {
    httpOnly: true,
    maxAge: 0,
    path: "/",
  });
}
