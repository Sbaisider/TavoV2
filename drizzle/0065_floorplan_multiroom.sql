-- Migration 0065 — serata multi-piantina (stanze) (2026-07-05)
--
-- Una sede può avere PIÙ piantine attive contemporaneamente (una per "stanza",
-- es. Bohemia → Main + Musa). Il vincolo di unicità delle assegnazioni passa da
-- (tenant, sede) a (tenant, sede, layout): una assegnazione per stanza/layout.
-- Il dato esistente (1 assegnazione per sede, layout_id valorizzato) resta valido.
DROP INDEX IF EXISTS `floorplan_assignments_tenant_location_uidx`;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `floorplan_assignments_tenant_location_layout_uidx` ON `floorplan_assignments` (`tenant_id`,`location_id`,`layout_id`);
