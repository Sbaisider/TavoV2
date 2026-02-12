-- 0005_magazzino-tables.sql
-- Crea tabelle Magazzino mancanti (products, stock_locations, stock_balances, stock_moves)
-- Compatibile con schema in src/db/schema.ts

-- Estensioni per UUID
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- PRODUCTS
CREATE TABLE IF NOT EXISTS "products" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "sku" text,
  "name" text NOT NULL,
  "unit" text NOT NULL,
  "category" text,
  "barcode" text,
  "active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'products_tenant_id_tenants_id_fk'
  ) THEN
    ALTER TABLE "products"
      ADD CONSTRAINT "products_tenant_id_tenants_id_fk"
      FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id")
      ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;

-- Unique parziali (come in schema.ts)
CREATE UNIQUE INDEX IF NOT EXISTS "products_tenant_sku_idx"
  ON "products" USING btree ("tenant_id","sku")
  WHERE "sku" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "products_tenant_barcode_idx"
  ON "products" USING btree ("tenant_id","barcode")
  WHERE "barcode" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "products_tenant_idx"
  ON "products" USING btree ("tenant_id");

-- STOCK LOCATIONS
CREATE TABLE IF NOT EXISTS "stock_locations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "name" text NOT NULL,
  "type" text DEFAULT 'warehouse' NOT NULL,
  "created_at" timestamp DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'stock_locations_tenant_id_tenants_id_fk'
  ) THEN
    ALTER TABLE "stock_locations"
      ADD CONSTRAINT "stock_locations_tenant_id_tenants_id_fk"
      FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id")
      ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "stock_locations_tenant_idx"
  ON "stock_locations" USING btree ("tenant_id");

-- STOCK BALANCES
CREATE TABLE IF NOT EXISTS "stock_balances" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "product_id" uuid NOT NULL,
  "location_id" uuid NOT NULL,
  "qty" numeric DEFAULT '0' NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'stock_balances_tenant_id_tenants_id_fk'
  ) THEN
    ALTER TABLE "stock_balances"
      ADD CONSTRAINT "stock_balances_tenant_id_tenants_id_fk"
      FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id")
      ON DELETE cascade ON UPDATE no action;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'stock_balances_product_id_products_id_fk'
  ) THEN
    ALTER TABLE "stock_balances"
      ADD CONSTRAINT "stock_balances_product_id_products_id_fk"
      FOREIGN KEY ("product_id") REFERENCES "public"."products"("id")
      ON DELETE cascade ON UPDATE no action;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'stock_balances_location_id_stock_locations_id_fk'
  ) THEN
    ALTER TABLE "stock_balances"
      ADD CONSTRAINT "stock_balances_location_id_stock_locations_id_fk"
      FOREIGN KEY ("location_id") REFERENCES "public"."stock_locations"("id")
      ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "stock_balances_product_location_idx"
  ON "stock_balances" USING btree ("product_id","location_id");

CREATE INDEX IF NOT EXISTS "stock_balances_tenant_idx"
  ON "stock_balances" USING btree ("tenant_id");

CREATE INDEX IF NOT EXISTS "stock_balances_location_idx"
  ON "stock_balances" USING btree ("location_id");

-- STOCK MOVES
CREATE TABLE IF NOT EXISTS "stock_moves" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "product_id" uuid NOT NULL,
  "from_location_id" uuid,
  "to_location_id" uuid,
  "qty" numeric NOT NULL,
  "reason" text NOT NULL,
  "note" text,
  "created_at" timestamp DEFAULT now(),
  "created_by_user_id" uuid
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'stock_moves_tenant_id_tenants_id_fk'
  ) THEN
    ALTER TABLE "stock_moves"
      ADD CONSTRAINT "stock_moves_tenant_id_tenants_id_fk"
      FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id")
      ON DELETE cascade ON UPDATE no action;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'stock_moves_product_id_products_id_fk'
  ) THEN
    ALTER TABLE "stock_moves"
      ADD CONSTRAINT "stock_moves_product_id_products_id_fk"
      FOREIGN KEY ("product_id") REFERENCES "public"."products"("id")
      ON DELETE cascade ON UPDATE no action;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'stock_moves_from_location_id_stock_locations_id_fk'
  ) THEN
    ALTER TABLE "stock_moves"
      ADD CONSTRAINT "stock_moves_from_location_id_stock_locations_id_fk"
      FOREIGN KEY ("from_location_id") REFERENCES "public"."stock_locations"("id")
      ON DELETE set null ON UPDATE no action;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'stock_moves_to_location_id_stock_locations_id_fk'
  ) THEN
    ALTER TABLE "stock_moves"
      ADD CONSTRAINT "stock_moves_to_location_id_stock_locations_id_fk"
      FOREIGN KEY ("to_location_id") REFERENCES "public"."stock_locations"("id")
      ON DELETE set null ON UPDATE no action;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'stock_moves_created_by_user_id_users_id_fk'
  ) THEN
    ALTER TABLE "stock_moves"
      ADD CONSTRAINT "stock_moves_created_by_user_id_users_id_fk"
      FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id")
      ON DELETE set null ON UPDATE no action;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "stock_moves_tenant_idx"
  ON "stock_moves" USING btree ("tenant_id");

CREATE INDEX IF NOT EXISTS "stock_moves_product_idx"
  ON "stock_moves" USING btree ("product_id");

CREATE INDEX IF NOT EXISTS "stock_moves_created_at_idx"
  ON "stock_moves" USING btree ("created_at");