-- 0012_tenant_features_floorplans.sql
-- tenant_features: feature flags per tenant (e.g. floorplan)
-- floorplans: piantina tavoli per tenant

CREATE TABLE IF NOT EXISTS "tenant_features" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "feature_key" text NOT NULL,
  "enabled" boolean DEFAULT false NOT NULL,
  "created_at" timestamp DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "tenant_features_tenant_key_idx"
  ON "tenant_features" ("tenant_id", "feature_key");

CREATE TABLE IF NOT EXISTS "floorplans" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "map_width" integer DEFAULT 850 NOT NULL,
  "map_height" integer DEFAULT 700 NOT NULL,
  "tables" jsonb DEFAULT '[]' NOT NULL,
  "obstacles" jsonb DEFAULT '[]' NOT NULL,
  "is_saved" boolean DEFAULT false NOT NULL,
  "saved_at" timestamp,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "floorplans_tenant_idx" ON "floorplans" ("tenant_id");
