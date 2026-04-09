-- Unify event-only "extra" tables into venue_tables (table_kind=live_event) and event_table_live (venue only).
--
-- Perché NON usare ALTER TABLE ... DROP COLUMN event_extra_table_id:
-- la tabella creata in 0029 include un CHECK che referenzia event_extra_table_id; SQLite rifiuta
-- di ricostruire lo schema eliminando quella colonna finché il CHECK esiste → errore
-- "error in table event_table_live after drop column: no such column: event_extra_table_id".
--
-- Strategia: ricostruire event_table_live come event_table_live_new (senza CHECK né extra),
-- copiare i dati con venue_table_id canonico = COALESCE(event_extra_table_id, venue_table_id),
-- droppare la vecchia tabella, rinominare.
--
-- Reuses each former event_extra_tables.id as the new venue_tables.id to keep references stable.
-- PRAGMA foreign_keys: see src/db/migrate.ts (OFF for whole migrate run on this connection).

PRAGMA foreign_keys = OFF;
--> statement-breakpoint
ALTER TABLE `venue_tables` ADD COLUMN `table_kind` text NOT NULL DEFAULT 'structural';
--> statement-breakpoint
ALTER TABLE `venue_tables` ADD COLUMN `created_for_event_id` text REFERENCES `events`(`id`) ON DELETE SET NULL;
--> statement-breakpoint
INSERT INTO `venue_tables` (
  `id`,
  `tenant_id`,
  `location_id`,
  `floorplan_id`,
  `floorplan_object_id`,
  `code`,
  `name`,
  `capacity`,
  `zone`,
  `sort_order`,
  `is_active`,
  `created_at`,
  `updated_at`,
  `table_kind`,
  `created_for_event_id`
)
SELECT
  e.`id`,
  e.`tenant_id`,
  (SELECT `location_id` FROM `events` WHERE `events`.`id` = e.`event_id`),
  NULL,
  NULL,
  'L' || REPLACE(e.`id`, '-', ''),
  e.`name`,
  e.`capacity`,
  e.`zone`,
  e.`sort_order`,
  1,
  e.`created_at`,
  e.`updated_at`,
  'live_event',
  e.`event_id`
FROM `event_extra_tables` e
WHERE NOT EXISTS (SELECT 1 FROM `venue_tables` v WHERE v.`id` = e.`id`);
--> statement-breakpoint
CREATE TABLE `event_table_live_new` (
  `id` TEXT PRIMARY KEY NOT NULL,
  `tenant_id` TEXT NOT NULL REFERENCES `tenants`(`id`),
  `event_id` TEXT NOT NULL REFERENCES `events`(`id`),
  `venue_table_id` TEXT NOT NULL REFERENCES `venue_tables`(`id`),
  `live_status` TEXT NOT NULL DEFAULT 'FREE',
  `people_count` INTEGER NOT NULL DEFAULT 0,
  `payers_count` INTEGER NOT NULL DEFAULT 0,
  `payment_summary` TEXT,
  `pr_name` TEXT,
  `notes` TEXT,
  `guest_name` TEXT,
  `map_canvas_x` INTEGER,
  `map_canvas_y` INTEGER,
  `map_canvas_w` INTEGER,
  `map_canvas_h` INTEGER,
  `map_canvas_rotation` INTEGER DEFAULT 0,
  `created_at` TEXT NOT NULL,
  `updated_at` TEXT NOT NULL
);
--> statement-breakpoint
INSERT INTO `event_table_live_new` (
  `id`,
  `tenant_id`,
  `event_id`,
  `venue_table_id`,
  `live_status`,
  `people_count`,
  `payers_count`,
  `payment_summary`,
  `pr_name`,
  `notes`,
  `guest_name`,
  `map_canvas_x`,
  `map_canvas_y`,
  `map_canvas_w`,
  `map_canvas_h`,
  `map_canvas_rotation`,
  `created_at`,
  `updated_at`
)
SELECT
  `live`.`id`,
  `live`.`tenant_id`,
  `live`.`event_id`,
  COALESCE(`live`.`event_extra_table_id`, `live`.`venue_table_id`) AS `venue_table_id`,
  `live`.`live_status`,
  `live`.`people_count`,
  `live`.`payers_count`,
  `live`.`payment_summary`,
  `live`.`pr_name`,
  `live`.`notes`,
  `live`.`guest_name`,
  COALESCE(`live`.`map_canvas_x`, `ex`.`map_canvas_x`),
  COALESCE(`live`.`map_canvas_y`, `ex`.`map_canvas_y`),
  COALESCE(`live`.`map_canvas_w`, `ex`.`map_canvas_w`),
  COALESCE(`live`.`map_canvas_h`, `ex`.`map_canvas_h`),
  COALESCE(`live`.`map_canvas_rotation`, `ex`.`map_canvas_rotation`, 0),
  `live`.`created_at`,
  `live`.`updated_at`
FROM `event_table_live` AS `live`
LEFT JOIN `event_extra_tables` AS `ex`
  ON `ex`.`id` = `live`.`event_extra_table_id`
 AND `ex`.`event_id` = `live`.`event_id`;
--> statement-breakpoint
INSERT INTO `event_table_live_new` (
  `id`,
  `tenant_id`,
  `event_id`,
  `venue_table_id`,
  `live_status`,
  `people_count`,
  `payers_count`,
  `payment_summary`,
  `pr_name`,
  `notes`,
  `guest_name`,
  `map_canvas_x`,
  `map_canvas_y`,
  `map_canvas_w`,
  `map_canvas_h`,
  `map_canvas_rotation`,
  `created_at`,
  `updated_at`
)
SELECT
  lower(hex(randomblob(16))),
  `ex`.`tenant_id`,
  `ex`.`event_id`,
  `ex`.`id`,
  'FREE',
  0,
  0,
  NULL,
  NULL,
  NULL,
  NULL,
  `ex`.`map_canvas_x`,
  `ex`.`map_canvas_y`,
  `ex`.`map_canvas_w`,
  `ex`.`map_canvas_h`,
  IFNULL(`ex`.`map_canvas_rotation`, 0),
  `ex`.`created_at`,
  `ex`.`updated_at`
FROM `event_extra_tables` AS `ex`
WHERE NOT EXISTS (
  SELECT 1
  FROM `event_table_live_new` AS `n`
  WHERE `n`.`event_id` = `ex`.`event_id` AND `n`.`venue_table_id` = `ex`.`id`
);
--> statement-breakpoint
DROP TABLE `event_table_live`;
--> statement-breakpoint
ALTER TABLE `event_table_live_new` RENAME TO `event_table_live`;
--> statement-breakpoint
CREATE UNIQUE INDEX `event_table_live_event_venue_uidx`
  ON `event_table_live` (`event_id`, `venue_table_id`);
--> statement-breakpoint
DROP TABLE `event_extra_tables`;
--> statement-breakpoint
PRAGMA foreign_keys = ON;
