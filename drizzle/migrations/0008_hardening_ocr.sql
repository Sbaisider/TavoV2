-- 0008_hardening_ocr.sql
-- Idempotency keys, products.normalized_name unique, stock_locations.is_default, ensureCentralWarehouse support

-- idempotency_keys: persist (tenant_id, route, key) -> response
CREATE TABLE IF NOT EXISTS "idempotency_keys" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "route" text NOT NULL,
  "key" text NOT NULL,
  "response_status" integer NOT NULL,
  "response_body" jsonb NOT NULL,
  "created_at" timestamp DEFAULT now(),
  UNIQUE ("tenant_id", "route", "key")
);

CREATE INDEX IF NOT EXISTS "idempotency_keys_tenant_route_key_idx"
  ON "idempotency_keys" ("tenant_id", "route", "key");

-- products: normalized_name per unique (tenant_id, normalized_name)
ALTER TABLE "products"
  ADD COLUMN IF NOT EXISTS "normalized_name" text;

CREATE UNIQUE INDEX IF NOT EXISTS "products_tenant_normalized_name_idx"
  ON "products" ("tenant_id", "normalized_name")
  WHERE "normalized_name" IS NOT NULL;

-- Backfill normalized_name da name (lower, trim, collapse spaces, alfanumeric)
UPDATE "products"
SET "normalized_name" = lower(trim(regexp_replace(regexp_replace(coalesce(name, ''), '[^a-zA-Z0-9\s]', ' ', 'g'), '\s+', ' ', 'g')))
WHERE "normalized_name" IS NULL AND "name" IS NOT NULL AND trim(name) <> '';

-- stock_locations: is_default (un solo magazzino centrale per tenant)
ALTER TABLE "stock_locations"
  ADD COLUMN IF NOT EXISTS "is_default" boolean NOT NULL DEFAULT false;

-- Backfill: primo warehouse per tenant = is_default, oppure nome canonico
DO $$
DECLARE
  r RECORD;
  first_wh uuid;
BEGIN
  FOR r IN SELECT id FROM tenants LOOP
    SELECT id INTO first_wh
    FROM stock_locations
    WHERE tenant_id = r.id AND type = 'warehouse'
    ORDER BY CASE WHEN name = 'Magazzino Centrale' THEN 0 ELSE 1 END, name
    LIMIT 1;
    IF first_wh IS NOT NULL THEN
      UPDATE stock_locations SET is_default = true WHERE id = first_wh;
    END IF;
  END LOOP;
END $$;
