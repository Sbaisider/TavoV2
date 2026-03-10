/**
 * Shared token hashing for email verification (register + verify).
 * MUST be used by both flows so token matching is identical.
 * No trimming; raw string is hashed as UTF-8, digest as hex.
 */
import { createHash } from "crypto";

export function hashToken(raw: string): string {
  return createHash("sha256").update(raw, "utf8").digest("hex");
}
