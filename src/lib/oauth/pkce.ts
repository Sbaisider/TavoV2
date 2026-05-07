/**
 * PKCE helpers (RFC 7636). Genera coppia code_verifier / code_challenge S256 +
 * state CSRF random.
 */
import { createHash, randomBytes } from "crypto";

/**
 * Genera un code_verifier conforme RFC 7636 (lunghezza 43-128 char URL-safe base64).
 * Noi usiamo 32 byte di entropia → 43 char dopo base64url, in linea col minimo.
 */
export function generateCodeVerifier(): string {
  return base64UrlEncode(randomBytes(32));
}

/** SHA-256 del verifier, base64url-encoded. */
export function generateCodeChallenge(codeVerifier: string): string {
  return base64UrlEncode(createHash("sha256").update(codeVerifier).digest());
}

/** State CSRF: 32 byte di entropia in hex. */
export function generateState(): string {
  return randomBytes(32).toString("hex");
}

function base64UrlEncode(buf: Buffer): string {
  return buf
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}
