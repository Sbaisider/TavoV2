-- Rebuild email_verification_tokens so pending_user_id FK has ON DELETE CASCADE.
-- Existing DBs still need the code fix (delete tokens before pending_user); this is optional hardening.
PRAGMA foreign_keys=OFF;
--> statement-breakpoint
ALTER TABLE `email_verification_tokens` RENAME TO `email_verification_tokens_old`;
--> statement-breakpoint
CREATE TABLE `email_verification_tokens` (
  `id` text PRIMARY KEY NOT NULL,
  `pending_user_id` text NOT NULL REFERENCES `pending_users`(`id`) ON DELETE CASCADE,
  `token_hash` text NOT NULL UNIQUE,
  `expires_at` integer NOT NULL,
  `used_at` integer,
  `created_at` integer NOT NULL DEFAULT (strftime('%s','now') * 1000)
);
--> statement-breakpoint
INSERT INTO `email_verification_tokens` (`id`, `pending_user_id`, `token_hash`, `expires_at`, `used_at`, `created_at`)
SELECT `id`, `pending_user_id`, `token_hash`, `expires_at`, `used_at`, `created_at`
FROM `email_verification_tokens_old`;
--> statement-breakpoint
DROP TABLE `email_verification_tokens_old`;
--> statement-breakpoint
PRAGMA foreign_keys=ON;
