-- 0044 — Magazzino centrale (zona speciale buffer) + campi estesi prodotti
--
-- Aggiorna il modello Magazzino con il concetto di "magazzino centrale" come zona
-- speciale che fa da buffer per i carichi (bolle). Le merci entrano in magazzino
-- centrale e poi vengono smistate alle zone fisiche (Cambusa, BarMain, BarMusa…).
-- Decisione vincolante in memoria → "Aggiornamento 2026-05-17 (quarto blocco)".
--
-- Campi nuovi su `products`:
--   description   — visibile in UI ordine cliente-facing
--   volume_label  — testo libero "0.7L" / "1.5L" / "750ml" (vario)
--   notes         — solo gestionale, non visibile al cameriere
--   image_url     — path relativo all'immagine prodotto (filesystem locale,
--                   `/uploads/products/<uuid>.<ext>`)
--
-- Campi nuovi su `warehouse_zones`:
--   is_main_warehouse — 1 = magazzino centrale (buffer); una sola per tenant;
--                       NON cliccabile dai camerieri in creazione ordine
--                       (forzato active_for_orders = 0 lato service).
--
-- Partial UNIQUE index `warehouse_zones_main_per_tenant_uidx`:
--   garantisce che esista MASSIMO una zona con is_main_warehouse=1 per tenant.

ALTER TABLE `products` ADD `description` text;
--> statement-breakpoint
ALTER TABLE `products` ADD `volume_label` text;
--> statement-breakpoint
ALTER TABLE `products` ADD `notes` text;
--> statement-breakpoint
ALTER TABLE `products` ADD `image_url` text;
--> statement-breakpoint
ALTER TABLE `warehouse_zones` ADD `is_main_warehouse` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX `warehouse_zones_main_per_tenant_uidx` ON `warehouse_zones` (`tenant_id`) WHERE `is_main_warehouse` = 1;
