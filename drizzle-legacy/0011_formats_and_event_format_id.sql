-- Step 6: Format entity (organizational container for Serata).
-- Spec §8.2: Format is tenant-scoped; id, tenant_id, name, optional description.
CREATE TABLE IF NOT EXISTS `formats` (
  `id` TEXT PRIMARY KEY NOT NULL,
  `tenant_id` TEXT NOT NULL REFERENCES `tenants`(`id`),
  `name` TEXT NOT NULL,
  `description` TEXT,
  `created_at` TEXT NOT NULL
);
--> statement-breakpoint
-- Link Event (Serata) to Format; nullable for backward compatibility with existing events.
ALTER TABLE `events` ADD COLUMN `format_id` TEXT REFERENCES `formats`(`id`);
