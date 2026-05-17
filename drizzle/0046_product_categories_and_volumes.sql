-- 0046 — Categorie + Litraggi prodotto gestibili da DB
--
-- Spostamento delle categorie prodotto da hard-coded (`src/lib/products/categories.ts`)
-- a tabella DB per-tenant. Stessa cosa per i litraggi/formati (es. "0.7L", "750ml").
--
-- Pattern: `products.category` e `products.volume_label` restano `text` (nessuna SQL FK
-- per non bloccare l'archiviazione di una categoria che ha prodotti storici). La validazione
-- "la categoria esiste e non è archiviata" è enforced lato service in fase di create/update
-- prodotto.
--
-- Backfill iniziale:
--   product_categories: 7 categorie hard-coded preesistenti, una riga per ogni tenant
--   product_volumes:    tutti i `volume_label` distinti già presenti nei prodotti, per tenant

CREATE TABLE `product_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`name` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	CHECK (`active` IN (0, 1))
);
--> statement-breakpoint
CREATE INDEX `product_categories_tenant_idx` ON `product_categories` (`tenant_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `product_categories_tenant_name_uidx` ON `product_categories` (`tenant_id`,`name`);
--> statement-breakpoint
CREATE TABLE `product_volumes` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`label` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	CHECK (`active` IN (0, 1))
);
--> statement-breakpoint
CREATE INDEX `product_volumes_tenant_idx` ON `product_volumes` (`tenant_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `product_volumes_tenant_label_uidx` ON `product_volumes` (`tenant_id`,`label`);
--> statement-breakpoint
-- Backfill categorie hard-coded: una riga per ogni (tenant, categoria) per ogni tenant esistente.
-- Le 7 categorie sono quelle definite in `src/lib/products/categories.ts` (sub-step 2).
INSERT INTO `product_categories` (`id`, `tenant_id`, `name`, `sort_order`, `active`, `created_at`, `updated_at`)
SELECT
  lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))),2) || '-' || substr('89ab',abs(random())%4+1,1) || substr(lower(hex(randomblob(2))),2) || '-' || lower(hex(randomblob(6))),
  t.id,
  cat.name,
  cat.ord,
  1,
  datetime('now'),
  datetime('now')
FROM `tenants` t
CROSS JOIN (
  SELECT 'bottiglie' AS name, 0 AS ord UNION ALL
  SELECT 'shot',        1 UNION ALL
  SELECT 'birre',       2 UNION ALL
  SELECT 'cocktail',    3 UNION ALL
  SELECT 'analcolici',  4 UNION ALL
  SELECT 'ingressi',    5 UNION ALL
  SELECT 'extra',       6
) AS cat;
--> statement-breakpoint
-- Backfill litraggi: prende tutti i volume_label DISTINCT già usati nei prodotti del tenant.
-- Se un tenant non ha mai usato volume_label, la tabella resta vuota per lui (l'owner aggiungerà
-- quando serve).
INSERT INTO `product_volumes` (`id`, `tenant_id`, `label`, `sort_order`, `active`, `created_at`, `updated_at`)
SELECT
  lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))),2) || '-' || substr('89ab',abs(random())%4+1,1) || substr(lower(hex(randomblob(2))),2) || '-' || lower(hex(randomblob(6))),
  p.tenant_id,
  p.volume_label,
  0,
  1,
  datetime('now'),
  datetime('now')
FROM (
  SELECT DISTINCT tenant_id, volume_label FROM `products`
  WHERE volume_label IS NOT NULL AND TRIM(volume_label) != ''
) AS p;
