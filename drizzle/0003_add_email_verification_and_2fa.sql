-- Email verification and 2FA / lockout on users
ALTER TABLE `users` ADD COLUMN `email_verified_at` integer;
--> statement-breakpoint
ALTER TABLE `users` ADD COLUMN `email_verify_token_hash` text;
--> statement-breakpoint
ALTER TABLE `users` ADD COLUMN `email_verify_token_expires_at` integer;
--> statement-breakpoint
ALTER TABLE `users` ADD COLUMN `totp_enabled` integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE `users` ADD COLUMN `totp_secret_enc` text;
--> statement-breakpoint
ALTER TABLE `users` ADD COLUMN `totp_verified_at` integer;
--> statement-breakpoint
ALTER TABLE `users` ADD COLUMN `failed_login_count` integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE `users` ADD COLUMN `locked_until` integer;
--> statement-breakpoint
ALTER TABLE `users` ADD COLUMN `last_login_at` integer;
--> statement-breakpoint
CREATE TABLE `auth_challenges` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text NOT NULL REFERENCES `users`(`id`),
  `type` text NOT NULL,
  `expires_at` integer NOT NULL,
  `consumed_at` integer,
  `created_at` integer NOT NULL
);
