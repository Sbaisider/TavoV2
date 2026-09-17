CREATE TABLE IF NOT EXISTS `global_floorplan_layouts` (
  `id` TEXT PRIMARY KEY NOT NULL,
  `name` TEXT NOT NULL,
  `data` TEXT NOT NULL,
  `created_at` TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `floorplan_assignments` (
  `id` TEXT PRIMARY KEY NOT NULL,
  `tenant_id` TEXT NOT NULL REFERENCES `tenants`(`id`),
  `location_id` TEXT NOT NULL REFERENCES `locations`(`id`),
  `layout_id` TEXT REFERENCES `global_floorplan_layouts`(`id`),
  `is_active` INTEGER NOT NULL DEFAULT 0,
  `updated_at` TEXT NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `floorplan_assignments_tenant_location_uidx` ON `floorplan_assignments` (`tenant_id`, `location_id`);
