-- Step 6 final: referential integrity for events.format_id with ON DELETE SET NULL.
-- SQLite cannot ALTER a column's FK behavior; we recreate the table and copy data.
-- Preserves: all columns, data, and the one-open-per-tenant partial unique index.

-- 1. New table with format_id FK ON DELETE SET NULL
CREATE TABLE `events_new` (
  `id` TEXT PRIMARY KEY NOT NULL,
  `tenant_id` TEXT NOT NULL REFERENCES `tenants`(`id`),
  `format_id` TEXT REFERENCES `formats`(`id`) ON DELETE SET NULL,
  `location_id` TEXT NOT NULL REFERENCES `locations`(`id`),
  `name` TEXT NOT NULL,
  `date_start` TEXT NOT NULL,
  `date_end` TEXT NOT NULL,
  `status` TEXT NOT NULL,
  `visibility` TEXT NOT NULL,
  `public_url_token` TEXT,
  `currency` TEXT NOT NULL,
  `created_at` TEXT NOT NULL
);
--> statement-breakpoint
-- 2. Copy existing rows
INSERT INTO `events_new` (`id`, `tenant_id`, `format_id`, `location_id`, `name`, `date_start`, `date_end`, `status`, `visibility`, `public_url_token`, `currency`, `created_at`)
SELECT `id`, `tenant_id`, `format_id`, `location_id`, `name`, `date_start`, `date_end`, `status`, `visibility`, `public_url_token`, `currency`, `created_at` FROM `events`;
--> statement-breakpoint
-- 3. Drop old table (index events_one_open_per_tenant is dropped with it)
DROP TABLE `events`;
--> statement-breakpoint
-- 4. Rename new table to events
ALTER TABLE `events_new` RENAME TO `events`;
--> statement-breakpoint
-- 5. Restore one-open-per-tenant partial unique index
CREATE UNIQUE INDEX IF NOT EXISTS `events_one_open_per_tenant` ON `events` (`tenant_id`) WHERE `status` = 'open';
