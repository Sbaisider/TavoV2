/**
 * TS-0.1 — Revoca di massa delle sessioni: imposta users.tokens_valid_after
 * all'istante corrente per TUTTI gli utenti. Ogni JWT emesso prima di questo
 * istante viene rifiutato da requireFreshAuth: tutti devono rifare il login e
 * gli operatori PIN devono sbloccare di nuovo i dispositivi.
 *
 * Da eseguire una tantum al rilascio dell'hotfix TS-0.1 (dopo aver avvisato
 * gli utenti dell'ambiente in uso). Di default fa un DRY RUN: mostra database
 * e numero di utenti coinvolti senza scrivere nulla.
 *
 * Uso:
 *   pnpm exec tsx scripts/revoke-all-sessions.ts             # dry run
 *   pnpm exec tsx scripts/revoke-all-sessions.ts --execute   # applica la revoca
 */
import { db } from "@/db";
import { users } from "@/db/schema";
import { sql } from "drizzle-orm";

async function main(): Promise<void> {
  const execute = process.argv.includes("--execute");
  const dbUrl = process.env.DATABASE_URL ?? "(default: data/sqlite.db)";

  const [{ total }] = await db.select({ total: sql<number>`count(*)` }).from(users);
  console.log(`Database: ${dbUrl}`);
  console.log(`Utenti totali: ${total}`);

  if (!execute) {
    console.log(
      "\nDRY RUN: nessuna modifica. Rilancia con --execute per impostare tokens_valid_after = adesso per tutti gli utenti."
    );
    return;
  }

  const cutoff = Date.now();
  await db.update(users).set({ tokensValidAfter: cutoff });
  const [{ updated }] = await db
    .select({ updated: sql<number>`count(*)` })
    .from(users)
    .where(sql`${users.tokensValidAfter} = ${cutoff}`);
  console.log(
    `\nRevoca applicata: tokens_valid_after = ${cutoff} (${new Date(cutoff).toISOString()}) su ${updated}/${total} utenti.`
  );
  console.log("Tutte le sessioni emesse prima di questo istante sono ora invalide.");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
