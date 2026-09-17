-- Migration 0063 — viste salvate Analytics per utente (2026-07-03, H.8)
--
-- Una vista salvata è un preset di filtri Analytics dell'utente per un club:
-- o una singola serata (serata_id) o un intervallo date (range_from/range_to).
-- Per-utente e per-tenant; niente condivisione tra membri.

CREATE TABLE analytics_saved_views (
  id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  serata_id TEXT,
  range_from TEXT,
  range_to TEXT,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX analytics_saved_views_tenant_user_idx
  ON analytics_saved_views (tenant_id, user_id);
