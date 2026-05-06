-- Step 12C deprecato: rimozione binario B (floorplan_layouts / floorplan_layout_tables).
-- Il dominio floorplan operativo e' gestito dal binario A:
--   global_floorplan_layouts (template editoriali) +
--   admin-floorplan-assignment.service (materializzazione per club) +
--   floorplans / floorplan_objects / venue_tables (runtime).
-- Vedi docs/IMPLEMENTATION_ROADMAP.md (Step 12A/12B/12C marcati come deprecati).

DROP INDEX IF EXISTS `floorplan_layout_tables_layout_id_idx`;
--> statement-breakpoint
DROP INDEX IF EXISTS `floorplan_layout_tables_tenant_id_idx`;
--> statement-breakpoint
DROP TABLE IF EXISTS `floorplan_layout_tables`;
--> statement-breakpoint
DROP INDEX IF EXISTS `floorplan_layouts_tenant_id_idx`;
--> statement-breakpoint
DROP INDEX IF EXISTS `floorplan_layouts_status_idx`;
--> statement-breakpoint
DROP TABLE IF EXISTS `floorplan_layouts`;
