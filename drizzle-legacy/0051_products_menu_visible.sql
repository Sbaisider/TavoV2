-- Migration 0051 — products.menu_visible (Ondata 2B, 2026-06-02)
--
-- Aggiunge un flag per indicare se il prodotto è esposto in menù al cameriere
-- (composer ordini). Decisione modello A confermata (vedi project_ordini_design_decisions.md
-- decisione 27): un prodotto = una voce di menù, niente tabella menu_items separata.
-- Pagina Menù modifica products.default_price_cents + foto + descrizione + questo flag.
--
-- Semantica:
--   0 (default) → prodotto NON visibile nel composer ordini. Esiste in catalogo,
--                 può avere stock, ma il cameriere non lo seleziona.
--   1           → prodotto in menù: appare nel composer ordini per le zone
--                 dove ha stock disponibile.
--
-- Default 0 è intenzionale (decisione 2026-06-02): l'owner deve esplicitamente
-- attivare cosa il cameriere vede. Evita che prodotti "di servizio" (ghiaccio,
-- pulizia, ...) o nuovi prodotti appena caricati appaiano subito in vendita
-- senza prezzo definito.
--
-- Strategia: ADD COLUMN nativo (default 0 NOT NULL), niente table recreation.

ALTER TABLE products ADD COLUMN menu_visible INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
-- Index per il composer ordini: query "prodotti in menù del tenant" + lookup
-- per categoria sulla pagina Menù.
CREATE INDEX IF NOT EXISTS products_menu_visible_idx
  ON products (tenant_id, menu_visible)
  WHERE active = 1;
