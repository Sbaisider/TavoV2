import "server-only";
import { sqliteDb } from "@/db";

/**
 * Lettura sincrona delle preferenze notifiche (riga grezza). Usa sqliteDb come
 * notifications.repo per vedere la stessa connessione delle scritture e per poter
 * essere chiamata dentro codice sync (gate canali in notifications.service).
 */
export function getPrefsJson(userId: string): string | null {
  const row = sqliteDb
    .prepare("SELECT prefs_json AS prefsJson FROM user_notification_prefs WHERE user_id = ?")
    .get(userId) as { prefsJson?: string } | undefined;
  return row?.prefsJson ?? null;
}
