-- Migration 0055 — preferenze notifiche per utente (2026-06-12)
--
-- Prima vivevano solo in localStorage (per-dispositivo). Una riga per utente,
-- prefs_json = matrice categoria × canale {email, push}. Blob JSON e non
-- colonne: le categorie cambieranno, il merge coi default sta nel codice
-- (stessa logica già usata dal client).

CREATE TABLE user_notification_prefs (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  prefs_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
