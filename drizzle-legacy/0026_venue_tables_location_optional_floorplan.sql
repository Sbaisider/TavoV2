-- =============================================================================
-- 0026 — venue_tables: location_id NOT NULL, floorplan_id nullable (SQLite rebuild)
-- =============================================================================
--
-- Assunzioni sui dati (pre-0026):
--   - Ogni riga in venue_tables ha floorplan_id NOT NULL (schema 0014).
--   - I dati possono essere incoerenti solo se in passato sono stati scritti con
--     foreign_keys disattivate (floorplan mancante, tenant_id diverso, ecc.).
--
-- Foreign keys in entrata (es. table_reservations, event_table_live) impediscono
-- DROP TABLE venue_tables se foreign_keys=ON. In questo file NON ci si affida a
-- PRAGMA foreign_keys: il runner Drizzle apre una transazione (BEGIN) prima degli
-- statement; in SQLite le modifiche a foreign_keys dentro una transazione attiva
-- sono ignorate. La disattivazione controllata avviene in src/db/migrate.ts
-- (PRAGMA foreign_keys=OFF sul connection, prima di migrate()), poi si ripristina ON.
--
-- Se esegui questo SQL a mano: impostare foreign_keys=OFF sullo stesso connection
-- prima del DROP, oppure fallirà con FK entranti.
--
-- Backfill: nessuna riga persa in silenzio — si fallisce con CHECK se:
--   (A) esiste venue_tables senza catena valida floorplan + location per lo stesso tenant;
--   (B) il numero di righe copiate non coincide con venue_tables.
-- =============================================================================

DROP INDEX IF EXISTS `venue_tables_floorplan_code_unique`;
--> statement-breakpoint
CREATE TABLE `venue_tables_new` (
  `id` TEXT PRIMARY KEY NOT NULL,
  `tenant_id` TEXT NOT NULL REFERENCES `tenants`(`id`),
  `location_id` TEXT NOT NULL REFERENCES `locations`(`id`),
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
CREATE TEMP TABLE `_0026_guard_invalid_floorplan` (`bad_rows` INTEGER NOT NULL CHECK (`bad_rows` = 0));
--> statement-breakpoint
INSERT INTO `_0026_guard_invalid_floorplan` (`bad_rows`)
SELECT COUNT(*)
FROM `venue_tables` vt
WHERE NOT EXISTS (
  SELECT 1
  FROM `floorplans` fp
  INNER JOIN `locations` loc ON loc.`id` = fp.`location_id` AND loc.`tenant_id` = vt.`tenant_id`
  WHERE fp.`id` = vt.`floorplan_id`
    AND fp.`tenant_id` = vt.`tenant_id`
);
--> statement-breakpoint
INSERT INTO `venue_tables_new` (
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
  `updated_at`
)
SELECT
  vt.`id`,
  vt.`tenant_id`,
  fp.`location_id`,
  vt.`floorplan_id`,
  vt.`floorplan_object_id`,
  vt.`code`,
  vt.`name`,
  vt.`capacity`,
  vt.`zone`,
  vt.`sort_order`,
  vt.`is_active`,
  vt.`created_at`,
  vt.`updated_at`
FROM `venue_tables` vt
INNER JOIN `floorplans` fp ON fp.`id` = vt.`floorplan_id` AND fp.`tenant_id` = vt.`tenant_id`
INNER JOIN `locations` loc ON loc.`id` = fp.`location_id` AND loc.`tenant_id` = vt.`tenant_id`;
--> statement-breakpoint
CREATE TEMP TABLE `_0026_guard_rowcount` (`delta` INTEGER NOT NULL CHECK (`delta` = 0));
--> statement-breakpoint
INSERT INTO `_0026_guard_rowcount` (`delta`)
SELECT ABS((SELECT COUNT(*) FROM `venue_tables`) - (SELECT COUNT(*) FROM `venue_tables_new`));
--> statement-breakpoint
DROP TABLE `venue_tables`;
--> statement-breakpoint
ALTER TABLE `venue_tables_new` RENAME TO `venue_tables`;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `venue_tables_tenant_location_idx` ON `venue_tables` (`tenant_id`, `location_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `venue_tables_floorplan_id_idx` ON `venue_tables` (`floorplan_id`);
--> statement-breakpoint
DROP TABLE IF EXISTS `_0026_guard_invalid_floorplan`;
--> statement-breakpoint
DROP TABLE IF EXISTS `_0026_guard_rowcount`;
