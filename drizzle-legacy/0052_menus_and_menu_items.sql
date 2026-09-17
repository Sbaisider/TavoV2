-- Migration 0052 — menus + menu_items (Ondata 2C, 2026-06-02)
--
-- Modello B: ogni tenant ha N menù distinti (es. "Serata Normale", "Serata Ospite").
-- Un solo menù è attivo per tenant alla volta. Un prodotto può apparire in N menù
-- con prezzi diversi. Il composer ordini legge SOLO il menù attivo per popolare
-- il dropdown prodotti, e usa menu_items.price_cents come snapshot dell'unit price.
--
-- Decisioni 2026-06-02:
--   - Attivazione globale per tenant (1 attivo, non per-serata).
--   - Soft archive (archived_at): un menù archiviato non si può attivare,
--     ma resta in DB per audit + integrità storico ordini.
--   - Prezzo SOLO da menu_items: niente fallback su products.default_price_cents.
--   - Backfill: per ogni tenant creo un menù "Predefinito" ATTIVO con voci dai
--     prodotti già `menu_visible = 1` (Ondata 2B). Zero data loss.

CREATE TABLE menus (
  id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  name TEXT NOT NULL,
  description TEXT,
  is_active INTEGER NOT NULL DEFAULT 0,
  archived_at TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
-- Nome univoco per tenant tra i menù NON archiviati (un archiviato non blocca un nuovo "Serata Normale").
CREATE UNIQUE INDEX menus_unique_name_per_tenant
  ON menus (tenant_id, name)
  WHERE archived_at IS NULL;
--> statement-breakpoint
-- 1 solo menù attivo per tenant: enforced a DB con partial unique.
CREATE UNIQUE INDEX menus_one_active_per_tenant
  ON menus (tenant_id)
  WHERE is_active = 1 AND archived_at IS NULL;
--> statement-breakpoint
CREATE INDEX menus_tenant_idx ON menus (tenant_id);
--> statement-breakpoint

CREATE TABLE menu_items (
  id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  menu_id TEXT NOT NULL REFERENCES menus(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  price_cents INTEGER NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_visible INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (price_cents >= 0)
);
--> statement-breakpoint
-- Un prodotto compare al massimo 1 volta per menù (UNIQUE = anti-duplicato).
CREATE UNIQUE INDEX menu_items_unique_product_per_menu
  ON menu_items (menu_id, product_id);
--> statement-breakpoint
CREATE INDEX menu_items_tenant_idx ON menu_items (tenant_id);
--> statement-breakpoint
CREATE INDEX menu_items_menu_idx ON menu_items (menu_id);
--> statement-breakpoint
CREATE INDEX menu_items_product_idx ON menu_items (product_id);
--> statement-breakpoint

-- Backfill: per ogni tenant con prodotti già marcati menu_visible=1, crea un menù
-- "Predefinito" attivo e copia tutti i menu_visible nelle voci con
-- prezzo = products.default_price_cents. Idempotente: re-eseguibile senza duplicati.
--
-- Uso hex(randomblob(16)) per generare ID univoci (SQLite non ha gen_random_uuid).
-- Il SELECT genera 1 menù per tenant. INSERT OR IGNORE su menus rispetta il vincolo
-- name unique (se "Predefinito" esiste già, salta).
INSERT OR IGNORE INTO menus (id, tenant_id, name, description, is_active, sort_order, created_at, updated_at)
SELECT
  lower(hex(randomblob(16))),
  t.id,
  'Predefinito',
  'Menù creato automaticamente dal backfill — modificalo o crea i tuoi.',
  1,
  0,
  datetime('now'),
  datetime('now')
FROM tenants t
WHERE t.type = 'club'
  AND EXISTS (SELECT 1 FROM products p WHERE p.tenant_id = t.id AND p.menu_visible = 1)
  AND NOT EXISTS (
    SELECT 1 FROM menus m WHERE m.tenant_id = t.id AND m.archived_at IS NULL
  );
--> statement-breakpoint

-- Copia ogni prodotto menu_visible=1 come menu_item del menù "Predefinito" attivo
-- del suo tenant. Idempotente: il UNIQUE (menu_id, product_id) ignora duplicati su retry.
INSERT OR IGNORE INTO menu_items (id, tenant_id, menu_id, product_id, price_cents, sort_order, is_visible, created_at, updated_at)
SELECT
  lower(hex(randomblob(16))),
  p.tenant_id,
  m.id,
  p.id,
  p.default_price_cents,
  p.sort_order,
  1,
  datetime('now'),
  datetime('now')
FROM products p
JOIN menus m
  ON m.tenant_id = p.tenant_id
  AND m.is_active = 1
  AND m.archived_at IS NULL
WHERE p.menu_visible = 1
  AND p.active = 1;
