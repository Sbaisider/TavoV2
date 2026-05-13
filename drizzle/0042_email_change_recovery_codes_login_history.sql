-- 0042 — Email change requests + recovery codes 2FA + login history
--
-- email_change_requests : conferma cambio email tramite link al NUOVO indirizzo (token 1h)
-- recovery_codes        : 10 codici monouso di backup per 2FA TOTP
-- login_history         : storico accessi (success/failure, metodo, IP, user-agent)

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
CREATE UNIQUE INDEX `email_change_requests_token_hash_unique` ON `email_change_requests` (`token_hash`);
--> statement-breakpoint
CREATE INDEX `email_change_requests_user_id_idx` ON `email_change_requests` (`user_id`);
--> statement-breakpoint
CREATE TABLE `recovery_codes` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`code_hash` text NOT NULL,
	`used_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `recovery_codes_user_id_idx` ON `recovery_codes` (`user_id`);
--> statement-breakpoint
CREATE INDEX `recovery_codes_code_hash_idx` ON `recovery_codes` (`code_hash`);
--> statement-breakpoint
CREATE TABLE `login_history` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`logged_in_at` integer NOT NULL,
	`method` text NOT NULL,
	`success` integer DEFAULT 1 NOT NULL,
	`ip_address` text,
	`user_agent` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `login_history_user_id_logged_at_idx` ON `login_history` (`user_id`,`logged_in_at`);
