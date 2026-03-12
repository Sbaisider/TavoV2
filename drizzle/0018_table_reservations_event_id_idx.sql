-- Index for listing reservations by event (central query path).
CREATE INDEX IF NOT EXISTS `table_reservations_event_id_idx` ON `table_reservations` (`event_id`);
