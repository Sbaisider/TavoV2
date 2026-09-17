-- Rebuild pending_users table to add a default for created_at
PRAGMA foreign_keys=OFF;
--> statement-breakpoint
ALTER TABLE `pending_users` RENAME TO `pending_users_old`;
--> statement-breakpoint
CREATE TABLE `pending_users` (
  `id` text PRIMARY KEY NOT NULL,
  `email` text NOT NULL UNIQUE,
  `password_hash` text NOT NULL,
  `display_name` text NOT NULL,
  `created_at` integer NOT NULL DEFAULT (strftime('%s','now') * 1000)
);
--> statement-breakpoint
INSERT INTO `pending_users` (`id`, `email`, `password_hash`, `display_name`, `created_at`)
SELECT `id`, `email`, `password_hash`, `display_name`, COALESCE(`created_at`, strftime('%s','now') * 1000)
FROM `pending_users_old`;
--> statement-breakpoint
DROP TABLE `pending_users_old`;
--> statement-breakpoint

-- Rebuild email_verification_tokens table to add a default for created_at
ALTER TABLE `email_verification_tokens` RENAME TO `email_verification_tokens_old`;
--> statement-breakpoint
CREATE TABLE `email_verification_tokens` (
  `id` text PRIMARY KEY NOT NULL,
  `pending_user_id` text NOT NULL REFERENCES `pending_users`(`id`),
  `token_hash` text NOT NULL UNIQUE,
  `expires_at` integer NOT NULL,
  `used_at` integer,
  `created_at` integer NOT NULL DEFAULT (strftime('%s','now') * 1000)
);
--> statement-breakpoint
INSERT INTO `email_verification_tokens` (`id`, `pending_user_id`, `token_hash`, `expires_at`, `used_at`, `created_at`)
SELECT `id`, `pending_user_id`, `token_hash`, `expires_at`, `used_at`, COALESCE(`created_at`, strftime('%s','now') * 1000)
FROM `email_verification_tokens_old`;
--> statement-breakpoint
DROP TABLE `email_verification_tokens_old`;
--> statement-breakpoint
PRAGMA foreign_keys=ON;

