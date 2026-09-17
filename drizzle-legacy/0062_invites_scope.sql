ALTER TABLE `invites` ADD `scope_type` text DEFAULT 'ALL' NOT NULL;
--> statement-breakpoint
ALTER TABLE `invites` ADD `scope_location_ids_json` text;
