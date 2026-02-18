-- 0013_floorplans_enterprise_audit.sql
-- SQLite-compatible schema: no jsonb; dataJson TEXT; version; soft delete; audit_log

-- 1) Add new columns to floorplans
ALTER TABLE "floorplans" ADD COLUMN IF NOT EXISTS "data_json" text;
ALTER TABLE "floorplans" ADD COLUMN IF NOT EXISTS "version" integer NOT NULL DEFAULT 1;
ALTER TABLE "floorplans" ADD COLUMN IF NOT EXISTS "deleted_at" timestamp;

-- 2) Backfill data_json from tables/obstacles (PostgreSQL: columns exist from 0012)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'floorplans' AND column_name = 'tables'
  ) THEN
    UPDATE "floorplans"
    SET "data_json" = json_build_object(
      'tables', COALESCE("tables"::jsonb, '[]'::jsonb),
      'obstacles', COALESCE("obstacles"::jsonb, '[]'::jsonb),
      'columns', '[]'::jsonb,
      'settings', '{}'::jsonb
    )::text
    WHERE "data_json" IS NULL;
  ELSIF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'floorplans' AND column_name = 'data_json'
  ) THEN
    UPDATE "floorplans" SET "data_json" = '{"tables":[],"obstacles":[],"columns":[],"settings":{}}' WHERE "data_json" IS NULL;
  END IF;
END $$;

-- 3) Default for any row still null
UPDATE "floorplans" SET "data_json" = '{"tables":[],"obstacles":[],"columns":[],"settings":{}}' WHERE "data_json" IS NULL;
ALTER TABLE "floorplans" ALTER COLUMN "data_json" SET NOT NULL;

-- 4) Drop old jsonb columns if present (PostgreSQL)
ALTER TABLE "floorplans" DROP COLUMN IF EXISTS "tables";
ALTER TABLE "floorplans" DROP COLUMN IF EXISTS "obstacles";

-- 5) Audit log table (TEXT for JSON, no jsonb)
CREATE TABLE IF NOT EXISTS "audit_log" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "actor_user_id" uuid REFERENCES "users"("id"),
  "action" text NOT NULL,
  "entity_type" text NOT NULL,
  "entity_id" text NOT NULL,
  "before_json" text,
  "after_json" text,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "audit_log_tenant_idx" ON "audit_log" ("tenant_id");
CREATE INDEX IF NOT EXISTS "audit_log_entity_idx" ON "audit_log" ("entity_type", "entity_id");
CREATE INDEX IF NOT EXISTS "audit_log_created_at_idx" ON "audit_log" ("created_at");

-- 6) Index for soft-delete filter
CREATE INDEX IF NOT EXISTS "floorplans_deleted_at_idx" ON "floorplans" ("deleted_at");
