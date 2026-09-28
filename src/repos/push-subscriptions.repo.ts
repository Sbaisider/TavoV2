import "server-only";
import { sqliteDb } from "@/db";
import { randomUUID } from "crypto";

/**
 * Sottoscrizioni Web Push (N2). Una riga per endpoint browser; endpoint UNIQUE
 * così la stessa installazione che ri-sottoscrive aggiorna le chiavi invece di
 * duplicare. Letture/scritture sync su sqliteDb (come notifications.repo).
 */
export type PushSubscriptionRow = {
  id: string;
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string | null;
  createdAt: string;
};

export function upsert(input: {
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string | null;
}): void {
  const ts = new Date().toISOString();
  // Sicurezza: l'UPDATE aggiorna SOLO le chiavi e mai user_id, e la WHERE lo
  // limita all'owner attuale. Così un utente che POSTa l'endpoint di un altro
  // (endpoint = bearer secret del browser) NON può dirottarlo a sé (no-op).
  // Il refresh delle chiavi da parte dello stesso utente resta consentito.
  sqliteDb
    .prepare(
      `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, user_agent, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE SET
         p256dh = excluded.p256dh,
         auth = excluded.auth,
         user_agent = excluded.user_agent
       WHERE push_subscriptions.user_id = excluded.user_id`
    )
    .run(
      randomUUID(),
      input.userId,
      input.endpoint,
      input.p256dh,
      input.auth,
      input.userAgent ?? null,
      ts
    );
}

export function listByUserId(userId: string): PushSubscriptionRow[] {
  return sqliteDb
    .prepare(
      `SELECT id, user_id AS userId, endpoint, p256dh, auth, user_agent AS userAgent, created_at AS createdAt
       FROM push_subscriptions WHERE user_id = ?`
    )
    .all(userId) as PushSubscriptionRow[];
}

/** Cleanup quando il push provider risponde 404/410 (subscription morta). */
export function deleteByEndpoint(endpoint: string): void {
  sqliteDb.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").run(endpoint);
}

/** Unsubscribe esplicito dal client: scoping su userId per non toccare altri. */
export function deleteByEndpointForUser(endpoint: string, userId: string): void {
  sqliteDb
    .prepare("DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?")
    .run(endpoint, userId);
}
