-- Step 12A-12B: Admin floorplan layout domain (official template per tenant, JSON source of truth).
CREATE TABLE IF NOT EXISTS "floorplan_layouts" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "tenant_id" TEXT NOT NULL REFERENCES "tenants"("id"),
  "version" INTEGER NOT NULL,
  "status" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "layout_json" TEXT NOT NULL,
  "source_request_id" TEXT REFERENCES "floorplan_requests"("id"),
  "created_by_user_id" TEXT NOT NULL REFERENCES "users"("id"),
  "published_at" TEXT,
  "archived_at" TEXT,
  "created_at" TEXT NOT NULL,
  "updated_at" TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "floorplan_layouts_tenant_id_idx" ON "floorplan_layouts" ("tenant_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "floorplan_layouts_status_idx" ON "floorplan_layouts" ("status");
--> statement-breakpoint
-- Only one published layout per tenant at a time.
CREATE UNIQUE INDEX IF NOT EXISTS "floorplan_layouts_one_published_per_tenant"
  ON "floorplan_layouts" ("tenant_id") WHERE "status" = 'published';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "floorplan_layout_tables" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "tenant_id" TEXT NOT NULL REFERENCES "tenants"("id"),
  "floorplan_layout_id" TEXT NOT NULL REFERENCES "floorplan_layouts"("id"),
  "object_id" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "zone_id" TEXT,
  "zone_name" TEXT,
  "capacity" INTEGER NOT NULL,
  "shape" TEXT NOT NULL,
  "base_x" INTEGER NOT NULL,
  "base_y" INTEGER NOT NULL,
  "width" INTEGER NOT NULL,
  "height" INTEGER NOT NULL,
  "rotation" INTEGER NOT NULL,
  "is_active" INTEGER NOT NULL DEFAULT 1,
  "created_at" TEXT NOT NULL,
  "updated_at" TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "floorplan_layout_tables_layout_id_idx" ON "floorplan_layout_tables" ("floorplan_layout_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "floorplan_layout_tables_tenant_id_idx" ON "floorplan_layout_tables" ("tenant_id");
