-- 0043 — Orders full model + Warehouse MVP
--
-- Estende il modulo Ordini al ciclo di vita completo e introduce il MVP del
-- Magazzino necessario a Ordini (zone + stock per zona). Decisioni di design
-- vincolanti in `cambusa-spec.md` → "Amendment 2026-05-17".
--
-- Nuove tabelle:
--   products            — catalogo prodotti per tenant (soft archive via `active`)
--   warehouse_zones     — zone di magazzino per (tenant, location); flag active_for_orders
--   warehouse_stock     — stock per (zona, prodotto): quantity + qty_reserved (modello doppio)
--   event_order_items   — righe ordine con snapshot nome/prezzo all'aggiunta
--
-- Modifiche a event_orders:
--   + zone_id                      — zona da cui l'ordine eroga (immutabile lato service)
--   + version                      — optimistic concurrency (incrementato a ogni mutazione)
--   + total_cents                  — totale denormalizzato, ricalcolato a mutazione righe
--   + status_changed_at            — audit transizioni
--   + status_changed_by_user_id    — audit autore transizione
--   + cancelled_reason             — obbligatorio in service quando status = ANNULLATO
--
-- Naming: in DB usiamo `warehouse_*` per evitare conflitto con `location_zones` esistenti
-- (zone tavoli prenotazioni). In UI il modulo si chiama "Magazzino".
--
-- Status enum esteso a 5 valori (BOZZA/INVIATO/LETTO/TERMINATO/ANNULLATO) a livello
-- TypeScript-only (Drizzle + service-level), come pattern già in uso per `event_orders.status`
-- dalla migration 0038. Niente CHECK SQL per evitare il rebuild table su SQLite.
--
-- FK policy:
--   - event_order_items.order_id        → event_orders        : ON DELETE CASCADE
--     (cancellare un ordine cancella le sue righe — le righe non hanno vita senza ordine)
--   - event_order_items.product_id      → products            : ON DELETE RESTRICT
--     (mai cancellare un prodotto con storia ordini; soft archive via `active=0`)
--   - event_orders.zone_id              → warehouse_zones     : NO ACTION (≈ RESTRICT)
--     (ALTER ADD COLUMN inline non supporta ON DELETE esplicito su SQLite; NO ACTION blocca
--      la cancellazione di una zona referenziata da ordini storici)
--   - warehouse_stock.zone_id           → warehouse_zones     : ON DELETE CASCADE
--     (lo stock è derivato della zona; senza zona non ha senso)
--   - warehouse_stock.product_id        → products            : ON DELETE CASCADE
--     (lo stock è derivato del prodotto; senza prodotto non ha senso)

CREATE TABLE `products` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`name` text NOT NULL,
	`category` text NOT NULL,
	`default_price_cents` integer NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	CHECK (`default_price_cents` >= 0),
	CHECK (`active` IN (0, 1))
);
--> statement-breakpoint
CREATE INDEX `products_tenant_id_idx` ON `products` (`tenant_id`);
--> statement-breakpoint
CREATE INDEX `products_tenant_active_idx` ON `products` (`tenant_id`,`active`);
--> statement-breakpoint
CREATE TABLE `warehouse_zones` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`location_id` text NOT NULL,
	`name` text NOT NULL,
	`active_for_orders` integer DEFAULT 1 NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`location_id`) REFERENCES `locations`(`id`) ON UPDATE no action ON DELETE no action,
	CHECK (`active_for_orders` IN (0, 1))
);
--> statement-breakpoint
CREATE INDEX `warehouse_zones_tenant_location_idx` ON `warehouse_zones` (`tenant_id`,`location_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `warehouse_zones_tenant_location_name_uidx` ON `warehouse_zones` (`tenant_id`,`location_id`,`name`);
--> statement-breakpoint
CREATE TABLE `warehouse_stock` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`zone_id` text NOT NULL,
	`product_id` text NOT NULL,
	`quantity` integer DEFAULT 0 NOT NULL,
	`qty_reserved` integer DEFAULT 0 NOT NULL,
	`default_quantity` integer,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`zone_id`) REFERENCES `warehouse_zones`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade,
	CHECK (`quantity` >= 0),
	CHECK (`qty_reserved` >= 0),
	CHECK (`qty_reserved` <= `quantity`)
);
--> statement-breakpoint
CREATE INDEX `warehouse_stock_zone_idx` ON `warehouse_stock` (`zone_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `warehouse_stock_zone_product_uidx` ON `warehouse_stock` (`zone_id`,`product_id`);
--> statement-breakpoint
ALTER TABLE `event_orders` ADD `zone_id` text REFERENCES `warehouse_zones`(`id`);
--> statement-breakpoint
ALTER TABLE `event_orders` ADD `version` integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
ALTER TABLE `event_orders` ADD `total_cents` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `event_orders` ADD `status_changed_at` text;
--> statement-breakpoint
ALTER TABLE `event_orders` ADD `status_changed_by_user_id` text REFERENCES `users`(`id`);
--> statement-breakpoint
ALTER TABLE `event_orders` ADD `cancelled_reason` text;
--> statement-breakpoint
CREATE TABLE `event_order_items` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`product_id` text NOT NULL,
	`name_snapshot` text NOT NULL,
	`unit_price_cents_snapshot` integer NOT NULL,
	`quantity` integer NOT NULL,
	`notes` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `event_orders`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	CHECK (`quantity` >= 1),
	CHECK (`unit_price_cents_snapshot` >= 0)
);
--> statement-breakpoint
CREATE INDEX `event_order_items_order_id_idx` ON `event_order_items` (`order_id`);
--> statement-breakpoint
CREATE INDEX `event_order_items_product_id_idx` ON `event_order_items` (`product_id`);
