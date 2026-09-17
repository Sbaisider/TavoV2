-- Event-only extra tables + live rows: exactly one of venue_table_id / event_extra_table_id.
-- PRAGMA foreign_keys: see src/db/migrate.ts (OFF for whole migrate run on this connection).

CREATE TABLE `event_extra_tables` (
  `id` TEXT PRIMARY KEY NOT NULL,
  `tenant_id` TEXT NOT NULL REFERENCES `tenants`(`id`),
  `event_id` TEXT NOT NULL REFERENCES `events`(`id`),
  `name` TEXT NOT NULL,
  `capacity` INTEGER DEFAULT 4 NOT NULL,
  `zone` TEXT,
  `sort_order` INTEGER DEFAULT 0 NOT NULL,
  `created_at` TEXT NOT NULL,
  `updated_at` TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX `event_extra_tables_event_id_idx` ON `event_extra_tables` (`event_id`);
--> statement-breakpoint
CREATE TABLE `event_table_live_new` (
  `id` TEXT PRIMARY KEY NOT NULL,
  `tenant_id` TEXT NOT NULL REFERENCES `tenants`(`id`),
  `event_id` TEXT NOT NULL REFERENCES `events`(`id`),
  `venue_table_id` TEXT REFERENCES `venue_tables`(`id`),
  `event_extra_table_id` TEXT REFERENCES `event_extra_tables`(`id`) ON DELETE CASCADE,
  `live_status` TEXT DEFAULT 'FREE' NOT NULL,
  `people_count` INTEGER DEFAULT 0 NOT NULL,
  `payers_count` INTEGER DEFAULT 0 NOT NULL,
  `payment_summary` TEXT,
  `pr_name` TEXT,
  `notes` TEXT,
  `guest_name` TEXT,
  `created_at` TEXT NOT NULL,
  `updated_at` TEXT NOT NULL,
  CHECK (
    (`venue_table_id` IS NOT NULL AND `event_extra_table_id` IS NULL)
    OR
    (`venue_table_id` IS NULL AND `event_extra_table_id` IS NOT NULL)
  )
);
--> statement-breakpoint
INSERT INTO `event_table_live_new` (
  `id`,
  `tenant_id`,
  `event_id`,
  `venue_table_id`,
  `event_extra_table_id`,
  `live_status`,
  `people_count`,
  `payers_count`,
  `payment_summary`,
  `pr_name`,
  `notes`,
  `guest_name`,
  `created_at`,
  `updated_at`
)
SELECT
  `id`,
  `tenant_id`,
  `event_id`,
  `venue_table_id`,
  NULL,
  `live_status`,
  `people_count`,
  `payers_count`,
  `payment_summary`,
  `pr_name`,
  `notes`,
  NULL,
  `created_at`,
  `updated_at`
FROM `event_table_live`;
--> statement-breakpoint
DROP TABLE `event_table_live`;
--> statement-breakpoint
ALTER TABLE `event_table_live_new` RENAME TO `event_table_live`;
--> statement-breakpoint
CREATE UNIQUE INDEX `event_table_live_event_venue_uidx`
  ON `event_table_live` (`event_id`, `venue_table_id`)
  WHERE `venue_table_id` IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX `event_table_live_event_extra_uidx`
  ON `event_table_live` (`event_id`, `event_extra_table_id`)
  WHERE `event_extra_table_id` IS NOT NULL;
