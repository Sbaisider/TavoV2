-- Recreate table_requests: created by 0022 (+0023 created_by_user_id) but dropped
-- by hand outside the migration system, while schema.ts and the API still use it.
-- Definition matches schema.ts (0022 + 0023 combined). IF NOT EXISTS keeps this
-- a no-op on databases where the table was never dropped.

CREATE TABLE IF NOT EXISTS "table_requests" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "tenant_id" TEXT NOT NULL REFERENCES "tenants"("id"),
  "event_id" TEXT NOT NULL REFERENCES "events"("id"),
  "created_by_user_id" TEXT REFERENCES "users"("id"),
  "guest_name" TEXT,
  "people_count" INTEGER NOT NULL DEFAULT 0,
  "requested_zone" TEXT,
  "pr_name" TEXT,
  "expected_arrival" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "notes" TEXT,
  "created_at" TEXT NOT NULL,
  "updated_at" TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "table_requests_event_id_idx"
ON "table_requests" ("event_id");
