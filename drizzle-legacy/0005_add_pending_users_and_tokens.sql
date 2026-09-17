CREATE TABLE `pending_users` (
  `id` text PRIMARY KEY NOT NULL,
  `email` text NOT NULL UNIQUE,
  `password_hash` text NOT NULL,
  `display_name` text NOT NULL,
  `created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `email_verification_tokens` (
  `id` text PRIMARY KEY NOT NULL,
  `pending_user_id` text NOT NULL REFERENCES `pending_users`(`id`),
  `token_hash` text NOT NULL UNIQUE,
  `expires_at` integer NOT NULL,
  `used_at` integer,
  `created_at` integer NOT NULL
);

