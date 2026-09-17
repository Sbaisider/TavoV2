-- Step 4: At most one open event per tenant (enforce in DB).
-- Application must use allowed status transitions; this guard prevents duplicate open events.
CREATE UNIQUE INDEX IF NOT EXISTS `events_one_open_per_tenant` ON `events` (`tenant_id`) WHERE `status` = 'open';
