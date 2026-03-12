-- Step 6 hardening: unique format name per tenant.
-- Prevents duplicate format names within the same club.
CREATE UNIQUE INDEX IF NOT EXISTS `formats_tenant_name_unique` ON `formats` (`tenant_id`, `name`);
