-- 0047 — Ordini volatili (walk-in): event_orders.reservation_id nullable + order_type enum
--
-- Decisione 2026-05-18 (Step 15-quater, modulo Ordini Fase 3):
-- introdotti gli "ordini volatili" senza tavolo/prenotazione (es. cliente walk-in al bancone,
-- cocktail offerto dalla casa, consumo a margine). Estende `event_orders` con:
--   + order_type text NOT NULL DEFAULT 'TABLE'   — 'TABLE' (collegato a reservation) | 'WALKIN' (volatile)
--   - reservation_id text NOT NULL → reservation_id text (nullable)
--   + CHECK invariante: TABLE↔reservation_id NOT NULL, WALKIN↔reservation_id NULL
--
-- Strategia: SQLite non supporta ALTER MODIFY NOT NULL → table recreation con copia dati
-- e rinominazione. PRAGMA foreign_keys = OFF è gestito da src/db/migrate.ts globalmente.
-- Righe esistenti vengono migrate come order_type='TABLE' (mantengono reservation_id valido).
--
-- FK figlie (event_order_items.order_id → event_orders.id) restano valide perché gli id
-- sono preservati nella copia.

PRAGMA foreign_keys = OFF;
--> statement-breakpoint

-- Backup indici esistenti: li ricreiamo a fine migration.
DROP INDEX IF EXISTS `event_orders_event_id_idx`;
--> statement-breakpoint
DROP INDEX IF EXISTS `event_orders_reservation_id_idx`;
--> statement-breakpoint

-- Nuova tabella con schema target.
CREATE TABLE `event_orders_new` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`event_id` text NOT NULL,
	`reservation_id` text,
	`order_type` text DEFAULT 'TABLE' NOT NULL,
	`created_by_user_id` text NOT NULL,
	`source_ui` text NOT NULL,
	`status` text DEFAULT 'BOZZA' NOT NULL,
	`zone_id` text,
	`version` integer DEFAULT 1 NOT NULL,
	`total_cents` integer DEFAULT 0 NOT NULL,
	`status_changed_at` text,
	`status_changed_by_user_id` text,
	`cancelled_reason` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reservation_id`) REFERENCES `table_reservations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`zone_id`) REFERENCES `warehouse_zones`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`status_changed_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CHECK (`order_type` IN ('TABLE', 'WALKIN')),
	CHECK (
		(`order_type` = 'TABLE'  AND `reservation_id` IS NOT NULL) OR
		(`order_type` = 'WALKIN' AND `reservation_id` IS NULL)
	)
);
--> statement-breakpoint

-- Copia dati: tutte le righe esistenti diventano order_type='TABLE' (avevano reservation_id NOT NULL).
INSERT INTO `event_orders_new` (
	`id`, `tenant_id`, `event_id`, `reservation_id`, `order_type`,
	`created_by_user_id`, `source_ui`, `status`, `zone_id`, `version`,
	`total_cents`, `status_changed_at`, `status_changed_by_user_id`,
	`cancelled_reason`, `created_at`, `updated_at`
)
SELECT
	`id`, `tenant_id`, `event_id`, `reservation_id`, 'TABLE',
	`created_by_user_id`, `source_ui`, `status`, `zone_id`, `version`,
	`total_cents`, `status_changed_at`, `status_changed_by_user_id`,
	`cancelled_reason`, `created_at`, `updated_at`
FROM `event_orders`;
--> statement-breakpoint

-- Swap atomico: drop old + rename new. Gli id sono preservati → event_order_items.order_id resta valido.
DROP TABLE `event_orders`;
--> statement-breakpoint

ALTER TABLE `event_orders_new` RENAME TO `event_orders`;
--> statement-breakpoint

-- Re-create indexes (uguali a prima, più uno nuovo su order_type per query "tutti i walk-in").
CREATE INDEX `event_orders_event_id_idx` ON `event_orders` (`event_id`);
--> statement-breakpoint
CREATE INDEX `event_orders_reservation_id_idx` ON `event_orders` (`reservation_id`);
--> statement-breakpoint
CREATE INDEX `event_orders_order_type_idx` ON `event_orders` (`event_id`, `order_type`);
