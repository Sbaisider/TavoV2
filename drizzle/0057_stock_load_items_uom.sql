-- Migration 0057 — stock_load_items: tracciabilità U.M./pack/prezzo del carico (2026-06-13)
--
-- `quantity` resta i PEZZI SINGOLI caricati (10 CT × 24 = 240) — invariato, non
-- rompe deleteLoad/totali che ci si appoggiano. Aggiungiamo accanto la traccia
-- di COSA è arrivato sulla bolla: unità (BT/CT), quantità in unità-bolla, pack
-- applicato, prezzo unitario. Tutto NULLABLE → righe storiche valide.

ALTER TABLE stock_load_items ADD COLUMN unit_received TEXT;
--> statement-breakpoint
ALTER TABLE stock_load_items ADD COLUMN quantity_units INTEGER;
--> statement-breakpoint
ALTER TABLE stock_load_items ADD COLUMN pack_size INTEGER;
--> statement-breakpoint
ALTER TABLE stock_load_items ADD COLUMN unit_price_cents INTEGER;
