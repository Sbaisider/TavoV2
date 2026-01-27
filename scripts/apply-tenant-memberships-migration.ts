// scripts/apply-tenant-memberships-migration.ts
/*
Script per applicare solo la migrazione tenant_memberships in modo sicuro
Gestisce il caso in cui alcune colonne/tabelle potrebbero già esistere
*/
import "dotenv/config";
import { Client } from "pg";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL mancante in .env");

  const client = new Client({ connectionString: url.trim() });
  await client.connect();

  try {
    console.log("➡️  Applicazione migrazione tenant_memberships...");

    // 1. Crea tabella tenant_memberships se non esiste
    await client.query(`
      CREATE TABLE IF NOT EXISTS "tenant_memberships" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
        "tenant_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "roles" text DEFAULT '{}' NOT NULL,
        "created_at" timestamp DEFAULT now()
      );
    `);
    console.log("✓ Tabella tenant_memberships creata/verificata");

    // 2. Aggiungi colonna title a events se non esiste
    // Se esiste già, verifica che non sia NULL (altrimenti aggiorna i valori NULL)
    await client.query(`
      DO $$ 
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns 
          WHERE table_name = 'events' AND column_name = 'title'
        ) THEN
          -- Aggiungi colonna con default temporaneo
          ALTER TABLE "events" ADD COLUMN "title" text;
          -- Copia valori da 'name' se esiste, altrimenti usa stringa vuota
          UPDATE "events" SET "title" = COALESCE("name", '') WHERE "title" IS NULL;
          -- Ora rendi NOT NULL
          ALTER TABLE "events" ALTER COLUMN "title" SET NOT NULL;
        ELSE
          -- Se la colonna esiste già, aggiorna eventuali valori NULL
          UPDATE "events" SET "title" = COALESCE("name", '') WHERE "title" IS NULL;
          -- Assicura che sia NOT NULL
          ALTER TABLE "events" ALTER COLUMN "title" SET NOT NULL;
        END IF;
      END $$;
    `);
    console.log("✓ Colonna title in events verificata");

    // 3. Aggiungi colonna options a tenants se non esiste
    await client.query(`
      DO $$ 
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns 
          WHERE table_name = 'tenants' AND column_name = 'options'
        ) THEN
          ALTER TABLE "tenants" ADD COLUMN "options" jsonb;
        END IF;
      END $$;
    `);
    console.log("✓ Colonna options in tenants verificata");

    // 4. Aggiungi foreign keys se non esistono
    await client.query(`
      DO $$ 
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints 
          WHERE constraint_name = 'tenant_memberships_tenant_id_tenants_id_fk'
        ) THEN
          ALTER TABLE "tenant_memberships" 
          ADD CONSTRAINT "tenant_memberships_tenant_id_tenants_id_fk" 
          FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
        END IF;
      END $$;
    `);
    console.log("✓ Foreign key tenant_id verificata");

    await client.query(`
      DO $$ 
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints 
          WHERE constraint_name = 'tenant_memberships_user_id_users_id_fk'
        ) THEN
          ALTER TABLE "tenant_memberships" 
          ADD CONSTRAINT "tenant_memberships_user_id_users_id_fk" 
          FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
        END IF;
      END $$;
    `);
    console.log("✓ Foreign key user_id verificata");

    // 5. Crea index se non esiste
    await client.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "tenant_memberships_user_tenant_idx" 
      ON "tenant_memberships" USING btree ("user_id","tenant_id");
    `);
    console.log("✓ Index user_tenant verificato");

    // 6. Aggiorna la tabella __drizzle_migrations per registrare questa migrazione
    await client.query(`
      CREATE TABLE IF NOT EXISTS "__drizzle_migrations" (
        id SERIAL PRIMARY KEY,
        hash text NOT NULL,
        created_at bigint
      );
    `);

    // Verifica se la migrazione è già registrata
    const migrationTag = "0003_condemned_mantis";
    const result = await client.query(
      `SELECT 1 FROM "__drizzle_migrations" WHERE hash = $1`,
      [migrationTag]
    );

    if (result.rows.length === 0) {
      await client.query(
        `INSERT INTO "__drizzle_migrations" (hash, created_at) VALUES ($1, $2)`,
        [migrationTag, Date.now()]
      );
      console.log("✓ Migrazione registrata in __drizzle_migrations");
    } else {
      console.log("✓ Migrazione già registrata");
    }

    console.log("✅ Migrazione tenant_memberships applicata con successo!");
  } catch (error: any) {
    console.error("❌ Errore durante l'applicazione della migrazione:", error.message);
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error("❌ Errore:", e);
  process.exit(1);
});
