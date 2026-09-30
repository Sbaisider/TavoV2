CREATE TABLE `pick_list_items` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`pick_list_id` text NOT NULL,
	`product_id` text NOT NULL,
	`requested_qty` integer NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`transferred_qty` integer,
	`movement_id` text,
	`done_at` text,
	`done_by` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`updated_by` text,
	`deleted_at` text,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`pick_list_id`) REFERENCES `pick_lists`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`movement_id`) REFERENCES `stock_movements`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`done_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "pick_list_items_requested_qty_check" CHECK("pick_list_items"."requested_qty" >= 1),
	CONSTRAINT "pick_list_items_status_check" CHECK("pick_list_items"."status" IN ('pending','done','skipped'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pick_list_items_list_product_uidx` ON `pick_list_items` (`pick_list_id`,`product_id`) WHERE "pick_list_items"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `pick_list_items_tenant_list_idx` ON `pick_list_items` (`tenant_id`,`pick_list_id`);--> statement-breakpoint
CREATE INDEX `pick_list_items_tenant_status_idx` ON `pick_list_items` (`tenant_id`,`status`);--> statement-breakpoint
CREATE TABLE `pick_lists` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`zone_id` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`origin` text DEFAULT 'manual' NOT NULL,
	`completed_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`updated_by` text,
	`deleted_at` text,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`zone_id`) REFERENCES `warehouse_zones`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "pick_lists_status_check" CHECK("pick_lists"."status" IN ('open','completed','cancelled')),
	CONSTRAINT "pick_lists_origin_check" CHECK("pick_lists"."origin" IN ('load','inventory','manual'))
);
--> statement-breakpoint
CREATE INDEX `pick_lists_tenant_created_idx` ON `pick_lists` (`tenant_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `pick_lists_tenant_zone_idx` ON `pick_lists` (`tenant_id`,`zone_id`);--> statement-breakpoint
CREATE INDEX `pick_lists_tenant_status_idx` ON `pick_lists` (`tenant_id`,`status`);--> statement-breakpoint
CREATE TABLE `zone_product_standards` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`zone_id` text NOT NULL,
	`product_id` text NOT NULL,
	`standard_qty` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`updated_by` text,
	`deleted_at` text,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`zone_id`) REFERENCES `warehouse_zones`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "zone_product_standards_qty_check" CHECK("zone_product_standards"."standard_qty" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `zone_product_standards_zone_product_uidx` ON `zone_product_standards` (`zone_id`,`product_id`) WHERE "zone_product_standards"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `zone_product_standards_tenant_zone_idx` ON `zone_product_standards` (`tenant_id`,`zone_id`);--> statement-breakpoint
CREATE INDEX `zone_product_standards_tenant_product_idx` ON `zone_product_standards` (`tenant_id`,`product_id`);