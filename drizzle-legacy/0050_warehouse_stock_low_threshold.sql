-- Migration 0050 — warehouse_stock.low_threshold (Step 18, 2026-06-01)
--
-- Aggiunge una soglia di scorta minima per (zona, prodotto). Quando
-- available = quantity - qty_reserved < low_threshold, la riga genera un alert.
--
-- Semantica:
--   NULL  → nessuna soglia configurata = nessun alert mai (default per tutto
--           lo stock pre-esistente, retrocompatibile).
--   N ≥ 0 → soglia attiva. N=0 significa "alert solo a esaurimento totale".
--
-- Strategia: ADD COLUMN nativo (nullable, no default), niente table recreation.
-- Detection on-demand via query (no tabella alerts separata): lo stato di alert
-- è derivato dallo stock, sempre fresco senza cron.

ALTER TABLE warehouse_stock ADD COLUMN low_threshold INTEGER;
--> statement-breakpoint
-- Index per la query "lista alert del tenant": filtra le righe con soglia configurata.
-- Il filtro "available < threshold" è applicato a runtime in WHERE; non si può
-- indicizzare un calcolo, ma quasi sempre il volume di righe con threshold IS NOT NULL
-- è una frazione piccola del totale → l'index su (tenant_id, low_threshold) basta.
CREATE INDEX IF NOT EXISTS warehouse_stock_threshold_idx
  ON warehouse_stock (tenant_id, low_threshold)
  WHERE low_threshold IS NOT NULL;
