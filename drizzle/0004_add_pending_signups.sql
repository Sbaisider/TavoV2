CREATE TABLE `pending_signups` (
  `id` text PRIMARY KEY NOT NULL,
  `email` text NOT NULL UNIQUE,
  `display_name` text NOT NULL,
  `password_hash` text NOT NULL,
  `token_hash` text NOT NULL UNIQUE,
  `expires_at` integer NOT NULL,
  `created_at` integer NOT NULL,
  `consumed_at` integer
);
