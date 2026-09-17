-- Ensure at most one PENDING floorplan request per tenant.
-- This matches Step 11 invariant: a tenant cannot have more than one pending request.

CREATE UNIQUE INDEX IF NOT EXISTS floorplan_requests_one_pending_per_tenant
ON floorplan_requests(tenant_id)
WHERE status = 'PENDING';

