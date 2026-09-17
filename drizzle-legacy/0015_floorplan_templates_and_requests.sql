-- Phase 1: Platform-admin floorplan templates and floorplan requests.
-- Templates are platform-level (no tenant). Club floorplans can reference source_template_id.

CREATE TABLE IF NOT EXISTS `floorplan_templates` (
  `id` TEXT PRIMARY KEY NOT NULL,
  `name` TEXT NOT NULL,
  `status` TEXT NOT NULL,
  `canvas_w` INTEGER NOT NULL,
  `canvas_h` INTEGER NOT NULL,
  `document_json` TEXT NOT NULL,
  `created_at` TEXT NOT NULL,
  `updated_at` TEXT NOT NULL
);

--> statement-breakpoint
ALTER TABLE `floorplans` ADD COLUMN `source_template_id` TEXT REFERENCES `floorplan_templates`(`id`);

--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `floorplan_requests` (
  `id` TEXT PRIMARY KEY NOT NULL,
  `tenant_id` TEXT NOT NULL REFERENCES `tenants`(`id`),
  `requested_by_user_id` TEXT NOT NULL REFERENCES `users`(`id`),
  `location_id` TEXT REFERENCES `locations`(`id`),
  `note_from_user` TEXT,
  `status` TEXT NOT NULL,
  `reviewed_at` TEXT,
  `reviewed_by_user_id` TEXT REFERENCES `users`(`id`),
  `note_from_admin` TEXT,
  `assigned_template_id` TEXT REFERENCES `floorplan_templates`(`id`),
  `created_floorplan_id` TEXT REFERENCES `floorplans`(`id`),
  `created_at` TEXT NOT NULL
);
