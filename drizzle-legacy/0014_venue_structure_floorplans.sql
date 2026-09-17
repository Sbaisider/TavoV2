-- Step 7: Venue structure & floorplan foundation.
-- Extend locations with slug, kind, is_active, updated_at.
-- Add floorplans, floorplan_objects, venue_tables.

-- Locations: add new columns (keep timezone/address for backward compatibility)
ALTER TABLE `locations` ADD COLUMN `slug` TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE `locations` ADD COLUMN `kind` TEXT;
--> statement-breakpoint
ALTER TABLE `locations` ADD COLUMN `is_active` INTEGER NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE `locations` ADD COLUMN `updated_at` TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
UPDATE `locations` SET `slug` = replace(lower(`name`), ' ', '-'), `updated_at` = `created_at` WHERE length(ifnull(`updated_at`,'')) = 0;

--> statement-breakpoint
-- Unique location name per tenant
CREATE UNIQUE INDEX IF NOT EXISTS `locations_tenant_name_unique` ON `locations` (`tenant_id`, `name`);

--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `floorplans` (
  `id` TEXT PRIMARY KEY NOT NULL,
  `tenant_id` TEXT NOT NULL REFERENCES `tenants`(`id`),
  `location_id` TEXT NOT NULL REFERENCES `locations`(`id`),
  `name` TEXT NOT NULL,
  `version` TEXT NOT NULL,
  `width` INTEGER NOT NULL,
  `height` INTEGER NOT NULL,
  `background_image` TEXT,
  `is_active` INTEGER NOT NULL DEFAULT 1,
  `created_at` TEXT NOT NULL,
  `updated_at` TEXT NOT NULL
);

--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `floorplan_objects` (
  `id` TEXT PRIMARY KEY NOT NULL,
  `tenant_id` TEXT NOT NULL REFERENCES `tenants`(`id`),
  `floorplan_id` TEXT NOT NULL REFERENCES `floorplans`(`id`),
  `type` TEXT NOT NULL,
  `x` INTEGER NOT NULL,
  `y` INTEGER NOT NULL,
  `width` INTEGER NOT NULL,
  `height` INTEGER NOT NULL,
  `rotation` INTEGER NOT NULL DEFAULT 0,
  `label` TEXT,
  `meta_json` TEXT,
  `created_at` TEXT NOT NULL,
  `updated_at` TEXT NOT NULL
);

--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `venue_tables` (
  `id` TEXT PRIMARY KEY NOT NULL,
  `tenant_id` TEXT NOT NULL REFERENCES `tenants`(`id`),
  `floorplan_id` TEXT NOT NULL REFERENCES `floorplans`(`id`),
  `floorplan_object_id` TEXT REFERENCES `floorplan_objects`(`id`),
  `code` TEXT NOT NULL,
  `name` TEXT,
  `capacity` INTEGER,
  `zone` TEXT,
  `sort_order` INTEGER NOT NULL DEFAULT 0,
  `is_active` INTEGER NOT NULL DEFAULT 1,
  `created_at` TEXT NOT NULL,
  `updated_at` TEXT NOT NULL
);

--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `venue_tables_floorplan_code_unique` ON `venue_tables` (`floorplan_id`, `code`);
