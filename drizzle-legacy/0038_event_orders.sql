-- Ordini serata: unica collezione per evento; fonte UI (Cambusa vs Serate) + creatore sistema.
CREATE TABLE `event_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`event_id` text NOT NULL,
	`reservation_id` text NOT NULL,
	`created_by_user_id` text NOT NULL,
	`source_ui` text NOT NULL,
	`status` text DEFAULT 'BOZZA' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reservation_id`) REFERENCES `table_reservations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `event_orders_event_id_idx` ON `event_orders` (`event_id`);
--> statement-breakpoint
CREATE INDEX `event_orders_reservation_id_idx` ON `event_orders` (`reservation_id`);
