// scripts/seed-demo.ts
// Script CLI per popolare il DB con dati demo
// Riusa la funzione condivisa da src/lib/seed-demo.ts

import "dotenv/config";
import { Pool } from "pg";
import { runSeedDemo } from "../src/lib/seed-demo";

async function seedDemo() {
  console.log("🌱 Avvio seed dati demo...\n");

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });

  try {
    const result = await runSeedDemo(pool);

    // Log output
    console.log("📋 Step 1: Tenant demo...");
    if (result.tenant.created) {
      console.log(`   ✅ Tenant creato: ${result.tenant.name} (${result.tenant.id})`);
    } else if (result.tenant.updated) {
      console.log(`   ✅ Tenant aggiornato: ${result.tenant.name} (${result.tenant.id})`);
    } else {
      console.log(`   ⏭️  Tenant già esistente: ${result.tenant.name} (${result.tenant.id})`);
    }

    console.log("\n📅 Step 2: Eventi futuri...");
    result.events.forEach((e) => {
      if (e.created) {
        console.log(`   ✅ Evento creato: ${e.name} (${e.id})`);
        console.log(`      Data: ${e.date.toISOString()}`);
      } else if (e.updated) {
        console.log(`   ✅ Evento aggiornato: ${e.name} (${e.id})`);
      } else {
        console.log(`   ⏭️  Evento già esistente: ${e.name} (${e.id})`);
      }
    });

    console.log("\n🎫 Step 3: Ticket types...");
    if (result.ticketTypes.created > 0) {
      console.log(`   ✅ Ticket types creati: ${result.ticketTypes.created}`);
    }
    if (result.ticketTypes.skipped > 0) {
      console.log(`   ⏭️  Ticket types già esistenti: ${result.ticketTypes.skipped}`);
    }

    console.log("\n✅ Seed dati demo completato con successo!");
    console.log("\n🧪 Per testare:");
    console.log(`   • GET /api/public/tenants/${result.tenant.slug}`);
    console.log(`   • GET /api/public/tenants/${result.tenant.slug}/events`);
    if (result.events.length > 0) {
      console.log(`   • GET /api/public/events/${result.events[0].id}`);
    }
    console.log(`   • GET /api/dev/seed-status (solo in development)`);
  } catch (error) {
    console.error("\n❌ Errore durante seed:", error);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

// Esegui seed
seedDemo()
  .then(() => {
    process.exit(0);
  })
  .catch((error) => {
    console.error("Errore fatale:", error);
    process.exit(1);
  });
