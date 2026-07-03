import webpush from "web-push";

/**
 * Trasporto Web Push via VAPID (N5). Le chiavi vivono in env (vedi .env.example):
 *   VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT
 * Senza chiavi configurate il push è semplicemente disattivato: l'app funziona,
 * niente notifiche (stesso spirito del fallback dev del mailer).
 */
const PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY ?? "";
const PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY ?? "";
const SUBJECT = process.env.VAPID_SUBJECT ?? "mailto:noreply@tavo.local";

let configured = false;
function ensureConfigured(): boolean {
  if (configured) return true;
  if (!PUBLIC_KEY || !PRIVATE_KEY) return false;
  webpush.setVapidDetails(SUBJECT, PUBLIC_KEY, PRIVATE_KEY);
  configured = true;
  return true;
}

/** True se le chiavi VAPID sono presenti: gate prima di qualsiasi invio. */
export function pushEnabled(): boolean {
  return Boolean(PUBLIC_KEY && PRIVATE_KEY);
}

export type WebPushTarget = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

/**
 * Invia un payload JSON a una subscription. Rilancia l'errore web-push (che
 * porta `statusCode`): 404/410 = subscription morta, il chiamante la cancella.
 */
export async function sendWebPush(target: WebPushTarget, payload: unknown): Promise<void> {
  if (!ensureConfigured()) throw new Error("VAPID keys not configured");
  await webpush.sendNotification(
    { endpoint: target.endpoint, keys: target.keys },
    JSON.stringify(payload)
  );
}
