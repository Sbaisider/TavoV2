CREATE TABLE `access_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`status` text NOT NULL,
	`requested_by_user_id` text NOT NULL,
	`target_tenant_id` text,
	`requested_role` text,
	`requested_scope_json` text,
	`club_name` text,
	`city` text,
	`address` text,
	`instagram` text,
	`contact_phone` text,
	`note_from_user` text,
	`note_from_admin` text,
	`created_at` text NOT NULL,
	`reviewed_at` text,
	`reviewed_by_user_id` text,
	FOREIGN KEY (`requested_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`target_tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reviewed_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `analytics_saved_views` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`serata_id` text,
	`range_from` text,
	`range_to` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `analytics_saved_views_tenant_user_idx` ON `analytics_saved_views` (`tenant_id`,`user_id`);--> statement-breakpoint
CREATE TABLE `audit_log` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text,
	`actor_user_id` text,
	`action` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text,
	`meta_json` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `audit_log_tenant_created_idx` ON `audit_log` (`tenant_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `auth_challenges` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`type` text NOT NULL,
	`expires_at` integer NOT NULL,
	`consumed_at` integer,
	`created_at` integer NOT NULL,
	`remember_me` integer DEFAULT false NOT NULL,
	`method` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `devices` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`name` text NOT NULL,
	`token_hash` text,
	`pairing_code_hash` text,
	`pairing_expires_at` integer,
	`paired_at` integer,
	`last_seen_at` integer,
	`created_by_user_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`revoked_at` integer,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `devices_token_hash_unique` ON `devices` (`token_hash`);--> statement-breakpoint
CREATE TABLE `email_change_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`new_email` text NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `email_change_requests_token_hash_unique` ON `email_change_requests` (`token_hash`);--> statement-breakpoint
CREATE INDEX `email_change_requests_user_id_idx` ON `email_change_requests` (`user_id`);--> statement-breakpoint
CREATE TABLE `email_verification_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`pending_user_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	`created_at` integer DEFAULT (strftime('%s','now') * 1000) NOT NULL,
	FOREIGN KEY (`pending_user_id`) REFERENCES `pending_users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `email_verification_tokens_token_hash_unique` ON `email_verification_tokens` (`token_hash`);--> statement-breakpoint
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
	CONSTRAINT "event_order_items_quantity_check" CHECK("event_order_items"."quantity" >= 1),
	CONSTRAINT "event_order_items_unit_price_check" CHECK("event_order_items"."unit_price_cents_snapshot" >= 0)
);
--> statement-breakpoint
CREATE INDEX `event_order_items_order_id_idx` ON `event_order_items` (`order_id`);--> statement-breakpoint
CREATE INDEX `event_order_items_product_id_idx` ON `event_order_items` (`product_id`);--> statement-breakpoint
CREATE TABLE `event_orders` (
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
	`over_budget` integer DEFAULT false NOT NULL,
	`over_budget_cents` integer DEFAULT 0 NOT NULL,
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
	CONSTRAINT "event_orders_order_type_check" CHECK("event_orders"."order_type" IN ('TABLE', 'WALKIN')),
	CONSTRAINT "event_orders_reservation_invariant_check" CHECK(("event_orders"."order_type" = 'TABLE' AND "event_orders"."reservation_id" IS NOT NULL) OR ("event_orders"."order_type" = 'WALKIN' AND "event_orders"."reservation_id" IS NULL))
);
--> statement-breakpoint
CREATE INDEX `event_orders_event_id_idx` ON `event_orders` (`event_id`);--> statement-breakpoint
CREATE INDEX `event_orders_reservation_id_idx` ON `event_orders` (`reservation_id`);--> statement-breakpoint
CREATE INDEX `event_orders_order_type_idx` ON `event_orders` (`event_id`,`order_type`);--> statement-breakpoint
CREATE TABLE `event_table_live` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`event_id` text NOT NULL,
	`venue_table_id` text NOT NULL,
	`live_status` text DEFAULT 'FREE' NOT NULL,
	`people_count` integer DEFAULT 0 NOT NULL,
	`payers_count` integer DEFAULT 0 NOT NULL,
	`payment_summary` text,
	`pr_name` text,
	`notes` text,
	`guest_name` text,
	`map_canvas_x` integer,
	`map_canvas_y` integer,
	`map_canvas_w` integer,
	`map_canvas_h` integer,
	`map_canvas_rotation` integer DEFAULT 0,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`venue_table_id`) REFERENCES `venue_tables`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `event_table_live_event_venue_uidx` ON `event_table_live` (`event_id`,`venue_table_id`);--> statement-breakpoint
CREATE TABLE `events` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`format_id` text,
	`location_id` text NOT NULL,
	`name` text NOT NULL,
	`date_start` text NOT NULL,
	`date_end` text NOT NULL,
	`status` text NOT NULL,
	`visibility` text NOT NULL,
	`public_url_token` text,
	`currency` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`format_id`) REFERENCES `formats`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`location_id`) REFERENCES `locations`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `events_one_open_per_tenant` ON `events` (`tenant_id`) WHERE "events"."status" = 'open';--> statement-breakpoint
CREATE TABLE `floorplan_assignments` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`location_id` text NOT NULL,
	`layout_id` text,
	`source_layout_id` text,
	`source_layout_updated_at` text,
	`materialized_floorplan_id` text,
	`is_active` integer DEFAULT false NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`location_id`) REFERENCES `locations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`layout_id`) REFERENCES `global_floorplan_layouts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`source_layout_id`) REFERENCES `global_floorplan_layouts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`materialized_floorplan_id`) REFERENCES `floorplans`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `floorplan_assignments_tenant_location_layout_uidx` ON `floorplan_assignments` (`tenant_id`,`location_id`,`layout_id`);--> statement-breakpoint
CREATE TABLE `floorplan_objects` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`floorplan_id` text NOT NULL,
	`type` text NOT NULL,
	`is_locked` integer DEFAULT false NOT NULL,
	`x` integer NOT NULL,
	`y` integer NOT NULL,
	`width` integer NOT NULL,
	`height` integer NOT NULL,
	`rotation` integer DEFAULT 0 NOT NULL,
	`label` text,
	`meta_json` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`floorplan_id`) REFERENCES `floorplans`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `floorplan_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`requested_by_user_id` text NOT NULL,
	`location_id` text,
	`note_from_user` text,
	`status` text NOT NULL,
	`reviewed_at` text,
	`reviewed_by_user_id` text,
	`note_from_admin` text,
	`assigned_template_id` text,
	`created_floorplan_id` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`requested_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`location_id`) REFERENCES `locations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reviewed_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`assigned_template_id`) REFERENCES `floorplan_templates`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_floorplan_id`) REFERENCES `floorplans`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `floorplan_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`status` text NOT NULL,
	`canvas_w` integer NOT NULL,
	`canvas_h` integer NOT NULL,
	`document_json` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `floorplans` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`location_id` text NOT NULL,
	`source_template_id` text,
	`name` text NOT NULL,
	`version` text NOT NULL,
	`width` integer NOT NULL,
	`height` integer NOT NULL,
	`background_image` text,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`location_id`) REFERENCES `locations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`source_template_id`) REFERENCES `floorplan_templates`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `formats` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `formats_tenant_name_unique` ON `formats` (`tenant_id`,`name`);--> statement-breakpoint
CREATE TABLE `global_floorplan_layouts` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`data` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `idempotency_keys` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text DEFAULT '' NOT NULL,
	`scope` text NOT NULL,
	`idem_key` text NOT NULL,
	`user_id` text,
	`request_hash` text,
	`status_code` integer,
	`response_body` text,
	`state` text NOT NULL,
	`created_at` integer NOT NULL,
	`completed_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idempotency_keys_scope_key_unique` ON `idempotency_keys` (`tenant_id`,`scope`,`idem_key`);--> statement-breakpoint
CREATE TABLE `invites` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`email` text NOT NULL,
	`role` text NOT NULL,
	`scope_type` text DEFAULT 'ALL' NOT NULL,
	`scope_location_ids_json` text,
	`token_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`max_uses` integer DEFAULT 1 NOT NULL,
	`uses_count` integer DEFAULT 0 NOT NULL,
	`revoked_at` integer,
	`created_at` integer NOT NULL,
	`created_by_user_id` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `invites_token_hash_unique` ON `invites` (`token_hash`);--> statement-breakpoint
CREATE TABLE `location_zones` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`location_id` text NOT NULL,
	`name` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`location_id`) REFERENCES `locations`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `location_zones_location_id_name_uidx` ON `location_zones` (`location_id`,`name`);--> statement-breakpoint
CREATE TABLE `locations` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`name` text NOT NULL,
	`slug` text DEFAULT '' NOT NULL,
	`kind` text,
	`timezone` text NOT NULL,
	`address` text,
	`settings_json` text,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `locations_tenant_name_unique` ON `locations` (`tenant_id`,`name`);--> statement-breakpoint
CREATE TABLE `login_history` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`logged_in_at` integer NOT NULL,
	`method` text NOT NULL,
	`success` integer DEFAULT true NOT NULL,
	`ip_address` text,
	`user_agent` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `login_history_user_id_logged_at_idx` ON `login_history` (`user_id`,`logged_in_at`);--> statement-breakpoint
CREATE TABLE `memberships` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	`scope_type` text NOT NULL,
	`scope_location_ids_json` text,
	`created_at` text NOT NULL,
	`revoked_at` text,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `menu_items` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`menu_id` text NOT NULL,
	`product_id` text NOT NULL,
	`price_cents` integer NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`is_visible` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`menu_id`) REFERENCES `menus`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "menu_items_price_cents_check" CHECK("menu_items"."price_cents" >= 0)
);
--> statement-breakpoint
CREATE INDEX `menu_items_tenant_idx` ON `menu_items` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `menu_items_menu_idx` ON `menu_items` (`menu_id`);--> statement-breakpoint
CREATE INDEX `menu_items_product_idx` ON `menu_items` (`product_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `menu_items_unique_product_per_menu` ON `menu_items` (`menu_id`,`product_id`);--> statement-breakpoint
CREATE TABLE `menus` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`is_active` integer DEFAULT false NOT NULL,
	`archived_at` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `menus_tenant_idx` ON `menus` (`tenant_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `menus_unique_name_per_tenant` ON `menus` (`tenant_id`,`name`) WHERE "menus"."archived_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `menus_one_active_per_tenant` ON `menus` (`tenant_id`) WHERE "menus"."is_active" = 1 AND "menus"."archived_at" IS NULL;--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`type` text NOT NULL,
	`title` text NOT NULL,
	`body` text,
	`meta_json` text,
	`read_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `oauth_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`provider` text NOT NULL,
	`provider_account_id` text NOT NULL,
	`email` text,
	`created_at` integer NOT NULL,
	`last_used_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `oauth_accounts_provider_sub_uidx` ON `oauth_accounts` (`provider`,`provider_account_id`);--> statement-breakpoint
CREATE INDEX `oauth_accounts_user_id_idx` ON `oauth_accounts` (`user_id`);--> statement-breakpoint
CREATE TABLE `oauth_states` (
	`state` text PRIMARY KEY NOT NULL,
	`provider` text NOT NULL,
	`code_verifier` text NOT NULL,
	`redirect_to` text,
	`intent` text NOT NULL,
	`remember_me` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `password_reset_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `password_reset_tokens_token_hash_unique` ON `password_reset_tokens` (`token_hash`);--> statement-breakpoint
CREATE INDEX `password_reset_tokens_user_id_idx` ON `password_reset_tokens` (`user_id`);--> statement-breakpoint
CREATE TABLE `pending_signups` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`display_name` text NOT NULL,
	`password_hash` text NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`consumed_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pending_signups_email_unique` ON `pending_signups` (`email`);--> statement-breakpoint
CREATE UNIQUE INDEX `pending_signups_token_hash_unique` ON `pending_signups` (`token_hash`);--> statement-breakpoint
CREATE TABLE `pending_users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`password_hash` text NOT NULL,
	`display_name` text NOT NULL,
	`created_at` integer NOT NULL,
	`marketing_opt_in` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pending_users_email_unique` ON `pending_users` (`email`);--> statement-breakpoint
CREATE TABLE `platform_admins` (
	`user_id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `pr_list_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`event_id` text NOT NULL,
	`pr_list_id` text NOT NULL,
	`user_id` text,
	`guest_name` text,
	`pax` integer NOT NULL,
	`status` text NOT NULL,
	`checkin_code` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`pr_list_id`) REFERENCES `pr_lists`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pr_list_entries_checkin_code_uidx` ON `pr_list_entries` (`checkin_code`) WHERE "pr_list_entries"."checkin_code" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `pr_list_entries_list_status_idx` ON `pr_list_entries` (`pr_list_id`,`status`);--> statement-breakpoint
CREATE INDEX `pr_list_entries_tenant_event_idx` ON `pr_list_entries` (`tenant_id`,`event_id`);--> statement-breakpoint
CREATE TABLE `pr_lists` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`location_id` text NOT NULL,
	`event_id` text NOT NULL,
	`name` text NOT NULL,
	`visibility` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`location_id`) REFERENCES `locations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `pr_lists_tenant_event_idx` ON `pr_lists` (`tenant_id`,`event_id`);--> statement-breakpoint
CREATE TABLE `product_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`name` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "product_categories_active_check" CHECK("product_categories"."active" IN (0, 1))
);
--> statement-breakpoint
CREATE INDEX `product_categories_tenant_idx` ON `product_categories` (`tenant_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `product_categories_tenant_name_uidx` ON `product_categories` (`tenant_id`,`name`);--> statement-breakpoint
CREATE TABLE `product_volumes` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`label` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "product_volumes_active_check" CHECK("product_volumes"."active" IN (0, 1))
);
--> statement-breakpoint
CREATE INDEX `product_volumes_tenant_idx` ON `product_volumes` (`tenant_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `product_volumes_tenant_label_uidx` ON `product_volumes` (`tenant_id`,`label`);--> statement-breakpoint
CREATE TABLE `products` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`name` text NOT NULL,
	`category` text NOT NULL,
	`default_price_cents` integer NOT NULL,
	`description` text,
	`volume_label` text,
	`pack_size` integer,
	`notes` text,
	`image_url` text,
	`active` integer DEFAULT true NOT NULL,
	`menu_visible` integer DEFAULT false NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "products_default_price_cents_check" CHECK("products"."default_price_cents" >= 0),
	CONSTRAINT "products_active_check" CHECK("products"."active" IN (0, 1))
);
--> statement-breakpoint
CREATE INDEX `products_tenant_id_idx` ON `products` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `products_tenant_active_idx` ON `products` (`tenant_id`,`active`);--> statement-breakpoint
CREATE INDEX `products_menu_visible_idx` ON `products` (`tenant_id`,`menu_visible`) WHERE "products"."active" = 1;--> statement-breakpoint
CREATE TABLE `public_club_profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`slug` text NOT NULL,
	`display_name` text NOT NULL,
	`logo_asset_id` text,
	`is_published` integer NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `public_club_profiles_tenant_id_unique` ON `public_club_profiles` (`tenant_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `public_club_profiles_slug_unique` ON `public_club_profiles` (`slug`);--> statement-breakpoint
CREATE TABLE `push_subscriptions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`endpoint` text NOT NULL,
	`p256dh` text NOT NULL,
	`auth` text NOT NULL,
	`user_agent` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `push_subscriptions_endpoint_unique` ON `push_subscriptions` (`endpoint`);--> statement-breakpoint
CREATE TABLE `recovery_codes` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`code_hash` text NOT NULL,
	`used_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `recovery_codes_user_id_idx` ON `recovery_codes` (`user_id`);--> statement-breakpoint
CREATE INDEX `recovery_codes_code_hash_idx` ON `recovery_codes` (`code_hash`);--> statement-breakpoint
CREATE TABLE `stock_load_items` (
	`id` text PRIMARY KEY NOT NULL,
	`load_id` text NOT NULL,
	`product_id` text NOT NULL,
	`product_name_snapshot` text NOT NULL,
	`quantity` integer NOT NULL,
	`unit_received` text,
	`quantity_units` integer,
	`pack_size` integer,
	`unit_price_cents` integer,
	`created_at` text NOT NULL,
	FOREIGN KEY (`load_id`) REFERENCES `stock_loads`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "stock_load_items_quantity_check" CHECK("stock_load_items"."quantity" >= 1)
);
--> statement-breakpoint
CREATE INDEX `stock_load_items_load_idx` ON `stock_load_items` (`load_id`);--> statement-breakpoint
CREATE INDEX `stock_load_items_product_idx` ON `stock_load_items` (`product_id`);--> statement-breakpoint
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
CREATE INDEX `stock_loads_tenant_id_idx` ON `stock_loads` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `stock_loads_tenant_date_idx` ON `stock_loads` (`tenant_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `stock_movements` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`type` text NOT NULL,
	`product_id` text NOT NULL,
	`from_zone_id` text,
	`to_zone_id` text,
	`quantity` integer NOT NULL,
	`reason` text,
	`note` text,
	`source_type` text,
	`source_id` text,
	`actor_user_id` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`from_zone_id`) REFERENCES `warehouse_zones`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`to_zone_id`) REFERENCES `warehouse_zones`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "stock_movements_type_check" CHECK("stock_movements"."type" IN ('LOAD','TRANSFER','ORDER_CONSUMED','ADJUSTMENT')),
	CONSTRAINT "stock_movements_quantity_check" CHECK("stock_movements"."quantity" >= 1),
	CONSTRAINT "stock_movements_zone_presence_check" CHECK("stock_movements"."from_zone_id" IS NOT NULL OR "stock_movements"."to_zone_id" IS NOT NULL),
	CONSTRAINT "stock_movements_type_zone_invariant_check" CHECK(("stock_movements"."type" = 'LOAD' AND "stock_movements"."from_zone_id" IS NULL AND "stock_movements"."to_zone_id" IS NOT NULL) OR ("stock_movements"."type" = 'ORDER_CONSUMED' AND "stock_movements"."from_zone_id" IS NOT NULL AND "stock_movements"."to_zone_id" IS NULL) OR ("stock_movements"."type" = 'TRANSFER' AND "stock_movements"."from_zone_id" IS NOT NULL AND "stock_movements"."to_zone_id" IS NOT NULL AND "stock_movements"."from_zone_id" <> "stock_movements"."to_zone_id") OR ("stock_movements"."type" = 'ADJUSTMENT' AND (("stock_movements"."from_zone_id" IS NOT NULL AND "stock_movements"."to_zone_id" IS NULL) OR ("stock_movements"."from_zone_id" IS NULL AND "stock_movements"."to_zone_id" IS NOT NULL)))),
	CONSTRAINT "stock_movements_reason_check" CHECK("stock_movements"."reason" IS NULL OR "stock_movements"."reason" IN ('ROTTURA','INVENTARIO','OMAGGIO','ERRORE_CARICO','ALTRO'))
);
--> statement-breakpoint
CREATE INDEX `stock_movements_tenant_created_idx` ON `stock_movements` (`tenant_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `stock_movements_product_idx` ON `stock_movements` (`tenant_id`,`product_id`);--> statement-breakpoint
CREATE INDEX `stock_movements_from_zone_idx` ON `stock_movements` (`tenant_id`,`from_zone_id`);--> statement-breakpoint
CREATE INDEX `stock_movements_to_zone_idx` ON `stock_movements` (`tenant_id`,`to_zone_id`);--> statement-breakpoint
CREATE INDEX `stock_movements_type_idx` ON `stock_movements` (`tenant_id`,`type`);--> statement-breakpoint
CREATE TABLE `table_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`event_id` text NOT NULL,
	`created_by_user_id` text,
	`guest_name` text,
	`people_count` integer DEFAULT 0 NOT NULL,
	`requested_zone` text,
	`pr_name` text,
	`expected_arrival` text,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`notes` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `table_requests_event_id_idx` ON `table_requests` (`event_id`);--> statement-breakpoint
CREATE TABLE `table_reservations` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`event_id` text NOT NULL,
	`venue_table_id` text NOT NULL,
	`guest_name` text,
	`pax` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'RESERVED' NOT NULL,
	`notes` text,
	`pr_name` text,
	`zone` text,
	`pax_payment_json` text,
	`pax_prices_json` text,
	`pax_paid_json` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`venue_table_id`) REFERENCES `venue_tables`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `table_reservations_event_id_idx` ON `table_reservations` (`event_id`);--> statement-breakpoint
CREATE TABLE `tenants` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`slug` text DEFAULT '' NOT NULL,
	`type` text DEFAULT 'club' NOT NULL,
	`status` text NOT NULL,
	`plan` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tenants_slug_unique` ON `tenants` (`slug`);--> statement-breakpoint
CREATE TABLE `user_notification_prefs` (
	`user_id` text PRIMARY KEY NOT NULL,
	`prefs_json` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`password_hash` text NOT NULL,
	`display_name` text NOT NULL,
	`phone` text,
	`created_at` text NOT NULL,
	`disabled_at` text,
	`email_verified_at` integer,
	`email_verify_token_hash` text,
	`email_verify_token_expires_at` integer,
	`totp_enabled` integer DEFAULT false NOT NULL,
	`totp_secret_enc` text,
	`totp_verified_at` integer,
	`failed_login_count` integer DEFAULT 0 NOT NULL,
	`locked_until` integer,
	`last_login_at` integer,
	`marketing_opt_in_at` integer,
	`tokens_valid_after` integer DEFAULT 0 NOT NULL,
	`last_totp_step` integer,
	`account_type` text DEFAULT 'email' NOT NULL,
	`pin_hash` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);--> statement-breakpoint
CREATE TABLE `venue_tables` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`location_id` text,
	`floorplan_id` text,
	`floorplan_object_id` text,
	`code` text NOT NULL,
	`name` text,
	`capacity` integer,
	`zone` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`table_kind` text DEFAULT 'structural' NOT NULL,
	`created_for_event_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`location_id`) REFERENCES `locations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`floorplan_id`) REFERENCES `floorplans`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`floorplan_object_id`) REFERENCES `floorplan_objects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_for_event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `venue_tables_tenant_location_idx` ON `venue_tables` (`tenant_id`,`location_id`);--> statement-breakpoint
CREATE INDEX `venue_tables_floorplan_id_idx` ON `venue_tables` (`floorplan_id`);--> statement-breakpoint
CREATE TABLE `warehouse_stock` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`zone_id` text NOT NULL,
	`product_id` text NOT NULL,
	`quantity` integer DEFAULT 0 NOT NULL,
	`qty_reserved` integer DEFAULT 0 NOT NULL,
	`default_quantity` integer,
	`low_threshold` integer,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`zone_id`) REFERENCES `warehouse_zones`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "warehouse_stock_quantity_check" CHECK("warehouse_stock"."quantity" >= 0),
	CONSTRAINT "warehouse_stock_qty_reserved_check" CHECK("warehouse_stock"."qty_reserved" >= 0),
	CONSTRAINT "warehouse_stock_reserved_le_quantity_check" CHECK("warehouse_stock"."qty_reserved" <= "warehouse_stock"."quantity")
);
--> statement-breakpoint
CREATE INDEX `warehouse_stock_zone_idx` ON `warehouse_stock` (`zone_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `warehouse_stock_zone_product_uidx` ON `warehouse_stock` (`zone_id`,`product_id`);--> statement-breakpoint
CREATE INDEX `warehouse_stock_threshold_idx` ON `warehouse_stock` (`tenant_id`,`low_threshold`) WHERE "warehouse_stock"."low_threshold" IS NOT NULL;--> statement-breakpoint
CREATE TABLE `warehouse_zones` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`location_id` text NOT NULL,
	`name` text NOT NULL,
	`active_for_orders` integer DEFAULT true NOT NULL,
	`is_main_warehouse` integer DEFAULT false NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`location_id`) REFERENCES `locations`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "warehouse_zones_active_for_orders_check" CHECK("warehouse_zones"."active_for_orders" IN (0, 1))
);
--> statement-breakpoint
CREATE INDEX `warehouse_zones_tenant_location_idx` ON `warehouse_zones` (`tenant_id`,`location_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `warehouse_zones_tenant_location_name_uidx` ON `warehouse_zones` (`tenant_id`,`location_id`,`name`);--> statement-breakpoint
CREATE UNIQUE INDEX `warehouse_zones_main_per_tenant_uidx` ON `warehouse_zones` (`tenant_id`) WHERE "warehouse_zones"."is_main_warehouse" = 1;