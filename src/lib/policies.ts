/**
 * Access policies — require verified email for sensitive actions.
 * Use in API routes that must block unverified users (affiliation, join, security settings).
 */
import type { SessionPayload } from "./session";

export type PolicyContext = {
  session: SessionPayload;
  emailVerified: boolean;
};

/**
 * Returns true if the user has verified their email.
 * Use after loading user/me to gate sensitive endpoints.
 */
export function requireVerifiedEmail(ctx: PolicyContext): { allowed: true } | { allowed: false; reason: string } {
  if (ctx.emailVerified) return { allowed: true };
  return {
    allowed: false,
    reason: "Verifica il tuo indirizzo email per sbloccare questa funzione.",
  };
}
