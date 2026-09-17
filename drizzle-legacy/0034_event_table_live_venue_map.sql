-- 0034 — event_table_live: posizione runtime mappa serata per tavoli sede (non floorplan strutturale)
ALTER TABLE `event_table_live` ADD `map_canvas_x` INTEGER;
--> statement-breakpoint
ALTER TABLE `event_table_live` ADD `map_canvas_y` INTEGER;
--> statement-breakpoint
ALTER TABLE `event_table_live` ADD `map_canvas_w` INTEGER;
--> statement-breakpoint
ALTER TABLE `event_table_live` ADD `map_canvas_h` INTEGER;
--> statement-breakpoint
ALTER TABLE `event_table_live` ADD `map_canvas_rotation` INTEGER DEFAULT 0;
