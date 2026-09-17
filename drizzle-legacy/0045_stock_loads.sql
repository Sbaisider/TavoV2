-- 0045 — Stock loads (carichi bolle) + righe
--
-- Sub-step 4 del modulo Magazzino. Modella i carichi di merce in ingresso (bolle
-- dei fornitori) che alimentano il magazzino centrale (zona is_main_warehouse=1).
--
-- `stock_loads`         — testata carico: data, autore, fornitore opzionale, totali denormalizzati
-- `stock_load_items`    — righe carico: product_id + quantity + snapshot nome prodotto
--
-- Effetto sul magazzino: ogni carico, in transazione applicativa, incrementa la `quantity`
-- nella riga `warehouse_stock (zone=main_warehouse, product=...)` per ogni riga del carico.
-- I carichi NON sono eliminabili in MVP (storia di magazzino).
--
-- FK policy:
--   - stock_loads.tenant_id          → tenants     : NO ACTION
--   - stock_loads.created_by_user_id → users       : NO ACTION
--   - stock_load_items.load_id       → stock_loads : ON DELETE CASCADE
--   - stock_load_items.product_id    → products    : ON DELETE RESTRICT
--     (un prodotto non si cancella mai mentre ha storia di carichi)

CREATE TABLE `stock_loads` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`created_by_user_id` text NOT NULL,
	`supplier_name` text,
	`document_ref` text,
	`notes` text,
	`total_items` integer DEFAULT 0 NOT NULL,
	`total_quantity` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `stock_loads_tenant_id_idx` ON `stock_loads` (`tenant_id`);
--> statement-breakpoint
CREATE INDEX `stock_loads_tenant_date_idx` ON `stock_loads` (`tenant_id`,`created_at`);
--> statement-breakpoint
CREATE TABLE `stock_load_items` (
	`id` text PRIMARY KEY NOT NULL,
	`load_id` text NOT NULL,
	`product_id` text NOT NULL,
	`product_name_snapshot` text NOT NULL,
	`quantity` integer NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`load_id`) REFERENCES `stock_loads`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	CHECK (`quantity` >= 1)
);
--> statement-breakpoint
CREATE INDEX `stock_load_items_load_idx` ON `stock_load_items` (`load_id`);
--> statement-breakpoint
CREATE INDEX `stock_load_items_product_idx` ON `stock_load_items` (`product_id`);
