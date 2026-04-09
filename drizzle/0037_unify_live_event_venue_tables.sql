-- Unify event-only "extra" tables into venue_tables (table_kind=live_event) and event_table_live (venue only).
-- Reuses each former event_extra_tables.id as the new venue_tables.id to keep references stable.
PRAGMA foreign_keys = OFF;

ALTER TABLE `venue_tables` ADD COLUMN `table_kind` text NOT NULL DEFAULT 'structural';
ALTER TABLE `venue_tables` ADD COLUMN `created_for_event_id` text REFERENCES `events`(`id`) ON DELETE SET NULL;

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

UPDATE `event_table_live`
SET
  `venue_table_id` = `event_extra_table_id`,
  `event_extra_table_id` = NULL
WHERE `event_extra_table_id` IS NOT NULL;

UPDATE `event_table_live` AS `live`
SET
  `map_canvas_x` = COALESCE(`live`.`map_canvas_x`, `ex`.`map_canvas_x`),
  `map_canvas_y` = COALESCE(`live`.`map_canvas_y`, `ex`.`map_canvas_y`),
  `map_canvas_w` = COALESCE(`live`.`map_canvas_w`, `ex`.`map_canvas_w`),
  `map_canvas_h` = COALESCE(`live`.`map_canvas_h`, `ex`.`map_canvas_h`),
  `map_canvas_rotation` = COALESCE(`live`.`map_canvas_rotation`, `ex`.`map_canvas_rotation`)
FROM `event_extra_tables` AS `ex`
WHERE `live`.`venue_table_id` = `ex`.`id` AND `live`.`event_id` = `ex`.`event_id`;

INSERT INTO `event_table_live` (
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
  NULL,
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
FROM `event_extra_tables` `ex`
WHERE NOT EXISTS (
  SELECT 1 FROM `event_table_live` `live`
  WHERE `live`.`event_id` = `ex`.`event_id` AND `live`.`venue_table_id` = `ex`.`id`
);

ALTER TABLE `event_table_live` DROP COLUMN `event_extra_table_id`;

DROP TABLE `event_extra_tables`;

PRAGMA foreign_keys = ON;
