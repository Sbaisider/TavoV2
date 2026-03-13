-- Requests-only mode: table_requests (no venueTableId)
-- Represents demand for tables when no floorplan exists for the event location.

CREATE TABLE IF NOT EXISTS "table_requests" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "tenant_id" TEXT NOT NULL REFERENCES "tenants"("id"),
  "event_id" TEXT NOT NULL REFERENCES "events"("id"),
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

CREATE INDEX IF NOT EXISTS "table_requests_event_id_idx"
ON "table_requests" ("event_id");

