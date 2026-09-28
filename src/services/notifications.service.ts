import "server-only";
import { randomUUID } from "crypto";
import { sqliteDb } from "@/db";
import { getPrefsJson } from "@/repos/notification-prefs.repo";
import * as pushSubsRepo from "@/repos/push-subscriptions.repo";
import { pushEnabled, sendWebPush } from "@/lib/push";

/**
 * Orchestrazione notifiche (N1). Punto unico per creare una notifica: scrive
 * sempre la riga in-app (la "campanella") e poi consegna sui canali abilitati
 * dalle preferenze utente, saltando i canali disattivati.
 *
 * I canali con toggle sono `email` e `push`; la riga in-app è il record
 * persistente e non ha toggle. Le preferenze vivono in user_notification_prefs
 * come blob categoria × canale; il merge coi default sta qui (mirror dei default
 * del client in NotificheClient.tsx).
 */

export type Channel = "email" | "push";
export type NotificationCategory =
  | "security"
  | "club_activity"
  | "reservations"
  | "product_updates"
  | "marketing";

type ChannelPrefs = Record<Channel, boolean>;
type Prefs = Record<NotificationCategory, ChannelPrefs>;

/** Mirror di DEFAULT_PREFS in NotificheClient.tsx — tenere allineati. */
const DEFAULT_PREFS: Prefs = {
  security: { email: true, push: true },
  club_activity: { email: true, push: true },
  reservations: { email: true, push: true },
  product_updates: { email: true, push: false },
  marketing: { email: false, push: false },
};

/**
 * Mappa il `type` della notifica alla categoria di preferenza. I type non
 * mappati ricadono su `club_activity` (default conservativo: attivo di default).
 */
const TYPE_TO_CATEGORY: Record<string, NotificationCategory> = {
  affiliation_approved: "club_activity",
  affiliation_rejected: "club_activity",
  // Prenotazioni: nessun service emette ancora questi type. Le prenotazioni sono
  // operative/guest-based (table_reservations non ha un userId cliente da avvisare),
  // quindi la mappa è forward-looking; è inoltre il type canonico di push-prefs-gate.test.ts.
  reservation_created: "reservations",
  reservation_updated: "reservations",
  reservation_cancelled: "reservations",
  // Entry lista PR: decisione staff comunicata al cliente (NW1).
  pr_entry_approved: "club_activity",
  pr_entry_rejected: "club_activity",
  // Serata aperta: avviso operativo allo staff del club (NW3).
  event_opened: "club_activity",
  // Ordine terminato dalla cambusa: avviso al cameriere creatore (NW4).
  event_order_done: "club_activity",
  // Nuovo ordine inviato: avviso al reparto cambusa (ruolo "cambusa").
  event_order_new: "club_activity",
  security_alert: "security",
  password_changed: "security",
  login_new_device: "security",
};

export function categoryForType(type: string): NotificationCategory {
  return TYPE_TO_CATEGORY[type] ?? "club_activity";
}

function resolvePrefs(prefsJson: string | null): Prefs {
  let parsed: Partial<Record<NotificationCategory, Partial<ChannelPrefs>>> = {};
  if (prefsJson) {
    try {
      parsed = JSON.parse(prefsJson) ?? {};
    } catch {
      parsed = {};
    }
  }
  const merged = {} as Prefs;
  for (const cat of Object.keys(DEFAULT_PREFS) as NotificationCategory[]) {
    merged[cat] = {
      email: parsed?.[cat]?.email ?? DEFAULT_PREFS[cat].email,
      push: parsed?.[cat]?.push ?? DEFAULT_PREFS[cat].push,
    };
  }
  // La sicurezza via email non è disattivabile (stessa regola di route/UI).
  merged.security.email = true;
  return merged;
}

/** True se l'utente riceve `channel` per le notifiche di questo `type`. */
export function channelEnabled(userId: string, type: string, channel: Channel): boolean {
  const prefs = resolvePrefs(getPrefsJson(userId));
  return prefs[categoryForType(type)][channel];
}

export type PushPayload = {
  type: string;
  title: string;
  body?: string;
  url?: string;
  tag?: string;
};

/**
 * Consegna push a tutte le subscription dell'utente, rispettando le preferenze
 * (N8: push off ⇒ nessun invio). Best-effort: errori per-subscription loggati,
 * subscription morte (404/410) rimosse.
 */
export async function sendPushToUser(userId: string, payload: PushPayload): Promise<void> {
  if (!pushEnabled()) return;
  if (!channelEnabled(userId, payload.type, "push")) return; // canale disattivato
  const subs = pushSubsRepo.listByUserId(userId);
  if (subs.length === 0) return;

  await Promise.all(
    subs.map(async (s) => {
      try {
        await sendWebPush(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          payload
        );
      } catch (err) {
        const status = (err as { statusCode?: number })?.statusCode;
        if (status === 404 || status === 410) {
          pushSubsRepo.deleteByEndpoint(s.endpoint);
        } else {
          console.error("[push] invio fallito per", s.endpoint, err);
        }
      }
    })
  );
}

export type CreateNotificationInput = {
  userId: string;
  type: string;
  title: string;
  body?: string | null;
  /** Salvato come meta_json sulla riga in-app. */
  meta?: Record<string, unknown> | null;
  /** URL aperto al click sulla notifica push (default "/app"). */
  url?: string;
};

/**
 * Crea la notifica in-app (sempre) e — se il canale push è abilitato — invia il
 * web push in fire-and-forget. L'email resta ai sender specializzati, che devono
 * comunque chiamare channelEnabled(..., "email") prima di inviare.
 */
export function createNotification(input: CreateNotificationInput): string {
  const id = randomUUID();
  const ts = new Date().toISOString();
  sqliteDb
    .prepare(
      `INSERT INTO notifications (id, user_id, type, title, body, meta_json, read_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      input.userId,
      input.type,
      input.title,
      input.body ?? null,
      input.meta ? JSON.stringify(input.meta) : null,
      null,
      ts
    );

  void sendPushToUser(input.userId, {
    type: input.type,
    title: input.title,
    body: input.body ?? undefined,
    url: input.url ?? "/app",
    tag: input.type,
  }).catch((err) => console.error("[notifications] dispatch push fallito:", err));

  return id;
}
