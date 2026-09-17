-- 0031 — venue_tables: location_id nullable (tavoli club senza sede)
CREATE TABLE `venue_tables_new` (
  `id` TEXT PRIMARY KEY NOT NULL,
  `tenant_id` TEXT NOT NULL REFERENCES `tenants`(`id`),
  `location_id` TEXT REFERENCES `locations`(`id`),
  `floorplan_id` TEXT REFERENCES `floorplans`(`id`),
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
INSERT INTO `venue_tables_new` SELECT * FROM `venue_tables`;
--> statement-breakpoint
DROP TABLE `venue_tables`;
--> statement-breakpoint
ALTER TABLE `venue_tables_new` RENAME TO `venue_tables`;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `venue_tables_tenant_location_idx` ON `venue_tables` (`tenant_id`, `location_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `venue_tables_floorplan_id_idx` ON `venue_tables` (`floorplan_id`);
