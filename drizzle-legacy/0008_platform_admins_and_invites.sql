-- Platform admins (for console/admin access)
CREATE TABLE `platform_admins` (
  `user_id` text PRIMARY KEY NOT NULL REFERENCES `users`(`id`),
  `created_at` text NOT NULL
);
--> statement-breakpoint
-- Invites (email-nominative, tokenHash, maxUses=1)
CREATE TABLE `invites` (
  `id` text PRIMARY KEY NOT NULL,
  `tenant_id` text NOT NULL REFERENCES `tenants`(`id`),
  `email` text NOT NULL,
  `role` text NOT NULL,
  `token_hash` text NOT NULL UNIQUE,
  `expires_at` integer NOT NULL,
  `max_uses` integer NOT NULL DEFAULT 1,
  `uses_count` integer NOT NULL DEFAULT 0,
  `revoked_at` integer,
  `created_at` integer NOT NULL,
  `created_by_user_id` text NOT NULL REFERENCES `users`(`id`)
);
