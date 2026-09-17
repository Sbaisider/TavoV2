# CLAUDE.md — Regole permanenti di Tavo System

## Contesto e fonte di verità
- TavoV2 è in trasformazione in Tavo System: piattaforma unica con Tavo Core (auth, tenant, ruoli e permessi, billing, CRM, notifiche, file, audit, analytics, integrazioni, AI Gateway), verticali commerciali Tavo x Club, Tavo x Restaurant, Tavo x Hotel e layer AI governato dall'AI Gateway.
- L'unica fonte di verità su architettura, sequenza e decisioni è la roadmap: Tavo_System_Roadmap.md in root fino a TS-0.4, poi docs/TAVO_SYSTEM_ROADMAP.md. Le decisioni architetturali stanno in docs/adr/ (ADR-001 elenca quelle superate).
- Documenti legacy (Roadmap Master v1.12, TAVO_SYSTEM_SPEC come spec del solo Club, documento A-Z) servono solo per il dettaglio funzionale del Club. Non applicare mai: modello a "tre mondi", tenant di tipo club/personal come modello di licenza, SQLite in produzione, piani rimandati a fine sviluppo, chiamate dirette a provider AI.
- Il Club è in uso: ogni commit lo lascia rilasciabile. Strangler, mai big-bang (G-20).
- Non leggere .env; per le variabili usa .env.example, che contiene solo segnaposto.

## Campi standard e tenant_id (G-09, P-01)
- Ogni tabella importante ha: id, tenant_id (se contiene dati di un tenant), created_at, updated_at, created_by, updated_by, deleted_at. Le tabelle nuove nascono già con questi campi, anche su SQLite (da TS-1.1); su PostgreSQL valgono per tutte le tabelle importanti (da TS-3.2).
- created_by e updated_by si valorizzano dal contesto della richiesta (AsyncLocalStorage in src/modules/core/tenancy/request-context.ts, da TS-1.2), mai a mano nei service.
- Esclusi dai campi standard completi: ledger append-only (stock_movements, audit_log, login_history) e token con scadenza.
- Le tabelle figlie di dati tenant hanno tenant_id proprio (niente isolamento solo tramite il padre). Gli indici hanno tenant_id come prima colonna.
- Ogni query su dati tenant filtra per tenant_id, comprese le letture per id. Da TS-5.2 ogni nuova tabella con tenant_id ha la sua policy RLS (P-06).
- Soft delete sulle entità di business (da TS-6.3) con indici univoci parziali WHERE deleted_at IS NULL; active, archived_at e revoked_at restano flag di dominio distinti.

## Struttura e confini dei moduli (G-10, G-11, G-12, G-23, P-13)
- Fase 1 dello schema: monolite modulare in un'unica app Next.js, alias @/* invariato. Il codice nuovo nasce in src/modules/{core,club,...}; il codice esistente si sposta solo nelle epiche che lo prevedono (TS-6.2, TS-7.1, TS-9.1) e sempre con codemod, una PR per sotto-modulo, senza shim di re-export.
- Stratificazione: UI → route API sottile → service → repository → DB. Nessuna logica di business in route o pagine; nessun accesso al DB fuori da repository e service; nessuna query SQL nelle pagine RSC.
- Import vietati:
  - src/modules/core/** non importa moduli verticali (club, restaurant, hotel) né il loro vocabolario (cambusa, serata, public_club_profiles …);
  - src/modules/shared/** non importa src/modules/club, restaurant o hotel;
  - un verticale non importa un altro verticale; i verticali usano solo core e shared;
  - src/components/** e src/modules/** non importano @/app/**;
  - codice client (src/lib/client/**, cartelle contracts/, componenti "use client") non importa @/db né codice server;
  - SDK AI solo in src/modules/core/ai/providers/**;
  - sqliteDb e better-sqlite3 solo in src/db (da TS-3.1, poi nessun driver specifico fuori da src/db).
- src/services, src/repos e src/db/index.ts importano "server-only" (da TS-1.3).
- Moduli condivisi, pacchetti e servizi separati si estraggono solo al secondo consumer reale o su trigger misurato, con ADR (G-23).

## Gating lato server: tenant, stato, modulo, feature, permessi (G-01..G-05, P-03..P-05, P-07)
- Ogni route che lavora su dati di un tenant usa withTenantRoute({ module, feature, roles | permission, rateLimit, idempotency, tenantFrom }) da src/modules/core/tenancy/with-tenant-route.ts (da TS-1.2). Nessuna route risolve a mano tenant, membership o ruoli.
- Regola commerciale e tecnica: modulo non venduto = modulo inaccessibile. Errori standard: MODULE_NOT_ACTIVE 403, FEATURE_NOT_INCLUDED 403, LIMIT_REACHED 409, TENANT_SUSPENDED 423. Usa requireModule, requireFeature e checkLimit del servizio entitlements; le chiavi di moduli, feature e limiti stanno solo nel registro tipizzato src/modules/core/entitlements/registry.ts.
- La UI nasconde voci e mostra FeatureGate o pagine "non incluso nel piano" e "account sospeso", ma il controllo che conta è sempre sul server. Anche i job non girano per moduli inattivi.
- Sessione fresca ovunque: revoca utenti (tokens_valid_after) e dispositivi PIN valida su tutte le API (requireFreshAuth, poi incluso in withTenantRoute).
- Il platform admin non è un ruolo di tenant: l'area di piattaforma dipende solo dalla claim pa, emessa se l'utente è in platform_admins e ricontrollata lato node. Mai confrontare role === 'admin'.
- Controlli di accesso: fino a TS-5.3 costanti di src/lib/session.ts (mai nuovi array di ruoli letterali); da TS-5.3 solo chiavi del registro permessi nel formato modulo.risorsa.azione (per esempio club.revenue.read).
- Ogni nuova route tenant entra nella matrice src/test/integration/tenant-route-matrix.integration.test.ts nella stessa PR: 401 anonimo, 403 altro tenant, 403 modulo inattivo, 423 tenant sospeso, 404 risorsa di un altro tenant.

## AI solo tramite AI Gateway (G-06, G-07, G-08, P-09)
- Nessun modulo parla direttamente con Claude, GPT o altri modelli. Tutto passa da aiGateway.run({ tenantId, userId, module, task, input, outputSchema, sensitivity, requestId, idempotencyKey }) in src/modules/core/ai/.
- Ogni caso d'uso è un task registrato (src/modules/core/ai/tasks/, task-registry.ts) con versione del prompt, sensibilità di default (public, confidential, restricted), limiti, timeout, catena di chiavi logiche del modello e flag di approvazione umana.
- I model ID stanno solo in config/ai-models.json, referenziati per chiave logica. Nessun model ID nel codice.
- I dati restricted non raggiungono mai un provider esterno: senza provider locale la funzione fallisce in chiusura (AI_UNAVAILABLE), senza fallback. I dati confidential vanno a provider esterni solo con consenso del tenant (allow_external_confidential).
- L'AI suggerisce, una persona decide: nessun output AI scritto direttamente in tabelle operative; applicazione solo su azione esplicita, con audit e ai_request_id.
- Nei log AI (ai_requests) l'input non si salva mai in chiaro; costi, token, latenza ed esito sempre registrati. I test usano FakeAiProvider, mai provider reali.

## API, concorrenza, idempotenza, errori (G-13..G-16, P-12)
- Envelope standard { ok, data | error, requestId } tramite src/lib/api-response.ts, con header x-request-id anche in risposta. I messaggi interni di librerie e provider esterni non arrivano mai al client: vanno a reportError.
- Il backend è la fonte di verità e il salvataggio è immediato; nessun offline-first sui dati operativi; /api resta network-only in public/sw.js.
- Concorrenza ottimistica con semantica applied / no_op / stale (src/lib/optimistic-write-codes.ts): oggi con expectedUpdatedAt, su PostgreSQL con colonna version intera, mai con uguaglianza di stringa su updated_at.
- Chiavi di idempotenza (src/lib/idempotency.ts) su tutte le mutazioni critiche: ordini, pagamenti, webhook in ingresso, job della coda.
- Niente I/O lento dentro la request (da TS-5.4): email, push, SMS e AI non interattiva passano da outbox e coda.
- File solo tramite StoragePort con chiave tenants/<tenantId>/... e URL firmati (da TS-4.2); nessuna scrittura in public/uploads.
- Log strutturati con requestId, tenantId e userId presi dal contesto (da TS-4.3).

## Audit (G-17, P-08)
- Le azioni rilevanti (creazioni, modifiche e cancellazioni di entità di business, cambi di ruolo, stato del tenant, moduli, consensi, applicazione di suggerimenti AI) si registrano sempre.
- Da TS-5.4 esiste un solo writer: audit.record({ action, entity, before, after, meta }) in src/modules/core/audit/audit.ts, che aggiunge da solo requestId, tenantId, attore, via, IP, user agent e modulo. Nessun insert diretto in audit_log. Fino a TS-5.4 usa il repository di audit esistente e non aggiungere nuove scritture in SQL raw.
- Gli errori di scrittura dell'audit non si ingoiano: vanno a reportError.

## Database e migrazioni
- Solo migrazioni additive: nuove tabelle, colonne nullable o con default, nuovi indici, backfill idempotenti. Rimozioni e rinomine si fanno in due tempi (expand e contract) in rilasci distinti, oppure al cutover PostgreSQL come previsto dalla roadmap. Nessuna rinomina fisica di tabelle su SQLite.
- Le migrazioni si generano con pnpm db:generate e si applicano con pnpm db:migrate; poi pnpm db:verify. Mai modificare migrazioni già presenti su main, mai inserire righe a mano in __drizzle_migrations, mai modificare data/sqlite.db a mano. Prima di migrare dati locali reali: pnpm db:backup.
- Le migrazioni vivono in drizzle/ e ripartono dalla baseline 0000_baseline (TS-0.2); le 67 migrazioni storiche sono archiviate in sola lettura in drizzle-legacy/ come riferimento per l'ETL di TS-3.4.
- src/db/schema.ts (poi src/db/schema/<area>/) deve coincidere con il database prodotto dalle migrazioni: CHECK, indici parziali e unique dichiarati anche nello schema Drizzle. Il controllo è scripts/check-schema-drift.ts, in CI.
- Timestamp su PostgreSQL come timestamptz esposti al codice come stringhe ISO; JSON come jsonb; booleani nativi; enum applicativi con CHECK.

## Naming
- Tabelle e colonne in snake_case; tabelle al plurale; chiavi esterne <entità>_id; timestamp <evento>_at; identificatori TypeScript di Drizzle in camelCase.
- Niente prefissi di area nel nome tabella: su PostgreSQL l'area si esprime con pgSchema (platform, core, club, restaurant, hotel), per esempio club.events e platform.tenants. Su SQLite le tabelle nuove usano il nome target senza schema (per esempio plans, tenant_modules, ai_requests).
- Chiavi di moduli, feature, limiti e permessi in minuscolo con punto: club, club.floorplan, users.max, ai.enabled, club.orders.send. Ruoli di modulo come <modulo>.<ruolo>, per esempio club.pr.
- File: kebab-case con suffisso di ruolo (entitlements.service.ts, tenants.repo.ts, inventory-ddt-extract.task.ts); componenti React in PascalCase.

## Lingua, commit e PR
- Interfaccia utente in italiano, con etichette e vocabolario centralizzati per modulo (serata/evento, tavolo/camera), mai sostituzioni globali di stringhe. Commenti e documentazione in italiano. Identificatori di codice in inglese, salvo il vocabolario di dominio già consolidato nel repository.
- Commit conventional in italiano: tipo(ambito): descrizione al presente indicativo (TS-n.m). Tipi: feat, fix, refactor, test, docs, chore, ci, perf. Il titolo della PR contiene l'ID dell'epica; la descrizione riporta l'esito dei comandi e la checklist della Definition of Done (§9 della roadmap).
- Un branch per epica (ts-n.m/descrizione). Push, merge, tag e deploy solo con conferma esplicita di Omar. Deploy di produzione solo in orario diurno feriale, mai nel weekend o durante le serate.
- Ogni decisione architetturale chiusa diventa un ADR in docs/adr/.

## Comandi di verifica
- Durante il lavoro: pnpm test:integration <percorso-del-test>, pnpm lint, pnpm typecheck.
- Prima di ogni PR: pnpm typecheck, pnpm lint, pnpm test:integration, pnpm build.
- A chiusura di epica: in più pnpm test:e2e; con migrazioni pnpm db:migrate e pnpm db:verify; tutti i controlli git grep dei criteri di accettazione.
- Mai disattivare, saltare o indebolire test per ottenere il verde; mai --no-verify.
