-- Add slug to tenants (unique); backfill existing rows with id so unique constraint holds
ALTER TABLE `tenants` ADD COLUMN `slug` text DEFAULT '' NOT NULL;
--> statement-breakpoint
UPDATE `tenants` SET `slug` = `id` WHERE `slug` = '';
--> statement-breakpoint
CREATE UNIQUE INDEX `tenants_slug_unique` ON `tenants` (`slug`);
