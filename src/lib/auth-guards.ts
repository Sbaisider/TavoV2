/**
 * Node-only auth guards: applicano la SESSION REVOCATION (users.tokens_valid_after)
 * sopra la verifica JWT pura di lib/auth.ts.
 *
 * IMPORTANTE: NON importare da middleware/edge — usa better-sqlite3 via repo.
 * lib/auth.ts resta edge-safe (solo jose). Questo modulo gira solo su runtime node
 * (route handler con runtime "nodejs" e server component/layout).
 */
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getSessionFromRequest, getSessionFromCookies } from "@/lib/auth";
import type { SessionPayload } from "@/lib/session";
import * as usersRepo from "@/repos/users.repo";
import * as devicesRepo from "@/repos/devices.repo";

/**
 * True se la sessione non è più valida lato server: utente assente/disabilitato,
 * oppure token emesso prima del taglio di revoca (tokens_valid_after).
 *
 * Confronto a granularità di secondo: un token riemesso NELLO STESSO secondo del
 * bump resta valido (così "cambia password" non disconnette la sessione corrente
 * quando la route riemette subito il cookie), mentre i token dei secondi precedenti
 * vengono invalidati.
 */
export async function isSessionRevoked(session: SessionPayload): Promise<boolean> {
  const user = await usersRepo.findById(session.uid);
  if (!user || user.disabledAt) return true;
  const validAfterSec = Math.floor((user.tokensValidAfter ?? 0) / 1000);
  return (session.iat ?? 0) < validAfterSec;
}

/**
 * True se la sessione operatore (via='pin') gira su un dispositivo non più valido:
 * deviceId mancante, device assente o revocato. Revocare un dispositivo stacca così
 * tutti gli operatori che ci hanno sbloccato un turno (enforcement node-side, come
 * tokens_valid_after — l'edge non legge il DB).
 */
export async function isDeviceRevoked(deviceId: string | undefined): Promise<boolean> {
  if (!deviceId) return true;
  const device = await devicesRepo.findById(deviceId);
  if (!device || device.revokedAt != null) return true;
  return false;
}

/** True se la sessione va rifiutata: revoca utente OPPURE (se PIN) device revocato. */
async function isSessionInvalid(session: SessionPayload): Promise<boolean> {
  if (await isSessionRevoked(session)) return true;
  if (session.via === "pin" && (await isDeviceRevoked(session.deviceId))) return true;
  return false;
}

/** API (route handler node): come requireAuth ma rifiuta anche le sessioni revocate. */
export async function requireFreshAuth(
  request: Request
): Promise<{ session: SessionPayload } | { session: null; status: 401 }> {
  const session = await getSessionFromRequest(request);
  if (!session) return { session: null, status: 401 };
  if (await isSessionInvalid(session)) return { session: null, status: 401 };
  return { session };
}

/** Server component/layout: come requireSession ma rifiuta le sessioni revocate. */
export async function requireFreshSession(): Promise<SessionPayload> {
  const cookieStore = await cookies();
  const session = await getSessionFromCookies(cookieStore);
  if (!session) redirect("/accedi");
  if (await isSessionInvalid(session)) redirect("/accedi");
  return session;
}
