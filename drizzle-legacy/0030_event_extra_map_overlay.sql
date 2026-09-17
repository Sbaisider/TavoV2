-- Overlay mappa serata per tavoli extra: coordinate nel canvas della piantina (non altera floorplan sede).
ALTER TABLE `event_extra_tables` ADD COLUMN `map_canvas_x` INTEGER;
--> statement-breakpoint
ALTER TABLE `event_extra_tables` ADD COLUMN `map_canvas_y` INTEGER;
--> statement-breakpoint
ALTER TABLE `event_extra_tables` ADD COLUMN `map_canvas_w` INTEGER;
--> statement-breakpoint
ALTER TABLE `event_extra_tables` ADD COLUMN `map_canvas_h` INTEGER;
--> statement-breakpoint
ALTER TABLE `event_extra_tables` ADD COLUMN `map_canvas_rotation` INTEGER DEFAULT 0;
