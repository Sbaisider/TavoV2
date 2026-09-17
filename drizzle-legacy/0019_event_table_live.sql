-- Step 8: Live table state per (event, table). One row per (event_id, venue_table_id).
CREATE TABLE "event_table_live" (
  "id" text PRIMARY KEY NOT NULL,
  "tenant_id" text NOT NULL REFERENCES "tenants"("id"),
  "event_id" text NOT NULL REFERENCES "events"("id"),
  "venue_table_id" text NOT NULL REFERENCES "venue_tables"("id"),
  "live_status" text DEFAULT 'FREE' NOT NULL,
  "people_count" integer DEFAULT 0 NOT NULL,
  "payers_count" integer DEFAULT 0 NOT NULL,
  "payment_summary" text,
  "pr_name" text,
  "notes" text,
  "created_at" text NOT NULL,
  "updated_at" text NOT NULL
);
