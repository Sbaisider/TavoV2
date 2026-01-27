// scripts/add-tenants-options.ts
/*
Script per aggiungere la colonna options JSONB alla tabella tenants se non esiste
*/
import { db } from "../src/lib/db";
import { sql } from "drizzle-orm";

async function addTenantsOptionsColumn() {
  try {
    console.log("Verificando se la colonna 'options' esiste nella tabella 'tenants'...");

    // Verifica se la colonna esiste
    const checkResult = await db.execute(sql`
      SELECT column_name 
      FROM information_schema.columns 
      WHERE table_name = 'tenants' AND column_name = 'options'
    `);

    if (checkResult.rows.length > 0) {
      console.log("✓ La colonna 'options' esiste già nella tabella 'tenants'");
      return;
    }

    console.log("Aggiungendo la colonna 'options' JSONB alla tabella 'tenants'...");

    // Aggiungi la colonna
    await db.execute(sql`
      ALTER TABLE tenants 
      ADD COLUMN options JSONB
    `);

    console.log("✓ Colonna 'options' aggiunta con successo alla tabella 'tenants'");
  } catch (error: any) {
    if (error.message?.includes("already exists") || error.message?.includes("duplicate")) {
      console.log("✓ La colonna 'options' esiste già (rilevato da errore)");
      return;
    }
    console.error("Errore durante l'aggiunta della colonna:", error);
    throw error;
  } finally {
    process.exit(0);
  }
}

addTenantsOptionsColumn();
