-- Migrazione per aggiornare ticket_issues con nuova struttura
-- Rimuove colonne obsolete e aggiunge nuove colonne richieste

-- Aggiungi nuove colonne
ALTER TABLE "ticket_issues" ADD COLUMN IF NOT EXISTS "price_cents" integer;
ALTER TABLE "ticket_issues" ADD COLUMN IF NOT EXISTS "currency" text DEFAULT 'EUR';
ALTER TABLE "ticket_issues" ADD COLUMN IF NOT EXISTS "quantity" integer DEFAULT 1;
ALTER TABLE "ticket_issues" ADD COLUMN IF NOT EXISTS "printed_at" timestamp;
ALTER TABLE "ticket_issues" ADD COLUMN IF NOT EXISTS "checkin_at" timestamp;
ALTER TABLE "ticket_issues" ADD COLUMN IF NOT EXISTS "metadata" jsonb;

-- Aggiorna colonne esistenti se necessario
-- price_cents: se null, imposta un valore di default (da aggiornare manualmente se necessario)
UPDATE "ticket_issues" SET "price_cents" = 0 WHERE "price_cents" IS NULL;
ALTER TABLE "ticket_issues" ALTER COLUMN "price_cents" SET NOT NULL;

UPDATE "ticket_issues" SET "currency" = 'EUR' WHERE "currency" IS NULL;
ALTER TABLE "ticket_issues" ALTER COLUMN "currency" SET NOT NULL;

UPDATE "ticket_issues" SET "quantity" = 1 WHERE "quantity" IS NULL;
ALTER TABLE "ticket_issues" ALTER COLUMN "quantity" SET NOT NULL;

-- Modifica fiscal_snapshot da NOT NULL a nullable
ALTER TABLE "ticket_issues" ALTER COLUMN "fiscal_snapshot" DROP NOT NULL;
ALTER TABLE "ticket_issues" ALTER COLUMN "fiscal_snapshot" DROP DEFAULT;

-- Rimuovi colonne obsolete (se esistono e non sono più necessarie)
-- Nota: Rimuovere solo se si è sicuri che non servono più
-- ALTER TABLE "ticket_issues" DROP COLUMN IF EXISTS "serial";
-- ALTER TABLE "ticket_issues" DROP COLUMN IF EXISTS "progressive";
-- ALTER TABLE "ticket_issues" DROP COLUMN IF EXISTS "buyer_email";
-- ALTER TABLE "ticket_issues" DROP COLUMN IF EXISTS "buyer_phone";
-- ALTER TABLE "ticket_issues" DROP COLUMN IF EXISTS "used_at";
-- ALTER TABLE "ticket_issues" DROP COLUMN IF EXISTS "used_by_user_id";

-- Rimuovi indici obsoleti se esistono
DROP INDEX IF EXISTS "ticket_issues_event_serial_progressive_idx";

-- Crea nuovo indice su issued_at
CREATE INDEX IF NOT EXISTS "ticket_issues_issued_at_idx" ON "ticket_issues" USING btree ("issued_at");

-- Aggiorna indice unique su qr_token (se non esiste già come unique)
DROP INDEX IF EXISTS "ticket_issues_qr_token_idx";
CREATE UNIQUE INDEX "ticket_issues_qr_token_idx" ON "ticket_issues" USING btree ("qr_token") WHERE "qr_token" IS NOT NULL;
