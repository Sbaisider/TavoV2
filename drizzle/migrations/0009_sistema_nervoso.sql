-- 0009_sistema_nervoso.sql
-- Catalogo (volume_ml, brand), product_aliases, suppliers, purchase_docs, purchase_lines, seasons, stock_moves link

-- products: volume_ml, brand
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "volume_ml" integer;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "brand" text;

-- product_aliases
CREATE TABLE IF NOT EXISTS "product_aliases" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "product_id" uuid NOT NULL REFERENCES "products"("id") ON DELETE CASCADE,
  "alias_normalized" text NOT NULL,
  "alias_raw" text NOT NULL,
  "created_at" timestamp DEFAULT now(),
  UNIQUE ("tenant_id", "alias_normalized")
);
CREATE INDEX IF NOT EXISTS "product_aliases_tenant_idx" ON "product_aliases" ("tenant_id");
CREATE INDEX IF NOT EXISTS "product_aliases_product_idx" ON "product_aliases" ("product_id");

-- suppliers
CREATE TABLE IF NOT EXISTS "suppliers" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "vat" text,
  "email" text,
  "phone" text,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamp DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "suppliers_tenant_idx" ON "suppliers" ("tenant_id");
CREATE UNIQUE INDEX IF NOT EXISTS "suppliers_tenant_name_idx" ON "suppliers" ("tenant_id", lower("name"));

-- purchase_docs
CREATE TABLE IF NOT EXISTS "purchase_docs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "supplier_id" uuid NOT NULL REFERENCES "suppliers"("id") ON DELETE CASCADE,
  "doc_type" text NOT NULL,
  "doc_number" text NOT NULL,
  "doc_date" date NOT NULL,
  "currency" text NOT NULL DEFAULT 'EUR',
  "note" text,
  "created_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" timestamp DEFAULT now(),
  UNIQUE ("tenant_id", "supplier_id", "doc_number")
);
CREATE INDEX IF NOT EXISTS "purchase_docs_tenant_idx" ON "purchase_docs" ("tenant_id");
CREATE INDEX IF NOT EXISTS "purchase_docs_supplier_idx" ON "purchase_docs" ("supplier_id");

-- purchase_lines
CREATE TABLE IF NOT EXISTS "purchase_lines" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "purchase_doc_id" uuid NOT NULL REFERENCES "purchase_docs"("id") ON DELETE CASCADE,
  "product_id" uuid NOT NULL REFERENCES "products"("id") ON DELETE CASCADE,
  "qty" integer NOT NULL,
  "unit_cost_cents" integer NOT NULL DEFAULT 0,
  "refund_pct" integer NOT NULL DEFAULT 0,
  "vat_pct" integer,
  "created_at" timestamp DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "purchase_lines_tenant_idx" ON "purchase_lines" ("tenant_id");
CREATE INDEX IF NOT EXISTS "purchase_lines_doc_idx" ON "purchase_lines" ("purchase_doc_id");

-- stock_moves: purchase_doc_id, purchase_line_id, idempotency_key
ALTER TABLE "stock_moves" ADD COLUMN IF NOT EXISTS "purchase_doc_id" uuid REFERENCES "purchase_docs"("id") ON DELETE SET NULL;
ALTER TABLE "stock_moves" ADD COLUMN IF NOT EXISTS "purchase_line_id" uuid REFERENCES "purchase_lines"("id") ON DELETE SET NULL;
ALTER TABLE "stock_moves" ADD COLUMN IF NOT EXISTS "idempotency_key" text;
CREATE INDEX IF NOT EXISTS "stock_moves_purchase_doc_idx" ON "stock_moves" ("purchase_doc_id");

-- seasons
CREATE TABLE IF NOT EXISTS "seasons" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "start_date" date NOT NULL,
  "end_date" date NOT NULL,
  "created_at" timestamp DEFAULT now(),
  UNIQUE ("tenant_id", "name")
);
CREATE INDEX IF NOT EXISTS "seasons_tenant_idx" ON "seasons" ("tenant_id");

-- idempotency_keys: request_hash (opzionale)
ALTER TABLE "idempotency_keys" ADD COLUMN IF NOT EXISTS "request_hash" text;
