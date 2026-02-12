-- 0007_bar_assortment.sql
-- Aggiunge active a stock_locations (per disattivare bar) e tabella bar_product_assortment

-- stock_locations: colonna active (default true)
ALTER TABLE "stock_locations"
  ADD COLUMN IF NOT EXISTS "active" boolean NOT NULL DEFAULT true;

-- bar_product_assortment
CREATE TABLE IF NOT EXISTS "bar_product_assortment" (
  "tenant_id" uuid NOT NULL,
  "bar_location_id" uuid NOT NULL,
  "product_id" uuid NOT NULL,
  "created_at" timestamp DEFAULT now(),
  PRIMARY KEY ("tenant_id", "bar_location_id", "product_id")
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'bar_product_assortment_tenant_id_tenants_id_fk'
  ) THEN
    ALTER TABLE "bar_product_assortment"
      ADD CONSTRAINT "bar_product_assortment_tenant_id_tenants_id_fk"
      FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id")
      ON DELETE cascade ON UPDATE no action;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'bar_product_assortment_bar_location_id_stock_locations_id_fk'
  ) THEN
    ALTER TABLE "bar_product_assortment"
      ADD CONSTRAINT "bar_product_assortment_bar_location_id_stock_locations_id_fk"
      FOREIGN KEY ("bar_location_id") REFERENCES "public"."stock_locations"("id")
      ON DELETE cascade ON UPDATE no action;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'bar_product_assortment_product_id_products_id_fk'
  ) THEN
    ALTER TABLE "bar_product_assortment"
      ADD CONSTRAINT "bar_product_assortment_product_id_products_id_fk"
      FOREIGN KEY ("product_id") REFERENCES "public"."products"("id")
      ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "bar_product_assortment_bar_idx"
  ON "bar_product_assortment" USING btree ("bar_location_id");

CREATE INDEX IF NOT EXISTS "bar_product_assortment_tenant_idx"
  ON "bar_product_assortment" USING btree ("tenant_id");
