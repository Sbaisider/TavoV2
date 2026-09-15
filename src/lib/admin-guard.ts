/**
 * Guard di piattaforma (node-only). L'accesso all'area admin dipende SOLO dalla
 * claim `pa` del JWT, emessa al login se l'utente è in platform_admins, e qui
 * ricontrollata sul DB a ogni richiesta (revoca immediata). Mai basarsi sul
 * ruolo di tenant: `admin` è anche un ruolo assegnabile dentro un club.
 *
 * Vive fuori da src/lib/auth.ts perché quel modulo è importato dal middleware
 * (runtime edge) e non può trascinarsi dietro il driver del database.
 */
import { redirect } from "next/navigation";
import * as platformAdminsRepo from "@/repos/platformAdmins.repo";
import { requireFreshSession } from "./auth-guards";
import type { SessionPayload } from "./session";

/**
 * Require platform admin session in server components/layouts.
 * Redirects to /accedi if unauthenticated or revoked, to /app if not platform
 * admin. La sessione è "fresca": tokens_valid_after e disabledAt valgono anche
 * qui (G-05), non solo sulle API club. Use in /app/admin layout.
 */
export async function requireAdminSession(): Promise<SessionPayload> {
  const session = await requireFreshSession();
  if (session.pa !== true) redirect("/app");
  const stillAdmin = await platformAdminsRepo.isPlatformAdmin(session.uid);
  if (!stillAdmin) redirect("/app");
  return session;
}

/**
 * Require platform admin. Use after requireAuth.
 * Returns 403 if the session lacks the `pa` claim or the user is no longer
 * in platform_admins.
 */
export async function requireAdmin(
  session: SessionPayload
): Promise<{ allowed: true } | { allowed: false; status: 403 }> {
  if (session.pa !== true) return { allowed: false, status: 403 };
  const stillAdmin = await platformAdminsRepo.isPlatformAdmin(session.uid);
  if (!stillAdmin) return { allowed: false, status: 403 };
  return { allowed: true };
}
