-- 0006_magazzino_indexes.sql
-- Indici per performance: stock(tenant_id, location_id, product_id), stock_moves(tenant_id, created_at desc), products(tenant_id, lower(name))

-- stock_balances: lookup per tenant + location + product (dashboard stock)
CREATE INDEX IF NOT EXISTS "stock_balances_tenant_location_product_idx"
  ON "stock_balances" USING btree ("tenant_id", "location_id", "product_id");

-- stock_moves: ultimi movimenti per tenant (ORDER BY created_at DESC)
CREATE INDEX IF NOT EXISTS "stock_moves_tenant_created_at_idx"
  ON "stock_moves" USING btree ("tenant_id", "created_at" DESC);

-- products: typeahead per nome (tenant + lower(name))
CREATE INDEX IF NOT EXISTS "products_tenant_lower_name_idx"
  ON "products" USING btree ("tenant_id", lower("name"));
