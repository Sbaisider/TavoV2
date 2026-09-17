-- Migration 0053 — pr_list_entries: codice ingresso QR + indici (F6, 2026-06-12)
--
-- Il check-in in cassa avviene tramite codice corto (8 char, Crockford base32)
-- mostrato al cliente come QR nella customer area. Il codice viene generato
-- all'approvazione dell'entry (o lazy alla prima richiesta del QR) ed è univoco
-- globale. Lookup cassa: WHERE checkin_code = ? AND tenant_id = ?.
--
-- Indici aggiunti (la tabella ne era priva):
--   - (pr_list_id, status): vista staff entries per lista filtrata per stato
--   - (tenant_id, event_id): liste/conteggi per serata
--   - UNIQUE parziale su checkin_code (solo non-NULL)

ALTER TABLE pr_list_entries ADD COLUMN checkin_code TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS pr_list_entries_checkin_code_uidx
  ON pr_list_entries (checkin_code)
  WHERE checkin_code IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS pr_list_entries_list_status_idx
  ON pr_list_entries (pr_list_id, status);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS pr_list_entries_tenant_event_idx
  ON pr_list_entries (tenant_id, event_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS pr_lists_tenant_event_idx
  ON pr_lists (tenant_id, event_id);
