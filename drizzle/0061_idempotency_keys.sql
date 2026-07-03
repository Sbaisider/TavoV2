CREATE TABLE IF NOT EXISTS `idempotency_keys` (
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
CREATE UNIQUE INDEX IF NOT EXISTS `idempotency_keys_scope_key_unique` ON `idempotency_keys` (`tenant_id`,`scope`,`idem_key`);
