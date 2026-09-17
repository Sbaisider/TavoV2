-- Migration 0064 — over-budget tavolo su event_orders (2026-07-04)
--
-- Budget enforcement morbido: all'invio di un ordine TABLE, se il totale supera il
-- budget del tavolo (somma dei prezzi paganti della prenotazione, `pax_prices_json`),
-- l'invio è consentito solo con conferma esplicita e l'ordine resta marcato over-budget.
-- `over_budget` = flag; `over_budget_cents` = differenza (totale − budget) in centesimi,
-- snapshot al momento dell'invio, per mostrare quanto va saldato in cassa.
-- Sempre 0/false per WALKIN e per tavoli senza budget impostato.

ALTER TABLE event_orders ADD COLUMN over_budget INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE event_orders ADD COLUMN over_budget_cents INTEGER NOT NULL DEFAULT 0;
