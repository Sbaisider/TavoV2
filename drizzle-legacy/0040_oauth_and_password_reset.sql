-- 0040 — OAuth (Google / Apple / Microsoft) + Password reset
--
-- Tre tabelle nuove:
--   oauth_accounts          — link tra users e provider (un utente puo' avere piu' provider)
--   oauth_states            — state CSRF + PKCE code_verifier (riga monouso, breve durata)
--   password_reset_tokens   — token monouso per /password/reset
--
-- users.password_hash resta NOT NULL: per utenti registrati solo via OAuth viene
-- inserito un placeholder con prefisso "oauth-only:" che bcrypt.compare non
-- accettera' mai (il rebuild della tabella per renderlo nullable in SQLite e'
-- piu' costoso e rischioso del workaround del placeholder).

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
CREATE UNIQUE INDEX `oauth_accounts_provider_sub_uidx` ON `oauth_accounts` (`provider`,`provider_account_id`);
--> statement-breakpoint
CREATE INDEX `oauth_accounts_user_id_idx` ON `oauth_accounts` (`user_id`);
--> statement-breakpoint
CREATE TABLE `oauth_states` (
	`state` text PRIMARY KEY NOT NULL,
	`provider` text NOT NULL,
	`code_verifier` text NOT NULL,
	`redirect_to` text,
	`intent` text NOT NULL,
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
CREATE UNIQUE INDEX `password_reset_tokens_token_hash_unique` ON `password_reset_tokens` (`token_hash`);
--> statement-breakpoint
CREATE INDEX `password_reset_tokens_user_id_idx` ON `password_reset_tokens` (`user_id`);
