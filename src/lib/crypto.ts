/**
 * Crypto utilities for auth: secure tokens, hashing, encrypted TOTP secret.
 * Uses Node crypto. AUTH_ENC_KEY must be 32 bytes (hex or base64) in production.
 */
import { createHash, randomBytes, createCipheriv, createDecipheriv } from "crypto";

const ALG = "aes-256-gcm";
const IV_LEN = 12;
const TAG_LEN = 16;
const KEY_LEN = 32;

export function generateSecureToken(bytes = 32): string {
  return randomBytes(bytes).toString("hex");
}

export function sha256Hex(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

function getEncKey(): Buffer {
  const raw = process.env.AUTH_ENC_KEY;
  if (!raw || raw.length < 32) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("AUTH_ENC_KEY must be set and at least 32 characters in production.");
    }
    console.warn("[crypto] AUTH_ENC_KEY missing or short; using dev fallback. Do not use in production.");
    return createHash("sha256").update("dev-enc-key-tavo-auth").digest();
  }
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, "hex");
  }
  return createHash("sha256").update(raw).digest();
}

export function encryptPlaintext(plain: string): string {
  const key = getEncKey();
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv(ALG, key, iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, enc]).toString("base64");
}

export function decryptCiphertext(ciphertextB64: string): string {
  const key = getEncKey();
  const buf = Buffer.from(ciphertextB64, "base64");
  if (buf.length < IV_LEN + TAG_LEN) throw new Error("Invalid ciphertext");
  const iv = buf.subarray(0, IV_LEN);
  const tag = buf.subarray(IV_LEN, IV_LEN + TAG_LEN);
  const enc = buf.subarray(IV_LEN + TAG_LEN);
  const decipher = createDecipheriv(ALG, key, iv);
  decipher.setAuthTag(tag);
  return decipher.update(enc) + decipher.final("utf8");
}
