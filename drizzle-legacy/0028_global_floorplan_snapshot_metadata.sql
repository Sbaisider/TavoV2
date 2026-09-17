ALTER TABLE `global_floorplan_layouts` ADD COLUMN `updated_at` TEXT;
--> statement-breakpoint
UPDATE `global_floorplan_layouts`
SET `updated_at` = `created_at`
WHERE `updated_at` IS NULL;
--> statement-breakpoint
CREATE TABLE `__new_global_floorplan_layouts` (
  `id` TEXT PRIMARY KEY NOT NULL,
  `name` TEXT NOT NULL,
  `data` TEXT NOT NULL,
  `created_at` TEXT NOT NULL,
  `updated_at` TEXT NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_global_floorplan_layouts` (`id`, `name`, `data`, `created_at`, `updated_at`)
SELECT `id`, `name`, `data`, `created_at`, `updated_at`
FROM `global_floorplan_layouts`;
--> statement-breakpoint
DROP TABLE `global_floorplan_layouts`;
--> statement-breakpoint
ALTER TABLE `__new_global_floorplan_layouts` RENAME TO `global_floorplan_layouts`;
--> statement-breakpoint
ALTER TABLE `floorplan_assignments` ADD COLUMN `source_layout_id` TEXT REFERENCES `global_floorplan_layouts`(`id`);
--> statement-breakpoint
ALTER TABLE `floorplan_assignments` ADD COLUMN `source_layout_updated_at` TEXT;
--> statement-breakpoint
ALTER TABLE `floorplan_assignments` ADD COLUMN `materialized_floorplan_id` TEXT REFERENCES `floorplans`(`id`);
