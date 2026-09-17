-- Event operational: table reservations (per event; club config stays in venue_tables/floorplans)
CREATE TABLE "table_reservations" (
  "id" text PRIMARY KEY NOT NULL,
  "tenant_id" text NOT NULL REFERENCES "tenants"("id"),
  "event_id" text NOT NULL REFERENCES "events"("id"),
  "venue_table_id" text NOT NULL REFERENCES "venue_tables"("id"),
  "guest_name" text,
  "pax" integer DEFAULT 0 NOT NULL,
  "status" text DEFAULT 'RESERVED' NOT NULL,
  "notes" text,
  "created_at" text NOT NULL,
  "updated_at" text NOT NULL
);
