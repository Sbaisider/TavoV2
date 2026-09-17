/**
 * Seed delle fixture per il DB dei test integration (TS-0.2).
 *
 * Il DB di test nasce VUOTO dalle migrazioni (vedi vitest-setup.ts): ogni test
 * crea i propri dati con i fixture helper (es. reservations-domain.fixtures.ts)
 * o con insert espliciti, così i casi restano isolati e deterministici.
 *
 * Questo è l'unico punto in cui aggiungere eventuali dati condivisi da tutta la
 * suite: mai ripiegare su dati impliciti clonati da data/sqlite.db.
 */
import type Database from "better-sqlite3";

export function seedIntegrationFixtures(_db: Database.Database): void {
  // Intenzionalmente vuoto: nessun dato condiviso richiesto dalla suite attuale.
}
