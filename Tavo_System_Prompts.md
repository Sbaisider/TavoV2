# Tavo System — Prompt operativi per Claude Code

**Versione:** 1.0
**Data:** 14 settembre 2026
**Riferimento:** `Tavo_System_Roadmap.md` v1.0.1 (baseline del codice: branch `main`, commit `b06060a`)
**Destinatario:** Omar, per guidare Claude Code fase per fase lungo la trasformazione di TavoV2 in Tavo System.

Questo file raccoglie prompt pronti da copiare in Claude Code. Ogni prompt si trova dentro un blocco di codice: si copia il contenuto del blocco così com'è, si sostituiscono gli eventuali segnaposto scritti come `<MAIUSCOLO>` e lo si incolla nella sessione. I prompt non sostituiscono la roadmap: la citano, la fanno leggere a Claude Code e ne rispettano ID, nomi, criteri di accettazione e ordine delle dipendenze.

## Indice

- 0. Come usarli
- 1. Prompt master unico
- 2. Regole architetturali permanenti (testo per `CLAUDE.md`)
- 3. Prompt di kickoff per fase (TS-0 … TS-10)
- 4. Prompt di audit di conformità architetturale
- 5. Template "Aggiungi un nuovo verticale"
- 6. Template "Nuova funzionalità AI via AI Gateway"
- 7. Prompt "Aggiorna documentazione"

---

## 0. Come usarli

### 0.1 Una fase o un'epica per sessione e per branch

Ogni sessione di Claude Code lavora su una sola epica (`TS-n.m`). Solo quando due epiche della stessa fase sono piccole e strettamente legate (per esempio TS-0.3 subito dopo TS-0.2) si può dedicare la sessione all'intera porzione di fase, ma sempre con un branch per epica. Il branch nasce da `main` aggiornato e ha un nome che contiene l'ID, per esempio `ts-0.1/hotfix-privilegi` oppure `ts-1.2/with-tenant-route-ondata-1`.

Questa disciplina serve a quattro cose: tiene il contesto della sessione abbastanza piccolo da restare affidabile, produce PR revisionabili in poco tempo, rende semplice un rollback e garantisce la tracciabilità richiesta dal §0.3 e dal guardrail G-20 della roadmap. Quando un'epica è chiusa e mergiata si apre una sessione nuova (comando `/clear` oppure una nuova finestra) per l'epica successiva, invece di proseguire nella stessa conversazione.

### 0.2 Quale prompt usare

| Situazione | Prompt |
|---|---|
| Prima di TS-0.4, quando `CLAUDE.md` non esiste ancora | Incollare il blocco del §2 in testa alla prima sessione, oppure anticipare la creazione di `CLAUDE.md` con una PR di sola documentazione citando TS-0.4. Da TS-0.4 in poi il file è permanente. |
| Inizio di una fase | Kickoff della fase (§3): dà a Claude Code il contesto completo della fase e avvia la prima epica. |
| Lavoro ordinario, epica successiva, ripresa dopo una pausa | Prompt master (§1): individua da solo la prossima epica non completata e gestisce il ciclo piano → esecuzione → revisione. |
| Fine fase, prima di un rilascio o di un tag, controllo periodico | Audit di conformità (§4). |
| Avvio di un verticale oltre Club, Restaurant e Hotel | Template del §5. |
| Qualsiasi nuovo caso d'uso AI | Template del §6. |
| Chiusura di un'epica o di una fase, decisione presa, nuovo rischio | Prompt di aggiornamento documentazione (§7). |

### 0.3 Flusso standard di una sessione

1. **Preparazione.** Da terminale: `git switch main`, `git pull`, `git switch -c ts-n.m/descrizione-breve`. Il working tree deve essere pulito e il PC collegato all'alimentazione (vedi §0.5).
2. **Plan mode.** In Claude Code si preme Shift+Tab finché in basso compare la modalità piano ("plan mode"), poi si incolla il prompt. In questa modalità Claude Code legge il codice e la roadmap e propone un piano senza modificare file.
3. **Conferma.** Si rilegge il piano, si chiedono correzioni se qualcosa non torna (task mancanti, ordine sbagliato, PR troppo grandi) e si approva con una frase esplicita, per esempio "Piano approvato: esci dalla plan mode e procedi con lo step 1". Senza questa conferma Claude Code non deve toccare il codice.
4. **Implementazione a piccoli step.** Ogni step è una modifica coerente e verificabile da sola: una migrazione, un service, un'ondata di route, un gruppo di test. I test si scrivono nello stesso step del codice che proteggono, e quando la roadmap lo richiede (per esempio la porzione di matrice prima di ogni ondata del codemod in TS-1.2) si scrivono prima. Claude Code si ferma ai checkpoint concordati nel piano.
5. **Verifica con i comandi reali.** Durante gli step si eseguono verifiche mirate, per esempio un singolo file di test con `pnpm test:integration src/test/integration/<file>.integration.test.ts` e `pnpm lint`. A chiusura dell'epica si esegue la suite completa in sequenza: `pnpm typecheck`, `pnpm lint`, `pnpm test:integration`, `pnpm build`, `pnpm test:e2e`; se l'epica contiene migrazioni si aggiungono `pnpm db:migrate` e `pnpm db:verify`, e in ogni caso si eseguono i controlli `git grep` indicati nei criteri di accettazione.
6. **Aggiornamento della tabella di avanzamento.** Alla chiusura dell'epica Claude Code propone l'aggiornamento della riga della fase in `Tavo_System_Roadmap.md` (dopo TS-0.4 il file diventa `docs/TAVO_SYSTEM_ROADMAP.md`): stato scelto tra quelli ammessi, percentuale calcolata come task completati su task totali della fase arrotondata al 5%, spunta dei criteri verificati. La colonna "Fine prevista" cambia solo se nelle "Note" viene indicata la causa dello slittamento. L'aggiornamento va approvato da Omar come ogni altra modifica.
7. **Commit.** Si usano commit conventional in italiano, coerenti con la storia del repository (`feat(ordini): …`, `test(floorplan): …`, `chore(dev): …`), con l'ID dell'epica in coda al titolo. Formato: `tipo(ambito): descrizione al presente indicativo (TS-n.m)`. Tipi ammessi: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `ci`, `perf`. Esempi: `fix(auth): separa la claim di piattaforma dal ruolo di tenant (TS-0.1)`, `test(security): aggiunge la matrice delle route per l'ondata live (TS-1.2)`, `docs(roadmap): aggiorna avanzamento TS-1 (TS-1.3)`. Il titolo della PR contiene l'ID, la descrizione riporta l'esito dei comandi e la checklist della Definition of Done (§9 della roadmap). Push, merge, tag e deploy li esegue Omar, oppure Claude Code solo dopo una conferma esplicita per quella singola azione.

### 0.4 Cosa fare se i test falliscono

Un test rosso è un'informazione, non un ostacolo da aggirare. Le regole sono le stesse per Omar e per Claude Code:

- **Mai far passare un test indebolendolo.** Sono vietati `test.skip`, `test.only`, `test.fixme`, asserzioni commentate o allentate, timeout aumentati senza una causa dimostrata, `eslint-disable` non motivati e approvati, commit con `--no-verify`.
- **Capire prima se il fallimento è preesistente.** Si esegue lo stesso test sul codice di `main`, per esempio con `git stash -u`, nuova esecuzione del test e poi `git stash pop`, oppure in un worktree separato (`git worktree add ../tavo-main main`).
- **Regressione introdotta dall'epica:** si corregge il codice, non il test. L'unica eccezione è un test che codifica un comportamento che la roadmap cambia esplicitamente (per esempio `pr` che riceve 403 su `event-revenue` in TS-0.1): in quel caso il test si aggiorna citando il task nel messaggio di commit e nella descrizione della PR.
- **Fallimento preesistente:** non si mescola con l'epica. Claude Code lo segnala con l'output, propone una correzione in un commit separato o in un task a parte e, se blocca la CI, chiede a Omar come procedere.
- **E2E instabili:** si rilancia una volta; se il fallimento si ripete è un bug da indagare con la trace di Playwright, non una flakiness da ignorare.
- **Limite di tentativi:** dopo tre tentativi di correzione senza progressi Claude Code si ferma e riporta output, ipotesi sulle cause e opzioni possibili, invece di continuare a modificare codice a caso.
- **Dati locali:** non si modifica `data/sqlite.db` a mano per far passare un test; prima di applicare migrazioni ai dati locali si esegue `pnpm db:backup`.

### 0.5 Sessioni lunghe: PC acceso e mai in sospensione

Epiche come TS-1.2, TS-3.1 o TS-6.2 richiedono sessioni lunghe con build ed E2E che durano diversi minuti. Se Windows va in sospensione la sessione si interrompe a metà di un comando e si rischia di lasciare il repository in uno stato intermedio. Prima di iniziare conviene:

- tenere il portatile collegato all'alimentatore;
- in Impostazioni → Sistema → Alimentazione e batteria → Schermo e sospensione, impostare la sospensione su "Mai" quando il PC è collegato (lo schermo può spegnersi senza problemi); in alternativa da terminale `powercfg /change standby-timeout-ac 0`, da ripristinare a fine giornata con il valore abituale, per esempio `powercfg /change standby-timeout-ac 30`;
- su un portatile, impostare "Chiusura del coperchio" su "Non fare nulla" quando è collegato all'alimentazione (Pannello di controllo → Opzioni risparmio energia);
- evitare riavvii automatici di Windows Update durante la sessione, sospendendo gli aggiornamenti o impostando l'orario di attività;
- non chiudere la finestra del terminale mentre girano `pnpm build` o `pnpm test:e2e`.

Se la sessione si interrompe comunque, si riapre Claude Code nella cartella del repository con `claude --continue` (riprende l'ultima conversazione) oppure `claude --resume` (permette di sceglierla), si controlla `git status` e si chiede a Claude Code di ripartire dall'ultimo checkpoint. I commit frequenti a ogni step garantiscono che il lavoro già verificato non vada perso.

### 0.6 Convenzioni usate nei prompt

- I segnaposto sono scritti come `<MAIUSCOLO>` e vanno sostituiti prima di incollare il prompt.
- I comandi sono gli script reali di `package.json` (`pnpm typecheck`, `pnpm lint`, `pnpm test:integration`, `pnpm test:e2e`, `pnpm build`, `pnpm db:generate`, `pnpm db:migrate`, `pnpm db:verify`, `pnpm db:backup`). `pnpm test:integration` esegue con Vitest anche i test unit e component; accetta un percorso per eseguire un singolo file. Gli script che la roadmap indica come **(nuovo)** si eseguono con `pnpm exec tsx scripts/<nome>.ts` dopo che l'epica li ha creati.
- I controlli `git grep` sono scritti con sintassi POSIX, adatta allo strumento Bash (Git Bash) di Claude Code; in PowerShell alcuni apici vanno adattati. In Git Bash gli argomenti che iniziano con `/` (per esempio `"/app/club/"`) vengono convertiti in percorsi Windows e il controllo restituirebbe 0 righe anche quando le occorrenze ci sono: si eseguono sempre con `MSYS_NO_PATHCONV=1` davanti, come indicato nel §0.4 della roadmap.
- I percorsi sono relativi alla root del repository. I numeri di riga citati dalla roadmap si riferiscono al commit `b06060a` e servono solo a ritrovare il punto.
- Fino a TS-0.4 la roadmap è `Tavo_System_Roadmap.md` in root; da TS-0.4 in poi è `docs/TAVO_SYSTEM_ROADMAP.md`. Tutti i prompt gestiscono entrambi i casi.

---

## 1. Prompt master unico

Da usare per il lavoro ordinario: Claude Code legge la roadmap, capisce da solo a che punto si è, propone il piano della prossima epica, la esegue a checkpoint e si ferma per la revisione umana a fine epica o a fine fase.

```text
Sei Claude Code e lavori sul repository TavoV2, che stiamo trasformando nella piattaforma modulare Tavo System (Core comune, verticali Club, Restaurant e Hotel, AI Gateway). Il tuo compito in questa sessione è portare avanti la prossima epica non completata della roadmap, rispettando le regole architetturali e fermandoti per la revisione umana nei punti indicati.

FONTI DA LEGGERE PRIMA DI TUTTO
1. La roadmap, per intero: Tavo_System_Roadmap.md in root. Se non esiste perché TS-0.4 è già stata completata, leggi docs/TAVO_SYSTEM_ROADMAP.md. Da qui in avanti la chiamo "la roadmap".
2. CLAUDE.md in root, se esiste, e gli ADR in docs/adr/, se esistono. Le regole di CLAUDE.md e le decisioni degli ADR valgono come vincoli.
3. Non leggere mai .env né altri file che contengono segreti; per conoscere le variabili d'ambiente usa solo .env.example.
4. Tavo_Roadmap_Master.md e docs/TAVO_SYSTEM_SPEC.md sono documenti legacy del solo verticale Club: puoi consultarli per il dettaglio funzionale, ma su architettura, sequenza e decisioni tecniche prevale sempre la roadmap. Non applicare decisioni superate elencate nel §7.2 della roadmap (modello a tre mondi, tenant club/personal, SQLite in produzione, piani rimandati, chiamate AI dirette).

FASE A — ORIENTAMENTO (sola lettura, nessuna modifica)
1. Esegui git status, git branch --show-current e git log --oneline -20. Se il working tree non è pulito o sei su main, fermati e chiedimi come procedere (la regola è: un branch per epica, nome del tipo ts-n.m/descrizione).
2. Dalla tabella di avanzamento della roadmap individua la prima fase con stato diverso da Completata o Rinviata. Dentro quella fase individua la prima epica TS-n.m non completata. Non fidarti solo della tabella: verifica lo stato reale sul codice, controllando i checkbox dei criteri di accettazione, i commit che citano l'ID (git log --oneline --grep "TS-n.m"), l'esistenza dei file e delle tabelle indicati come (nuovo) e l'esito dei controlli git grep previsti dai criteri.
3. Verifica i prerequisiti dell'epica: scheda e prerequisiti della fase nel §5, dipendenze tra epiche nel §6.2, gate commerciali e milestone nel §6.3, decisioni aperte nel §8. Se una decisione necessaria all'epica è ancora "Aperta" oppure un gate non è soddisfatto, non inventare una scelta: fermati, riassumi opzioni e raccomandazione della roadmap e chiedimi di decidere.
4. Presentami un breve rapporto di orientamento: fase ed epica individuate, stato reale con evidenze (file, commit, esito dei grep), prerequisiti soddisfatti o mancanti, decisioni o azioni umane necessarie (per esempio LOI, DPA, account su servizi esterni, impostazioni di GitHub).

FASE B — PIANO (in plan mode, nessuna modifica)
Proponi un piano di implementazione dell'epica che contenga:
- l'elenco dei task dell'epica con la stessa numerazione della roadmap e, per ciascuno, i file che toccherai, le migrazioni previste, i test da scrivere (con il nome del file) e i comandi con cui lo verificherai;
- la suddivisione in step piccoli, ciascuno committabile e verificabile da solo, raggruppati in una o più PR revisionabili in tempi brevi;
- i checkpoint in cui ti fermerai (vedi sotto) e i rischi specifici, con la mitigazione prevista dalla roadmap;
- i criteri di accettazione dell'epica copiati dalla roadmap, con il comando o il test che dimostrerà ciascuno.
Poi aspetta la mia conferma esplicita. Non iniziare a modificare file finché non ti scrivo che il piano è approvato.

FASE C — ESECUZIONE A CHECKPOINT
Per ogni step: implementa la modifica; esegui le verifiche mirate (singolo file di test con pnpm test:integration <percorso>, pnpm lint, pnpm typecheck quando tocchi tipi condivisi); crea un commit conventional in italiano nel formato "tipo(ambito): descrizione (TS-n.m)"; riassumi in poche righe cosa hai fatto, l'esito dei comandi e il prossimo step.
Fermati e chiedi conferma prima di procedere quando: stai per aggiungere o applicare una migrazione del database; tocchi autenticazione, sessioni, ruoli, permessi o isolamento tra tenant; stai per eliminare file, route o tabelle; introduci un comportamento visibile agli utenti del Club; aggiungi o aggiorni una dipendenza; il codice reale diverge da quanto descritto nella roadmap o scopri un conflitto tra roadmap e codice; un test fallisce e dopo tre tentativi non hai trovato la causa.

FASE D — CHIUSURA DELL'EPICA E REVISIONE UMANA
1. Esegui la suite completa, in sequenza: pnpm typecheck, pnpm lint, pnpm test:integration, pnpm build, pnpm test:e2e. Se l'epica ha migrazioni aggiungi pnpm db:migrate e pnpm db:verify. Esegui tutti i controlli git grep dei criteri di accettazione.
2. Verifica i criteri di accettazione uno per uno, riportando per ciascuno l'evidenza (comando e risultato, nome del test verde).
3. Compila la checklist della Definition of Done (§9 della roadmap) indicando per ogni punto se è soddisfatto o non applicabile, con motivazione.
4. Proponi, come modifica separata e da approvare, l'aggiornamento della roadmap: riga della fase nella tabella di avanzamento (stato ammesso, percentuale = task completati / task totali della fase arrotondata al 5%, note), checkbox dei criteri verificati, eventuali voci del §7.1, §8 o §10 toccate.
5. Prepara il testo della descrizione della PR: titolo con l'ID, sintesi, elenco dei commit, esito dei comandi, checklist DoD.
6. FERMATI. Non iniziare l'epica successiva, non fare push, merge o tag senza una mia conferma esplicita.
Se l'epica chiusa è l'ultima della fase, aggiungi: proposta del tag di rilascio indicato nella scheda della fase (non crearlo), rilettura del §6 (calendario), del §8 (decisioni in scadenza) e del §10 (rischi) con le modifiche proposte, e proposta di incremento della versione della roadmap nel registro modifiche.

GUARDRAIL NON NEGOZIABILI
- Non rompere il Club. Il verticale Club è in uso e deve restare rilasciabile a ogni commit: stessi URL (fino a TS-6.1, e poi solo con redirect 308 e rewrite coperti da E2E), nessuna feature rimossa, suite integration ed E2E del Club sempre verdi.
- Niente big-bang. Niente riscritture, nuovi repository, spostamenti massivi di file o cambi di stack non previsti dall'epica corrente. Si procede per strangolamento con PR piccole. I file si spostano in src/modules solo nelle epiche che lo prevedono (TS-6.2, TS-7.1, TS-9.1); il codice nuovo nasce già nella struttura target.
- Niente chiamate AI dirette. Nessun modulo importa SDK AI (@anthropic-ai/sdk, openai, @google/genai, ollama, @mistralai/*, groq-sdk) fuori da src/modules/core/ai/providers/**; nessun model ID nel codice; nessun nuovo caso d'uso AI prima che esista l'AI Gateway (TS-2.1). Tutto passa da aiGateway.run con task registrato e sensibilità dichiarata.
- Niente segreti. Non leggere .env, non stampare variabili d'ambiente, non scrivere chiavi, token, password o DSN nel codice, nei test, nei log, nei commit o nei messaggi. In .env.example solo segnaposto.
- Test verdi. Nessun test disattivato, saltato, marcato fixme o indebolito per ottenere il verde; nessun commit con --no-verify. Ogni nuova route tenant entra nella matrice di sicurezza nella stessa PR.
- Sicurezza multi-tenant lato server. Tenant, modulo, feature, stato del tenant e ruoli o permessi si verificano sempre sul server; nascondere un elemento in UI non è un controllo.
- Database. Solo migrazioni additive e generate dagli strumenti del progetto; nessuna modifica a mano del journal delle migrazioni né di data/sqlite.db; nessuna migrazione già presente su main viene modificata.
- Operazioni irreversibili o esterne. Non eseguire senza conferma esplicita: script che modificano dati reali (per esempio revoke-all-sessions, wipe-discoteche, ETL verso un database non locale), deploy, operazioni su ambienti di staging o produzione, push, merge, creazione di tag, cambi alle impostazioni di GitHub, script di valutazione che consumano crediti di provider AI. Mai git push --force, git reset --hard su lavoro non salvato o riscrittura di commit già pubblicati.
- Rispetta la colonna "Attivo da" dei guardrail del §2 della roadmap: le regole già attive sono vincolanti; quelle non ancora attive valgono come indirizzo per tutto il codice nuovo.
- In caso di dubbio o di contraddizione tra roadmap, CLAUDE.md, ADR e codice, fermati e chiedi; se confermo un'eccezione, annotala nella descrizione della PR e proponi la voce corrispondente nel §7.2 o in un ADR.

Inizia dalla FASE A.
```

---

## 2. Regole architetturali permanenti (testo per `CLAUDE.md`)

Il blocco seguente è pensato per diventare il contenuto di `CLAUDE.md` in root, che la roadmap crea in TS-0.4 (task 4). Claude Code lo legge automaticamente a ogni sessione, quindi le regole valgono anche quando il prompt non le ripete. Le regole con un'epica "attiva da" successiva a quella corrente valgono come indirizzo per il codice nuovo e diventano vincolanti, con lint e test, quando l'epica indicata viene chiusa. A ogni chiusura di fase conviene rileggere il file e aggiornare le parti che citano percorsi o strumenti cambiati (per esempio il driver del database dopo TS-3).

```text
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
- src/db/schema.ts (poi src/db/schema/<area>/) deve coincidere con il database prodotto dalle migrazioni: CHECK, indici parziali e unique dichiarati anche nello schema Drizzle.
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
```

---

## 3. Prompt di kickoff per fase

Ogni kickoff si usa all'inizio della fase corrispondente, in una sessione nuova e su un branch dedicato alla prima epica. Il prompt dà a Claude Code il contesto della fase e lo fa partire dalla prima epica non completata; le epiche successive della stessa fase si possono avviare con lo stesso kickoff (Claude Code riconosce quelle già chiuse) oppure con il prompt master del §1. Gli ID e i nomi di fasi ed epiche sono quelli della roadmap.

### TS-0 — Messa in sicurezza, rete di test, fonte di verità

```text
KICKOFF FASE TS-0 — Messa in sicurezza, rete di test, fonte di verità

MODALITÀ DI LAVORO
Leggi per intero la roadmap (Tavo_System_Roadmap.md in root oppure, dopo TS-0.4, docs/TAVO_SYSTEM_ROADMAP.md), CLAUDE.md e docs/adr/ se esistono; non leggere .env. Resta in plan mode e non modificare file finché non approvo il piano. Un branch per epica (ts-n.m/descrizione), step piccoli con verifiche mirate e commit conventional in italiano nel formato "tipo(ambito): descrizione (TS-n.m)". Fermati ai checkpoint (migrazioni, auth e permessi, cancellazioni, cambi visibili agli utenti, nuove dipendenze, divergenze dalla roadmap, test che non riesci a far passare dopo tre tentativi) e a fine epica per la revisione umana. Mai test disattivati o indeboliti, mai segreti nel codice o nei messaggi, niente push, merge, tag, deploy o azioni su ambienti reali senza mia conferma esplicita.

CONTESTO
La baseline è il branch main al commit b06060a: il repository è di fatto il verticale Club, già in uso. Il §3.2 della roadmap documenta quattro falle sfruttabili oggi: collisione tra il ruolo di tenant admin e il platform admin (src/middleware.ts, src/lib/auth.ts, src/services/auth.service.ts, src/lib/session.ts); role injection nei join e approvazione cross-tenant delle richieste AFFILIATE_CLUB (src/services/requests.service.ts); bypass della 2FA per il platform admin; revoca di sessioni e device inefficace sulle 75 route /api/club/[clubSlug], con GET finanziarie leggibili da qualsiasi ruolo. Inoltre non esiste CI (.github/ assente), i test integration clonano data/sqlite.db (src/test/integration/vitest-setup.ts), 7 migrazioni sono orfane rispetto al journal, convivono package-lock.json e pnpm-lock.yaml e la Roadmap Master v1.12 non è più allineata al codice.

OBIETTIVO
Chiudere le falle con un hotfix rilasciato entro il 18/09/2026 sull'ambiente oggi in uso (non esiste ancora una produzione: l'ambiente va identificato per nome nella PR), rendere test e CI riproducibili da un checkout pulito, sostituire la fonte di verità documentale e arrivare alla LOI del pilota entro il 02/10/2026.

PREREQUISITI E GATE
Nessun prerequisito tecnico. Gate commerciale: LOI del locale pilota entro il 02/10/2026 (azione mia, non tua). Segnalami le decisioni in scadenza D-01 (pilota anticipato su SQLite) e D-02 (modello commerciale del pilota), entrambe entro il 02/10/2026.

EPICHE E TASK INCLUSI
- TS-0.1 Hotfix privilegi e sessioni (rilascio entro 18/09/2026): 1 claim di piattaforma pa dedicata, gestita in tutte le 9 chiamate a createSessionToken di src/services/auth.service.ts (pa solo nei rami platform admin di login, verifica 2FA e buildLoginResultForUser), in src/app/api/auth/password/change/route.ts (pa riemessa solo se l'utente è ancora in platform_admins) e mai in src/services/devices.service.ts; 2 guard di piattaforma sulla claim, incluso me() in auth.service.ts, e pulizia dei commenti che citano role === "admin"; 3 script scripts/revoke-all-sessions.ts; 4 join e affiliazioni sicuri con eliminazione delle route orfane; 5 2FA per il platform admin; 6 requireFreshAuth sulle 75 route club e controllo della sessione alla connessione di serata-stream; 7 FINANCE_READ_ROLES sulle GET finanziarie; 8 test di regressione.
- TS-0.2 CI e DB di test riproducibile: 1 src/db/schema.ts allineato al DB reale (analytics_saved_views, CHECK, indici parziali e unique); 2 migrazioni orfane archiviate in drizzle-legacy/ e rimozione degli inserimenti manuali da src/db/migrate.ts; 3 DB di test creato dalle migrazioni con seed src/test/fixtures/seed.ts; 4 DB E2E dedicato data/e2e.db con seed TypeScript e DATABASE_URL passato al webServer di Playwright; 5 .github/workflows/ci.yml con job di drift basato su pnpm db:generate senza file nuovi e su scripts/check-schema-drift.ts (non su drizzle-kit check, che non confronta schema e database).
- TS-0.3 Igiene repo e tooling: 1 solo pnpm (packageManager, engines, .nvmrc, script check:all e .claude/launch.json allineati); 2 codice morto, file .bak, tsconfig.tsbuildinfo fuori dal tracking, public/uploads in .gitignore, segnaposto al posto dell'indirizzo email personale in .env.example.
- TS-0.4 Fonte di verità, DoD, pilota: 1 archiviazione dei documenti legacy in docs/legacy/club/, compresi i report storici docs/ARCHITECTURE_AUDIT_STEPS_1-5.md, docs/FINAL_AUDIT_STEPS_1-6.md, docs/STEP7_ACTIVE_EVENT_IMPLEMENTATION_REPORT.md e docs/STEP7_TECHNICAL_REVIEW_REPORT.md; 2 roadmap spostata in docs/TAVO_SYSTEM_ROADMAP.md e docs/adr/ADR-001-tavo-system.md; 3 docs/TAVO_SYSTEM_SPEC.md marcata come spec del verticale Club; 4 CLAUDE.md; 5 DoD estesa e .github/pull_request_template.md; 6 README corretto; 7 LOI con il pilota (azione umana: prepari solo materiale tecnico se te lo chiedo).

VINCOLI
- TS-0.1 si fa per prima e da sola, su un branch dedicato, prima di CI e igiene: i test di regressione girano con il setup attuale e verranno portati sul setup nuovo in TS-0.2.
- Prima di eliminare le route orfane (src/app/api/staff/requests/**, src/app/api/requests/join, src/app/api/requests/affiliate, src/app/api/clubs/join) dimostra con git grep che nessun client le chiama. Restano POST /api/affiliations/request e POST /api/admin/affiliations/[id]/approve.
- scripts/revoke-all-sessions.ts va scritto e provato solo in locale: l'esecuzione su un ambiente reale la decido io, dopo aver avvisato il pilota e gli utenti di test.
- La composizione di FINANCE_READ_ROLES (proposta: owner, admin, manager) va confermata con me prima del rilascio; l'inclusione di cassa si valida col pilota dopo il rilascio, entro la LOI, e si applica eventualmente con un hotfix.
- Misura la latenza aggiunta da requireFreshAuth su live-tables e sullo stream SSE, prima e dopo la modifica.
- In TS-0.2 la CI usa pnpm typecheck sul tsconfig.json completo, non typecheck:scoped: correggi gli errori che emergono senza escludere file. Se la migrazione da DB vuoto non si ricostruisce in modo pulito, proponimi una baseline squash documentata prima di farla.
- Branch protection su main di Sbaisider/TavoV2 e segreti della CI sono impostazioni di GitHub: prepara istruzioni precise, le applico io.
- In TS-0.4 Tavo_Roadmap_Master.md, il suo .docx e Tavo_funzionamento_completo_a_z.md si spostano solo nella PR di TS-0.4 e dopo mia conferma, con git mv e un'intestazione di supersessione, senza alterarne il contenuto storico.
- Nessuna migrazione funzionale in questa fase.

PASSI
1. Orientamento in sola lettura: stato reale di ciascuna epica e verifica dei riferimenti di codice del §3.2 e delle schede TS-0.x (i numeri di riga possono essersi spostati).
2. Piano per la prima epica non completata, nell'ordine TS-0.1 → TS-0.2 → TS-0.3 → TS-0.4, e attesa della mia conferma.
3. Esecuzione a step con checkpoint, in particolare prima di: cambiare il payload del JWT, eliminare route, modificare vitest-setup.ts o src/db/migrate.ts, rimuovere package-lock.json.
4. Chiusura di ogni epica con verifiche, criteri di accettazione, DoD e proposta di aggiornamento della roadmap; poi stop per la revisione.

VERIFICHE FINALI (in sequenza, riportando l'esito)
- pnpm test:integration src/test/integration/platform-admin-isolation.integration.test.ts   → include i casi "platform admin con TOTP dopo la verifica 2FA" e "platform admin dopo il cambio password", entrambi con accesso a /api/admin mantenuto
- pnpm test:integration src/test/integration/join-role-injection.integration.test.ts
- pnpm test:integration src/test/integration/club-api-fresh-auth.integration.test.ts (o il nome scelto per il test di revoca e ruoli)
- git grep -nE "role (===|!==) ['\"]admin['\"]" -- src   → nessuna riga
- git ls-files package-lock.json "*.bak" tsconfig.tsbuildinfo   → nessuna riga
- pnpm install --frozen-lockfile
- pnpm typecheck
- pnpm lint
- pnpm test:integration, anche da un clone pulito senza data/sqlite.db (per esempio git clone . ../tavo-clean, poi pnpm install e pnpm test:integration nella copia)
- pnpm build
- pnpm test:e2e
- pnpm db:generate su checkout pulito, poi git status --porcelain -- drizzle   → nessun file nuovo o modificato
- pnpm exec tsx scripts/check-schema-drift.ts   → nessuna differenza tra DB migrato da vuoto e schema.ts
- git grep -n "IMPLEMENTATION_ROADMAP" -- docs README.md   → solo occorrenze dentro docs/legacy/
- workflow CI verde sulla PR, verificato su GitHub

DOCUMENTI DA AGGIORNARE
- Roadmap: riga TS-0 della tabella di avanzamento, checkbox dei criteri di TS-0.1..TS-0.4, stato di D-01 e D-02 nel §8 se decise. Da TS-0.4 il file vive in docs/TAVO_SYSTEM_ROADMAP.md.
- Nuovi: CLAUDE.md (testo del §2 di Tavo_System_Prompts.md), docs/adr/ADR-001-tavo-system.md con le decisioni superate del §7.2, .github/pull_request_template.md con la checklist del §9, docs/legacy/club/ con nota di supersessione.
- README.md (rimando alla nuova roadmap; sezione Auth senza il supporto Authorization: Bearer inesistente) e docs/TAVO_SYSTEM_SPEC.md (marcata come spec del Club, rimandi a IMPLEMENTATION_ROADMAP corretti).

CRITERI DI CHIUSURA FASE
- Criteri di accettazione di TS-0.1, TS-0.2, TS-0.3 e TS-0.4 spuntati con evidenza.
- Tag club-v1.12.1 creato (da me) e hotfix rilasciato entro il 18/09/2026.
- CI verde da clone pulito e branch protection attiva su main.
- LOI firmata entro il 02/10/2026, oppure spostamento del gate registrato nella tabella di avanzamento con la nuova data.
- Riga TS-0 a Completata 100% e versione della roadmap incrementata nel registro modifiche.

Inizia dall'orientamento.
```

### TS-1 — Core minimo nel monolite: entitlement, stato tenant, gateway in-process, confini

```text
KICKOFF FASE TS-1 — Core minimo nel monolite: entitlement, stato tenant, gateway in-process, confini

MODALITÀ DI LAVORO
Leggi per intero la roadmap (docs/TAVO_SYSTEM_ROADMAP.md, oppure Tavo_System_Roadmap.md in root se TS-0.4 non è ancora chiusa), CLAUDE.md e docs/adr/; non leggere .env. Resta in plan mode e non modificare file finché non approvo il piano. Un branch per epica (per il codemod anche un branch per ondata), step piccoli con verifiche mirate e commit conventional in italiano "tipo(ambito): descrizione (TS-n.m)". Fermati ai checkpoint (migrazioni, auth e permessi, cancellazioni, cambi visibili, nuove dipendenze, divergenze dalla roadmap, test che non passano dopo tre tentativi) e a fine epica per la revisione umana. Mai test disattivati o indeboliti, mai segreti, niente push, merge, tag o deploy senza conferma.

CONTESTO
TS-0 è chiusa: CI verde, DB di test creato dalle migrazioni, CLAUDE.md e ADR-001 presenti. Oggi tenants.plan vale sempre 'default' e non viene mai letto, tenants.status non viene mai controllato, non esistono tabelle di entitlement. La risoluzione di tenant, membership e ruoli è ripetuta a mano in 65 route, resolveClubApprover (src/lib/club-route.ts) è usato in 9 e withApiErrorHandling solo in 3 route su 159. Il test cross-tenant copre 8 route club su 75. Non ci sono confini di import, server-only non è mai usato e ci sono 7 righe di import da src/components verso src/app, in 2 file.

OBIETTIVO
Rendere tecnica la regola "modulo non venduto = inaccessibile", applicare lo stato del tenant e far passare tutte le API tenant da un unico punto (withTenantRoute), con confini imposti dal lint e un contesto di richiesta (AsyncLocalStorage) pronto per campi standard, RLS e log. Nessun cambio di URL.

PREREQUISITI E GATE
- TS-0 completata con CI verde e DB di test riproducibile (TS-0.2).
- Decisione D-03 sullo schema URL entro il 05/10/2026: se è ancora aperta fermati e chiedimela. In ogni caso il resolver del modulo va progettato per /api/t/[tenantSlug]/<modulo>, anche se gli URL cambiano solo in TS-6.1.
- Segnalami la scadenza di D-04 (secondo sviluppatore) al 30/10/2026.

EPICHE E TASK INCLUSI
- TS-1.1 Entitlement e ciclo di vita del tenant: 1 migrazione additiva (primo numero libero dopo 0065, indicativamente drizzle/0066_entitlements.sql) con plans, plan_modules, plan_features, tenant_modules, tenant_feature_overrides e campi standard; 2 src/modules/core/entitlements/registry.ts ed entitlements.service.ts (getForTenant con cache per richiesta, requireModule, requireFeature, checkLimit, errori MODULE_NOT_ACTIVE, FEATURE_NOT_INCLUDED, LIMIT_REACHED, TENANT_SUSPENDED); 3 stato del tenant esteso a trial/active/past_due/suspended/cancelled e backfill (tenant club con modulo club attivo e piano pilot, tenant personal senza moduli), con seed di plan_modules e plan_features del piano pilot che abilita club.floorplan, club.ocr_bolle e core.analytics.export e lascia i limiti illimitati; 4 enforcement nei punti esistenti (locations.max, users.max, staff.max, events.monthly_max, reservations.monthly_max, club.floorplan, club.ocr_bolle, layout club con pagine "modulo non incluso" e "account sospeso"; storage.max_mb dichiarato ora e applicato in TS-4.2); 5 console di piattaforma src/app/app/admin/tenants/ e src/app/api/admin/tenants/[id]/route.ts con audit; 6 controllo in scripts/verify-db.ts.
- TS-1.2 withTenantRoute e matrice di sicurezza: 1 wrapper unico src/modules/core/tenancy/with-tenant-route.ts; 2 src/modules/core/tenancy/request-context.ts con AsyncLocalStorage; 3 codemod in 4 ondate (live e stream; ordini; magazzino e menu; team e analytics) più le 6 route con tenantId in query o body; 4 scripts/list-tenant-routes.ts e src/test/integration/tenant-route-matrix.integration.test.ts; 5 regola ESLint locale che impone il wrapper.
- TS-1.3 Confini modulari per il codice nuovo: 1 src/modules/core e src/modules/club solo per il codice nuovo; 2 regole no-restricted-imports in eslint.config.mjs; 3 "server-only" e plugin event-table-live-boundary basato su glob; 4 spostamento delle inversioni components → app in src/modules/club/reservations/ui/; 5 src/test/unit/lint-boundaries.test.ts.

VINCOLI
- Nessun cambio di URL e nessun cambiamento visibile per gli utenti dei tenant club attivi, salvo la nuova console admin.
- Migrazione solo additiva, con campi standard sulle tabelle nuove; source = manual (niente billing fino a TS-5.5); tenants.plan passa da default a pilot come riferimento logico a plans.code; l'estensione di tenants.status è solo applicativa (la colonna SQLite non ha CHECK).
- Prima di ogni ondata del codemod scrivi e fai girare la porzione di matrice corrispondente; un'ondata per PR. Per serata-stream preserva l'autenticazione alla connessione, coperta da serata-stream.integration.test.ts.
- Il modulo si ricava dal path (/api/club/... → club) in modo compatibile con /api/t/[tenantSlug]/<modulo>; resolveClubApprover viene assorbito dal wrapper.
- Cache per richiesta di tenant, membership ed entitlement. Misura il p95 locale di GET /api/club/[slug]/live-tables con lo stesso script di benchmark prima di TS-1.2 e dopo l'ultima ondata: crescita massima 15 ms. Se lo script non esiste, proponine uno semplice e committalo prima della misura iniziale.
- L'alias @/* resta invariato: tsconfig.json e vitest.config.mjs non cambiano. "server-only" non deve rompere i client component: pnpm build dopo ogni aggiunta.
- Le regole di lint entrano direttamente in error. L'unica eccezione ammessa alla regola sugli SDK AI è src/services/bolla-ocr.service.ts, dichiarata e commentata esplicitamente in eslint.config.mjs e da rimuovere in TS-2.2.

PASSI
1. Orientamento: stato reale delle epiche, numero di migrazione disponibile in drizzle/meta/_journal.json, inventario delle 75 route club e delle 6 route con tenantId.
2. Piano per la prima epica non completata, nell'ordine TS-1.1 → TS-1.2 → TS-1.3 (TS-2.1 dipende da TS-1.1 e TS-1.3), e attesa della conferma.
3. Checkpoint obbligatori: prima della migrazione e del backfill; prima di ogni ondata del codemod; prima di attivare in error ciascuna regola di lint.
4. Chiusura di ogni epica con verifiche, criteri, DoD e proposta di aggiornamento della roadmap; poi stop.

VERIFICHE FINALI (in sequenza, riportando l'esito)
- pnpm db:migrate
- pnpm db:verify   → ogni tenant club ha il modulo club attivo e le feature club.floorplan e club.ocr_bolle abilitate
- pnpm test:integration src/test/integration/entitlements.integration.test.ts   → in TS-1.1 verifica servizio e layout; i casi 403 MODULE_NOT_ACTIVE e 423 TENANT_SUSPENDED su tutte le API si verificano nella matrice di TS-1.2
- pnpm exec tsx scripts/list-tenant-routes.ts   → 75 route club più le 6 con tenantId
- pnpm test:integration src/test/integration/tenant-route-matrix.integration.test.ts
- pnpm test:integration src/test/unit/lint-boundaries.test.ts
- git grep -n "tenantsRepo.findBySlug" -- src/app/api/club   → nessuna riga
- git grep -L "server-only" -- src/services src/repos   → nessun file
- misura p95 di live-tables prima e dopo, riportata nella descrizione della PR
- pnpm typecheck
- pnpm lint
- pnpm test:integration
- pnpm build
- pnpm test:e2e

DOCUMENTI DA AGGIORNARE
- Roadmap: riga TS-1 e checkbox dei criteri di TS-1.1, TS-1.2, TS-1.3; stato di D-03 (e D-04 se presa) con link all'ADR.
- ADR per D-03 in docs/adr/.
- CLAUDE.md: percorsi reali di with-tenant-route.ts, request-context.ts, registry.ts ed entitlements.service.ts; G-01, G-02, G-03, G-11, G-12 e G-15 indicati come ormai vincolanti.
- Appendice B della roadmap, solo se i percorsi effettivi differiscono da quelli previsti.

CRITERI DI CHIUSURA FASE
- Criteri di accettazione di TS-1.1, TS-1.2 e TS-1.3 spuntati con evidenza; matrice su 75 route club su 75 più le 6 con tenantId.
- Regole di confine e regola su withTenantRoute attive in error.
- Tag club-v1.13.0 creato (da me); riga TS-1 a Completata 100%; revisione di §6, §8 e §10 e versione della roadmap incrementata.

Inizia dall'orientamento.
```

### TS-2 — AI Gateway v0 e Club pronto per il pilota

```text
KICKOFF FASE TS-2 — AI Gateway v0 e Club pronto per il pilota

MODALITÀ DI LAVORO
Leggi per intero la roadmap (docs/TAVO_SYSTEM_ROADMAP.md; se non esiste, Tavo_System_Roadmap.md in root), CLAUDE.md e docs/adr/; non leggere .env. Resta in plan mode e non modificare file finché non approvo il piano. Un branch per epica, step piccoli con verifiche mirate e commit conventional in italiano "tipo(ambito): descrizione (TS-n.m)". Fermati ai checkpoint (migrazioni, auth e permessi, cancellazioni, cambi visibili, nuove dipendenze, divergenze dalla roadmap, test che non passano dopo tre tentativi) e a fine epica per la revisione umana. Mai test disattivati o indeboliti, mai segreti, niente push, merge, tag o deploy senza conferma.

CONTESTO
TS-1 è chiusa: esistono entitlement con le feature ai.*, withTenantRoute, il contesto AsyncLocalStorage e la regola di lint sugli SDK AI, con l'eccezione temporanea su src/services/bolla-ocr.service.ts. Quel service è oggi l'unica chiamata AI e viola il gateway: istanzia l'SDK Anthropic 0.32.1 nel dominio, ha il modello scritto nel codice, non legge response.usage, usa i default dell'SDK (600 s, 2 retry), imposta max_tokens a 4096 senza controllare stop_reason, analizza solo la prima pagina del PDF (ocrClient.ts) e la route stock-loads/ocr inoltra al client il messaggio d'errore del provider. L'informativa privacy non elenca alcun provider AI. Sul fronte Club, il backend multi-stanza esiste già (drizzle/0065_floorplan_multiroom.sql) ma manca la UI della serata, e e2e/floorplan-flow.spec.ts contiene un test.fixme.

OBIETTIVO
Nessun modulo chiama più Claude direttamente: l'OCR delle bolle (F4) passa dall'AI Gateway con costi, budget, consenso e log per tenant. Si chiudono solo i residui Club che il pilota giudica bloccanti.

PREREQUISITI E GATE
- TS-1.1 (feature ai.*) e TS-1.3 (lint sugli SDK) completate; TS-1.2 per la route OCR.
- Decisione D-05 (OCR dei DDT su provider esterno prima dell'AI locale) entro il 02/11/2026: se è aperta, fermati e chiedimela.
- Per TS-2.2: 30 DDT reali anonimizzati forniti dal pilota; se non sono ancora arrivati usa i DDT di sviluppo e marca come provvisoria la scelta del modello. DPA con il provider e opzione di non addestramento sono azioni mie.
- Per TS-2.3: seed E2E con platform admin (TS-0.2) e lista dei residui che porto io dopo il confronto col pilota.

EPICHE E TASK INCLUSI
- TS-2.1 AI Gateway v0: 1 struttura src/modules/core/ai/ (gateway.ts, task-registry.ts, policy.ts, budget.ts, pricing.ts, ports.ts, errors.ts, providers/anthropic.provider.ts, providers/fake.provider.ts) con interfaccia aiGateway.run e codici d'errore previsti; 2 pipeline in 8 passi; 3 config/ai-models.json validato da model-catalog.ts, override AI_MODELS_CONFIG, kill switch AI_GATEWAY_DISABLED, .env.example aggiornato; 4 tabelle ai_requests e tenant_ai_settings; 5 budget soft/hard con notifica all'80%, preset RATE_LIMITS.aiPerTenantTask, timeout 60 s, maxRetries 1, gestione di stop_reason; 6 test src/test/unit/ai-gateway/{gateway,policy,budget}.test.ts con FakeAiProvider.
- TS-2.2 OCR bolle (F4) via gateway: 1 task inventory.ddt_extract (confidential) in src/modules/core/ai/tasks/inventory-ddt-extract.task.ts, bolla-ocr.service.ts senza SDK, upgrade dell'SDK confinato nell'adapter con output strutturato e zod come seconda validazione; 2 route sotto withTenantRoute({ module: 'club', feature: 'club.ocr_bolle', rateLimit: 'aiPerTenantTask' }), errori del provider solo verso reportError, MIME verificato lato server, colonna nullable stock_loads.ai_request_id propagata da StockListClient.tsx e registrata nell'audit stock_load.created; 3 ocrClient.ts fino a 5 pagine e immagini ridimensionate a circa 1568 px sul lato lungo; 4 consenso allow_external_confidential con pagina src/app/app/club/[clubSlug]/impostazioni/ai/ e informativa privacy aggiornata; 5 eval set evals/ddt/ con script offline e REPORT.md.
- TS-2.3 Residui Club bloccanti per il pilota: 1 triage (F1 B.10, B.11, B.13; F2; F5; F6 G.3, G.8) con esito registrato nel §7.1; 2 F2 multi-piantina: UI della serata multi-stanza con selettore della stanza, platform admin nel seed E2E, data-testid stabili, rimozione del test.fixme; 3 implementazione dei soli residui bloccanti, al massimo 2 oltre alla serata multi-stanza, gli altri nel backlog di TS-5.1.

VINCOLI
- Nessun nuovo caso d'uso AI oltre inventory.ddt_extract.
- Per l'upgrade dell'SDK consulta la documentazione ufficiale della versione che installi (output strutturato, stop_reason, usage, timeout), non la memoria; le modifiche restano nell'adapter e sono coperte dai test con provider fake.
- Nessun model ID nel codice, solo chiavi logiche. Il modello scelto resta provvisorio finché REPORT.md non lo giustifica e io non lo confermo.
- ai_requests non salva mai l'input in chiaro (solo hash sha256 e dimensione); dell'output salva il contenuto o solo l'hash secondo la sensibilità.
- I test non chiamano mai provider reali. Lo script di eval è fuori dalla CI e lo esegui solo con il mio via libera esplicito, perché consuma crediti: la chiave la fornisco io tramite ambiente.
- Tenant senza consenso → 403 AI_CONSENT_REQUIRED; tenant senza feature o consenso continuano a compilare il carico a mano come oggi.
- L'anteprima OCR non si salva mai senza conferma umana (G-08); l'abbinamento ai prodotti resta deterministico in src/services/bolla-product-match.service.ts, fuori dal gateway.
- A fine TS-2.2 rimuovi da eslint.config.mjs l'eccezione temporanea su bolla-ocr.service.ts.
- Per informativa privacy e DPA prepari il testo tecnico; validazione legale e firma sono mie.
- Triage con timebox di 2 giorni; implementi solo le voci etichettate bloccanti nella lista approvata per iscritto dal pilota, al massimo 2 oltre alla serata multi-stanza. Se la lista ne contiene di più, fermati prima di iniziare e proponimi la registrazione dello slittamento nella tabella di avanzamento.

PASSI
1. Orientamento: stato reale delle epiche, flusso OCR attuale end-to-end, versione installata dell'SDK.
2. Piano per la prima epica non completata, nell'ordine TS-2.1 → TS-2.2 → TS-2.3 (TS-2.3 dipende solo da TS-0.2 e può procedere in parallelo), e attesa della conferma.
3. Checkpoint obbligatori: migrazione di ai_requests e tenant_ai_settings; upgrade dell'SDK; passaggio della route OCR al gateway; modifica dell'informativa privacy; esecuzione dell'eval; avvio dell'implementazione dei residui.
4. Chiusura di ogni epica con verifiche, criteri, DoD e proposta di aggiornamento della roadmap; poi stop.

VERIFICHE FINALI (in sequenza, riportando l'esito)
- pnpm db:migrate
- pnpm db:verify
- pnpm test:integration src/test/unit/ai-gateway
- pnpm test:integration src/test/integration/stock-loads-ocr-route.integration.test.ts
- git grep -n "@anthropic-ai/sdk" -- src   → solo src/modules/core/ai/providers/anthropic.provider.ts
- git grep -nE "claude-(opus|sonnet|haiku|[0-9])" -- src   → nessuna riga (model ID solo in config/ai-models.json)
- git grep -n "test.fixme" -- e2e   → nessuna riga
- evals/ddt/REPORT.md con accuratezza sulle righe pari o superiore alla soglia concordata (per esempio 85%)
- pnpm typecheck
- pnpm lint
- pnpm test:integration
- pnpm build
- pnpm test:e2e   (flusso admin piantina e serata multi-stanza inclusi)

DOCUMENTI DA AGGIORNARE
- Roadmap: riga TS-2, checkbox dei criteri, colonna "Note" del §7.1 con l'esito del triage, D-05 con link all'ADR, eventuale rischio nel §10 se l'accuratezza è sotto soglia.
- ADR per D-05 in docs/adr/; .env.example con AI_GATEWAY_DISABLED e AI_MODELS_CONFIG come segnaposto; evals/ddt/REPORT.md; src/app/(legal)/privacy/page.tsx.
- CLAUDE.md: percorsi reali del gateway, del registro dei task e del catalogo modelli; G-06, G-07 e G-08 indicati come vincolanti.

CRITERI DI CHIUSURA FASE
- Criteri di accettazione di TS-2.1, TS-2.2 e TS-2.3 spuntati con evidenza; lista dei residui approvata per iscritto dal pilota.
- OCR attivo solo per i tenant con feature e consenso; serata multi-stanza disponibile; E2E senza fixme.
- Tag club-v1.14.0 creato (da me); riga TS-2 a Completata 100%; revisione di §6, §8 e §10 e versione della roadmap incrementata.

Inizia dall'orientamento.
```

### TS-3 — PostgreSQL: data access async, schema pg con campi standard, ETL

```text
KICKOFF FASE TS-3 — PostgreSQL: data access async, schema pg con campi standard, ETL

MODALITÀ DI LAVORO
Leggi per intero la roadmap (docs/TAVO_SYSTEM_ROADMAP.md; se non esiste, Tavo_System_Roadmap.md in root), CLAUDE.md e docs/adr/; non leggere .env. Resta in plan mode e non modificare file finché non approvo il piano. Un branch per epica e, dentro TS-3.1, una PR per service o area; step piccoli con verifiche mirate e commit conventional in italiano "tipo(ambito): descrizione (TS-n.m)". Fermati ai checkpoint (migrazioni, auth e permessi, cancellazioni, cambi visibili, nuove dipendenze, divergenze dalla roadmap, test che non passano dopo tre tentativi) e a fine epica per la revisione umana. Mai test disattivati o indeboliti, mai segreti, niente push, merge, tag, deploy o accessi a database non locali senza conferma.

CONTESTO
Il Club gira ancora su SQLite con codice sincrono: 33 file importano sqliteDb, ci sono 183 chiamate .prepare(), 35 transazioni sincrone in 15 file e 10 funzioni *Sync; 8 pagine RSC eseguono SQL; restano costrutti non portabili (strftime, COLLATE NOCASE, letterali booleani =0/=1, PRAGMA table_info). drizzle.config.ts usa il dialetto sqlite e lo schema è un unico file con 51 tabelle; updated_by e deleted_at mancano ovunque; event_order_items e stock_load_items non hanno tenant_id; il lock di event_table_live confronta stringhe di updated_at; il tenant personal viene creato solo con il signup via email. Non esiste alcuno script ETL. Il contesto AsyncLocalStorage di TS-1.2 è disponibile.

OBIETTIVO
Portare il Club su PostgreSQL prima dei dati reali del pilota: codice asincrono e indipendente dal driver, schema pg-core separato per area con campi standard nativi, test su PostgreSQL, ETL e cutover provati su un PostgreSQL gestito di staging predisposto in questa fase (l'ambiente applicativo di staging arriva in TS-4.1).

PREREQUISITI E GATE
- TS-0.2 (DB di test dalle migrazioni) e TS-1.2 (contesto AsyncLocalStorage) completate.
- Decisioni D-06 (provider cloud) e D-07 (namespace PostgreSQL) entro il 23/11/2026: se aperte, fermati e chiedimele.
- Dentro TS-3.2 serve una mia decisione su quale sistema di template piantine resta tra floorplan_templates e global_floorplan_layouts.
- Vincolo di fase: freeze delle feature Club per tutta la durata, solo hotfix.

EPICHE E TASK INCLUSI
- TS-3.1 Data access async: 1 src/db/client.ts con factory, runInTransaction e mapDbError al posto dei 5 controlli sparsi su SQLITE_CONSTRAINT, più regola di lint che vieta sqliteDb e better-sqlite3 fuori da src/db; 2 passo intermedio con @libsql/client: riscrittura delle 35 transazioni sincrone e delle 183 .prepare() con il query builder, eliminazione delle 10 funzioni *Sync, returning al posto di changes e lastInsertRowid; 3 query delle 8 pagine RSC spostate nei service; 4 portabilità del SQL.
- TS-3.2 Schema pg-core e modello dati target: 1 src/db/schema/{platform,core,club}/*.ts con pgSchema e drizzle.config.ts in postgresql (timestamptz esposti come stringhe ISO, jsonb, boolean nativi, CHECK, indici con tenant_id primo); 2 campi standard nativi valorizzati da $defaultFn e $onUpdate leggendo il contesto; 3 tenant_id su event_order_items e stock_load_items, colonna version su event_table_live; 4 platform.organizations, tenants.organization_id, locations.vertical, esclusione di table_requests e pending_signups; 5 niente tenant personal né ruolo customer, con riscrittura di login, me(), verifica email, signup OAuth, src/lib/space-switch.ts e src/app/app/page.tsx.
- TS-3.3 Test su Postgres e concorrenza: 1 PGlite in src/test/integration/vitest-setup.ts con migrazioni PostgreSQL e seed TypeScript, job CI settimanale su Postgres reale; 2 invarianti di concorrenza su riserva di stock e serata aperta unica, con src/test/integration/concurrency.integration.test.ts.
- TS-3.4 ETL e cutover provati: 1 scripts/etl-sqlite-to-pg.ts e scripts/etl-verify.ts; 2 runbook docs/ops/cutover-pg.md con due dry-run, freeze, backup, switch e rollback; 3 script operativi riscritti per PostgreSQL (verify-db, cleanup-users, wipe-discoteche, backup-db con pg_dump); 4 staging dati minimo: istanza PostgreSQL gestita UE (provider di D-06) su cui girano i dry-run, con l'app avviata in locale o in CI contro quel database.

VINCOLI
- Freeze: nessuna feature Club; gli hotfix si fanno su branch separati da main.
- Il passo libsql è separato dal cambio di dialetto: a fine TS-3.1 tutto gira su libsql con file SQLite e test verdi, prima di toccare pg-core.
- Nessun cambio di comportamento: i test integration esistenti sono la rete di sicurezza e si adattano solo meccanicamente (async).
- Ogni nuova dipendenza (@libsql/client, PGlite, driver pg, pacchetti Drizzle per pg) passa da un checkpoint, con versione fissata.
- Timestamp come timestamptz esposti come stringhe ISO, così contratti TypeScript e usi di toISOString() non cambiano. Campi standard solo dal contesto, mai passati a mano; il comportamento di soft delete arriva in TS-6.3. RLS non fa parte di questa fase (TS-5.2).
- Chiedimi conferma prima di rimuovere la logica del tenant personal, perché cambia flussi di login visibili.
- Migrazioni PostgreSQL in una cartella dedicata al dialetto; le migrazioni SQLite restano in archivio in sola lettura come riferimento per l'ETL.
- L'ETL legge SQLite in sola lettura e non modifica mai data/sqlite.db; gira su PostgreSQL locale o, con mia conferma, su staging. Le stringhe di connessione le fornisco io tramite ambiente e non compaiono mai in codice, log o messaggi.
- Il rollback a SQLite deve essere provato e durare meno di 15 minuti.
- Pausa natalizia 21/12/2026–01/01/2027: pianifica TS-3.1 e buona parte di TS-3.2 prima, i dry-run ETL dopo. Se la fase rischia di superare il 22/01/2027 avvisami subito: il fallback 1:1 senza pgSchema lo decido io e va registrato.

PASSI
1. Orientamento: inventario aggiornato di sqliteDb, .prepare(), transazioni sincrone e funzioni *Sync con i conteggi rispetto alla baseline; stato reale delle epiche.
2. Piano per la prima epica non completata, nell'ordine TS-3.1 → TS-3.2 → TS-3.3 → TS-3.4, e attesa della conferma.
3. Checkpoint obbligatori: introduzione di libsql; ogni gruppo di transazioni di src/services/event-orders.service.ts; schema pg-core completo prima di generare la baseline; decisioni su tenant personal e template piantine; setup di PGlite; primo dry-run ETL.
4. Chiusura di ogni epica con verifiche, criteri, DoD e proposta di aggiornamento della roadmap; poi stop.

VERIFICHE FINALI (in sequenza, riportando l'esito)
- git grep -nE "sqliteDb|\.prepare\(" -- src ":!src/test" ":!src/db"   → nessuna riga
- pnpm test:integration e pnpm test:e2e verdi sul driver libsql (fine TS-3.1)
- pnpm db:generate   → baseline PostgreSQL; applicazione su DB vuoto verde in CI
- pnpm test:integration src/test/integration/standard-fields.integration.test.ts
- pnpm test:integration <file del test di parità del signup email/OAuth>
- pnpm test:integration src/test/integration/concurrency.integration.test.ts   → 20 ordini paralleli, stock mai sotto zero
- pnpm test:integration su PGlite; job settimanale su Postgres reale verde (avviato manualmente una volta)
- pnpm exec tsx scripts/etl-sqlite-to-pg.ts e pnpm exec tsx scripts/etl-verify.ts su due dry-run consecutivi sul PostgreSQL gestito di staging, con mia conferma   → nessuna differenza; smoke ed E2E verdi con l'app avviata contro quel database
- rollback a SQLite cronometrato sotto i 15 minuti e registrato in docs/ops/cutover-pg.md
- pnpm db:verify e pnpm db:backup nella versione PostgreSQL
- pnpm typecheck
- pnpm lint
- pnpm build

DOCUMENTI DA AGGIORNARE
- Roadmap: riga TS-3 (con nota sul freeze e su eventuali slittamenti), checkbox dei criteri, D-06 e D-07 con link agli ADR, note dell'Appendice A sui nomi target effettivi, rischio R-02 nel §10 se la fase slitta.
- ADR per D-06, D-07 e per la scelta del sistema di template piantine.
- docs/ops/cutover-pg.md, docs/db-backup.md allineato a pg_dump.
- CLAUDE.md: src/db/client.ts, runInTransaction, dialetto PostgreSQL, PGlite nei test, timestamptz come stringhe ISO; G-10 e G-14 indicati come vincolanti.

CRITERI DI CHIUSURA FASE
- Criteri di accettazione di TS-3.1, TS-3.2, TS-3.3 e TS-3.4 spuntati con evidenza.
- Club funzionante sul PostgreSQL gestito di staging (app avviata in locale o in CI); il cutover di produzione è rimandato a TS-4.1.
- Tag club-v1.15.0 creato (da me); freeze revocato solo con mia conferma; riga TS-3 a Completata 100%; revisione di §6, §8 e §10 e versione della roadmap incrementata.

Inizia dall'orientamento.
```

### TS-4 — Cloud UE e go-live pilota Tavo x Club

```text
KICKOFF FASE TS-4 — Cloud UE e go-live pilota Tavo x Club

MODALITÀ DI LAVORO
Leggi per intero la roadmap (docs/TAVO_SYSTEM_ROADMAP.md), CLAUDE.md e docs/adr/, in particolare docs/ops/cutover-pg.md; non leggere .env. Resta in plan mode e non modificare file finché non approvo il piano. Un branch per epica, step piccoli con verifiche mirate e commit conventional in italiano "tipo(ambito): descrizione (TS-n.m)". Fermati ai checkpoint (migrazioni, auth e permessi, cancellazioni, cambi visibili, nuove dipendenze, divergenze dalla roadmap, test che non passano dopo tre tentativi) e a fine epica per la revisione umana. Mai test disattivati o indeboliti, mai segreti, e nessuna azione su staging, produzione, DNS o console di servizi esterni senza mia conferma esplicita per quella singola azione.

CONTESTO
TS-3 è chiusa: il Club gira sul PostgreSQL gestito di staging (senza ancora un ambiente applicativo di staging) e ETL e rollback sono stati provati. Oggi non esiste un Dockerfile, next.config.mjs non ha output standalone né header di sicurezza, le immagini dei prodotti finiscono in public/uploads/products senza separazione per tenant e logo_asset_id è orfano, gli errori vanno su data/errors.log, Sentry non è installato, non c'è /api/health, il backup è solo uno snapshot locale e rate-limit.ts si fida degli header per l'IP. Il titolo del layout parla ancora di "nightlife" e il manifest di "Gestionale serate" e "locali e discoteche". Manifest, service worker e push (J.1–J.4) esistono già nel codice.

OBIETTIVO
Mettere il Club in produzione su cloud UE in configurazione single-instance, con PostgreSQL gestito con PITR, object storage, osservabilità, backup off-site, security review e i requisiti F9 necessari al pilota.

PREREQUISITI E GATE
- TS-3 completata; LOI firmata con perimetro e data della prima serata.
- Decisione D-08 (dominio canonico) entro il 04/01/2027, prima di configurare OAuth e SMTP di produzione; D-06 chiusa. Se una delle due è aperta, fermati e chiedimela.
- Account su PaaS, PostgreSQL gestito, object storage, Sentry, uptime monitor e dominio li creo e configuro io.

EPICHE E TASK INCLUSI
- TS-4.1 Deploy e CD: 1 Dockerfile con output standalone e runtime Node persistente (necessario per SSE e, da TS-5.4, per il worker), ambienti staging e prod separati su PaaS UE con segreti per ambiente; 2 PostgreSQL gestito UE con PITR (istanza di staging già creata in TS-3.4, si aggiunge quella di produzione) e cutover di produzione secondo docs/ops/cutover-pg.md; 3 workflow di CD: staging a ogni merge su main, produzione da tag club-v*, restaurant-v* o hotel-v*, migrazioni nello step di release prima dello switch del traffico; 4 dominio canonico con SSL, redirect URI OAuth (src/lib/oauth/providers.ts) e SMTP di produzione (src/lib/mailer.ts), voce J.6.
- TS-4.2 Object storage: 1 src/modules/core/files/storage-port.ts con driver local e S3-compatibile, tabella core.files e checkLimit('storage.max_mb') prima di ogni scrittura; 2 migrazione degli usi esistenti: route immagine prodotto tramite la porta, products.image_url → file_id, public_club_profiles.logo_asset_id e floorplans.background_image verso core.files, URL firmati o route proxy con verifica della membership, script di migrazione dei file già presenti.
- TS-4.3 Osservabilità, backup, sicurezza (F8): 1 @sentry/nextjs collegato a src/instrumentation.ts e src/lib/error-reporter.ts senza più data/errors.log, logger strutturato su stdout con requestId, tenantId e userId, src/app/api/health/route.ts, uptime monitor e status page (J.10); 2 pg_dump cifrato notturno verso un bucket di object storage UE di un secondo provider (o di una regione diversa) in aggiunta al PITR, senza server propri che in questa fase non esistono, restore drill mensile con verifica automatica, backup dello storage (I.9); 3 CSP, HSTS, frame-ancestors e Referrer-Policy in next.config.mjs, verifica di Origin e Sec-Fetch-Site sulle mutazioni con cookie dentro withTenantRoute, IP solo da proxy fidato in src/lib/rate-limit.ts; 4 security review cross-tenant e JWT (I.7) con report in docs/security/ e profiling di live-tables, event-orders e SSE (I.11).
- TS-4.4 Release pilota (F9): 1 Playwright su pnpm build + next start con i flussi login, serata completa, OCR con FakeAiProvider, modulo inattivo, onboarding assistito; 2 performance budget J.5 (LCP < 2,5 s, CLS < 0,1) in docs/PWA_PERFORMANCE_BUDGET.md, cookie banner J.7, privacy e termini definitivi, template email comuni J.9; 3 testi neutri di piattaforma in src/app/layout.tsx ("Sistema operativo per la nightlife") e public/manifest.webmanifest ("Gestionale serate", "Gestionale per locali e discoteche"); 4 configurazione del tenant pilota e docs/ops/runbook-serata.md.

VINCOLI
- Single-instance fino a TS-6.5: nessuna infrastruttura multi-istanza, nessun Redis.
- Solo Docker e variabili d'ambiente standard: nessun servizio proprietario del PaaS nel codice applicativo.
- I segreti vivono solo nei gestori di segreti di PaaS e GitHub e li imposto io; nel codice e in .env.example compaiono solo i nomi con valori segnaposto.
- Non esegui deploy, migrazioni di produzione, cutover, modifiche DNS o alle console OAuth: prepari workflow, script e checklist, e io eseguo o approvo ogni singola azione. Operazioni di produzione solo in orario diurno feriale, mai nel weekend o durante le serate. Il cutover di produzione segue docs/ops/cutover-pg.md passo per passo con me presente.
- La CSP non deve rompere lo stream serata-stream, il service worker, l'installazione della PWA, il worker di pdfjs e la fotocamera per i QR: verifica in staging.
- Sentry riceve solo identificativi, non dati personali: configura lo scrubbing; il DSN arriva da variabile d'ambiente.
- Regola di lint che vieta scritture in public/uploads; test cross-tenant sui file.
- Gli E2E sulla build di produzione usano FakeAiProvider, mai provider reali.
- Testi legali e cookie banner: prepari la bozza tecnica, la validazione è mia. I dati del tenant pilota si inseriscono con me, non si inventano.

PASSI
1. Orientamento: stato reale delle epiche, inventario di ciò che già esiste (J.1–J.4, error reporter, script di backup, flussi E2E).
2. Piano per la prima epica non completata, nell'ordine TS-4.1 → TS-4.2 → TS-4.3 → TS-4.4 (TS-4.4 richiede 4.1, 4.2, 4.3 e TS-2.3), e attesa della conferma.
3. Checkpoint obbligatori: Dockerfile e modifiche a next.config.mjs; attivazione dei workflow di CD; migrazione products.image_url → file_id e script dei file; introduzione della CSP; ogni azione su staging o produzione; finding della security review.
4. Chiusura di ogni epica con verifiche, criteri, DoD e proposta di aggiornamento della roadmap; poi stop.

VERIFICHE FINALI (in sequenza, riportando l'esito)
- docker build -t tavo:local . e avvio locale del container con GET /api/health → 200
- pnpm build
- pnpm test:e2e contro la build di produzione (configurazione introdotta in TS-4.4)   → almeno 5 flussi verdi
- pnpm test:integration <test cross-tenant sui file>   → immagine del tenant A con sessione del tenant B = 403
- git grep -n "public/uploads" -- src   → nessuna riga, salvo lo script di migrazione una tantum
- git grep -n "errors.log" -- src   → nessuna riga
- git grep -niE "nightlife|gestionale serate|locali e discoteche" -- src/app/layout.tsx public/manifest.webmanifest   → nessuna riga
- test: upload oltre storage.max_mb → 409 LIMIT_REACHED
- con me: tag club-vX.Y.Z → deploy con migrazioni applicate e /api/health 200; restore PITR su istanza nuova cronometrato; errore forzato in staging visibile in Sentry con tenantId e requestId
- report in docs/security/ senza finding high o critical aperti; LCP e CLS misurati e registrati
- pnpm typecheck
- pnpm lint
- pnpm test:integration

DOCUMENTI DA AGGIORNARE
- Roadmap: riga TS-4, checkbox dei criteri, D-08 con link all'ADR, milestone M1 nel §6.3 se cambia, note del §7.1 per F8 e F9.
- docs/ops/cutover-pg.md (tempi reali di PITR e cutover), docs/ops/runbook-serata.md, docs/security/, docs/PWA_PERFORMANCE_BUDGET.md, docs/db-backup.md, README.md (deploy e ambienti).
- .env.example con i nuovi nomi di variabile come segnaposto; CLAUDE.md con StoragePort, logger e health check, G-18 e G-24 indicati come vincolanti.

CRITERI DI CHIUSURA FASE
- Criteri di accettazione di TS-4.1, TS-4.2, TS-4.3 e TS-4.4 spuntati con evidenza.
- Tag club-v2.0.0 creato (da me) e Tavo x Club in produzione su cloud UE per il pilota.
- M1: prima serata reale del 27/02/2027 chiusa senza incidenti Sev1, confermata da me dopo l'evento; riga TS-4 a Completata 100%; revisione di §6, §8 e §10 e versione della roadmap incrementata.

Inizia dall'orientamento.
```

### TS-5 — Pilota in esercizio: ricavi, RLS, permessi, worker

```text
KICKOFF FASE TS-5 — Pilota in esercizio: ricavi, RLS, permessi, worker

MODALITÀ DI LAVORO
Leggi per intero la roadmap (docs/TAVO_SYSTEM_ROADMAP.md), CLAUDE.md e docs/adr/; non leggere .env. Resta in plan mode e non modificare file finché non approvo il piano. Un branch per epica, step piccoli con verifiche mirate e commit conventional in italiano "tipo(ambito): descrizione (TS-n.m)". Fermati ai checkpoint (migrazioni, auth e permessi, cancellazioni, cambi visibili, nuove dipendenze, divergenze dalla roadmap, test che non passano dopo tre tentativi) e a fine epica per la revisione umana. Mai test disattivati o indeboliti, mai segreti, niente push, merge, tag, deploy o azioni su produzione senza conferma. Il Club è in produzione: ogni rilascio avviene in orario diurno feriale.

CONTESTO
Il pilota usa il Club in produzione (TS-4). Non esiste RLS; i controlli di accesso sono sparsi in 8 costanti di src/lib/session.ts, 52 array di ruoli letterali, copie di WRITE_ROLES in 25 route e 8 pagine e una policy separata in src/lib/cambusa/permissions.ts, mentre le route event-orders send, cancel e mark-done non controllano il ruolo. Le membership non hanno un vincolo univoco (tenant_id, user_id). src/lib/mailer.ts ripete createTransport in 10 funzioni con HTML inline e l'invio SMTP avviene dentro la request; notifications non ha tenant_id; il no-show si calcola al caricamento della pagina; la manutenzione dipende da script manuali; ci sono 22 scritture di audit sparse in 12 file. Il billing è solo testo marketing con prezzi "TBD" e l'affiliazione richiede un'approvazione manuale.

OBIETTIVO
Trasformare il pilota in un cliente pagante e attivare 2-3 club, costruendo il Core che l'uso reale richiede: RLS prima del secondo tenant, permessi granulari, worker con outbox, audit unico e billing.

PREREQUISITI E GATE
- TS-4 completata con il pilota in produzione.
- Decisioni D-09 (destino del ruolo admin e ruoli di modulo) e D-10 (tecnologia della coda) entro il 22/02/2027; D-11 (App Mobile Staff e bridge periferiche) entro il 09/04/2027, formalizzata negli ADR di TS-5.5. Se servono e sono aperte, fermati e chiedimele.
- Ordine interno obbligatorio: TS-5.2 (RLS) prima dell'attivazione del secondo tenant prevista in TS-5.1.
- Gate a fine fase: LOI con il design partner Restaurant entro il 09/04/2027 (azione mia).

EPICHE E TASK INCLUSI
- TS-5.1 Loop pilota e crescita Club: 1 triage settimanale con backlog dei residui non bloccanti di F1, F5 e F6, report PDF del magazzino a fine serata (src/lib/reports/pdf-builder.ts, src/services/warehouse-reports.service.ts), parser OCR per i fornitori più frequenti; 2 onboarding self-service J.8: il percorso di src/app/app/affiliazione/page.tsx crea un tenant trial con piano e modulo club; 3 metriche di adozione per feature aggregate per tenant e senza dati personali.
- TS-5.2 RLS prima del secondo tenant: 1 ruolo applicativo non owner e senza BYPASSRLS, policy tenant_id = current_setting('app.tenant_id') su tutte le tabelle con tenant_id; 2 SET LOCAL app.tenant_id e app.user_id dentro runInTransaction, ruolo di servizio con policy dedicate per platform admin, worker, directory pubblica /discoteche e area personale su user_id; 3 handle del database per richiesta: withTenantRoute apre la transazione con SET LOCAL e la espone ai repository via AsyncLocalStorage, transazioni brevi per ogni lettura negli stream SSE, divieto (lint o git grep in CI) del client globale nelle route e nei service tenant; 4 attivazione graduale: modalità permissiva in staging con log delle violazioni, poi FORCE ROW LEVEL SECURITY in produzione.
- TS-5.3 Registro permessi e ruoli core: 1 src/modules/core/permissions/ con chiavi modulo.risorsa.azione e mappa ruolo → permessi, parte client-safe in un file senza server-only; 2 withTenantRoute({ permission }) al posto di array letterali, WRITE_ROLES, FINANCE_READ_ROLES e costanti di session.ts, policy cambusa assorbita e controllo aggiunto su send, cancel e mark-done; 3 ruoli core owner, manager, accountant, cashier, staff e ruoli di modulo club.pr, club.bar, club.waiter, club.security e club.host, migrazione dei ruoli e indice univoco parziale sulle membership; 4 matrice dei permessi visibile nella pagina Team.
- TS-5.4 Worker, notifiche, audit: 1 worker pg-boss (stessa immagine Docker, comando diverso) con consegna di notification_outbox, no-show schedulato, prune delle chiavi di idempotenza, verifica dei backup, retention di ai_requests; 2 src/modules/notifications/email/transport.ts e template per modulo, notifications con tenant_id e module, nessun invio SMTP nella request; 3 src/modules/core/audit/audit.ts con audit.record() al posto delle 22 scritture sparse e di recordTenantEvent, errori verso reportError.
- TS-5.5 Billing v1 (F12) e ADR client: 1 codice in src/modules/billing/ con platform.tenant_subscriptions collegata agli entitlement e pagina src/app/prezzi/page.tsx che legge i piani da plans; 2 Stripe Billing con checkout, portale cliente, route src/app/api/webhooks/stripe/route.ts con verifica della firma e idempotenza, dunning past_due → suspended, fattura elettronica SDI tramite provider italiano via webhook; 3 ADR F10 e F11 in docs/adr/.

VINCOLI
- Il 20-30% della capacità è riservato al supporto del pilota: gli incidenti di produzione hanno la precedenza e gli slittamenti si annotano nella tabella di avanzamento. Le stime del §5 sono effort netto: nel piano usa la durata con riserva proiettata nel §4.6 della roadmap.
- RLS: SET LOCAL solo dentro runInTransaction; ruolo applicativo non owner e senza BYPASSRLS; test RLS solo su Postgres reale, non su PGlite. FORCE ROW LEVEL SECURITY in produzione e attivazione del secondo tenant solo dopo mia conferma.
- Migrazione dei ruoli visibile agli utenti: snapshot della matrice ruolo × route prima e dopo, elenco delle differenze nella PR, admin → manager validato col pilota prima del rilascio; la comunicazione agli utenti la faccio io.
- Il registro permessi vive nel codice: niente tabelle roles o role_permissions (arrivano solo in TS-10.3).
- I job del worker sono idempotenti e non girano per tenant sospesi o con modulo inattivo.
- Stripe solo in modalità test in sviluppo e staging; chiavi e segreto del webhook arrivano da variabili d'ambiente impostate da me; nessun dato di carta gestito direttamente (solo Checkout e Portale ospitati); attivazione della modalità live e scelta del provider SDI sono mie.
- L'onboarding self-service si attiva in produzione solo dopo la chiusura di TS-5.2.
- Gli ADR F10 e F11 si basano sull'uso reale del pilota: chiedimi le osservazioni invece di inventarle.

PASSI
1. Orientamento: inventario di array di ruoli, copie di WRITE_ROLES, scritture di audit, funzioni del mailer e stato dei ruoli del database; stato reale delle epiche.
2. Piano per la prima epica non completata, nell'ordine TS-5.2 → TS-5.3 → TS-5.4 → TS-5.5, con TS-5.1 continuativa (self-service solo dopo TS-5.2), e attesa della conferma.
3. Checkpoint obbligatori: ruoli e policy del database; SET LOCAL in runInTransaction; FORCE RLS; migrazione dei ruoli e snapshot dei permessi; introduzione di pg-boss; ogni gruppo di sostituzioni dell'audit; webhook Stripe; attivazione del dunning verso suspended.
4. Chiusura di ogni epica con verifiche, criteri, DoD e proposta di aggiornamento della roadmap; poi stop.

VERIFICHE FINALI (in sequenza, riportando l'esito)
- pnpm test:integration src/test/integration/rls.integration.test.ts su Postgres reale   → senza SET LOCAL 0 righe; con app.tenant_id = B le righe di A non sono visibili
- pnpm test:integration src/test/integration/tenant-route-matrix.integration.test.ts con FORCE ROW LEVEL SECURITY attivo
- pnpm test:integration (suite completa) su Postgres reale con FORCE ROW LEVEL SECURITY attivo e ruolo applicativo non owner   → verde, nessuna lettura fuori dall'handle per richiesta
- pnpm test:integration src/test/unit/permission-matrix.snapshot.test.ts
- git grep -n "WRITE_ROLES" -- src/app   → nessuna riga
- git grep -nE "\[\s*['\"](owner|admin|manager|staff|cassa|cambusa|pr)['\"]\s*," -- src/app   → nessun array di ruoli letterale
- git grep -n "insert(auditLog)" -- src ":!src/modules/core/audit"   → nessuna riga
- git grep -n "INSERT INTO audit_log" -- src   → nessuna riga
- test con SMTP irraggiungibile: POST degli inviti risponde senza attendere, l'email resta in retry e parte al ripristino
- test del webhook Stripe: firma non valida → 400; evento duplicato idempotente; invoice.payment_failed → tenant past_due
- pnpm typecheck
- pnpm lint
- pnpm test:integration
- pnpm build
- pnpm test:e2e

DOCUMENTI DA AGGIORNARE
- Roadmap: riga TS-5 con note sulla quota di supporto, checkbox dei criteri, D-09, D-10 e D-11 con link agli ADR, note del §7.1 (report magazzino, G.3, J.8, F10, F11, F12, matrice permessi), milestone M2 e gate LOI Restaurant nel §6.3.
- ADR per D-09 e D-10; ADR F10 e F11 in docs/adr/.
- .env.example con le variabili Stripe e del worker come segnaposto.
- CLAUDE.md: registro permessi, audit.record(), outbox e coda, regola RLS sulle nuove tabelle (P-06); G-16, G-17, G-19 e G-22 indicati come vincolanti.

CRITERI DI CHIUSURA FASE
- Criteri di accettazione di TS-5.1, TS-5.2, TS-5.3, TS-5.4 e TS-5.5 spuntati con evidenza.
- M2 entro il 09/04/2027: pilota con abbonamento attivo e prima fattura, almeno 2 club attivi in produzione (almeno 1 via self-service dopo TS-5.2), RLS forzata. Il terzo club è il gate di misura per TS-6: registra lo stato raggiunto.
- Tag club-v2.1.0 creato (da me); stato della LOI Restaurant e del gate "3 club attivi" registrati come gate di TS-6; riga TS-5 a Completata 100%; revisione di §6, §8 e §10 e versione della roadmap incrementata.

Inizia dall'orientamento.
```

### TS-6 — Fondamenta multi-verticale

```text
KICKOFF FASE TS-6 — Fondamenta multi-verticale

MODALITÀ DI LAVORO
Leggi per intero la roadmap (docs/TAVO_SYSTEM_ROADMAP.md), in particolare l'Appendice B, poi CLAUDE.md e docs/adr/; non leggere .env. Resta in plan mode e non modificare file finché non approvo il piano. Un branch per epica e, in TS-6.2, una PR per sotto-modulo spostato; step piccoli con verifiche mirate e commit conventional in italiano "tipo(ambito): descrizione (TS-n.m)". Fermati ai checkpoint (migrazioni, auth e permessi, cancellazioni, cambi visibili, nuove dipendenze, divergenze dalla roadmap, test che non passano dopo tre tentativi) e a fine epica per la revisione umana. Mai test disattivati o indeboliti, mai segreti, niente push, merge, tag o deploy senza conferma.

CONTESTO
TS-5 è chiusa: RLS forzata, registro permessi, worker con outbox, audit unico, billing e almeno 2 club in produzione (3, oppure una deroga registrata, per avviare questa fase). Il routing è ancora /app/club/[clubSlug] e /api/club/[clubSlug] (alla baseline 1352 occorrenze di clubSlug in 189 file di src, 289 stringhe /api/club/ e 96 stringhe /app/club/, di cui 20 in attributi href; conteggi da rifare con MSYS_NO_PATHCONV=1), con 6 route che ricevono tenantId in query o body. Il Core contiene vocabolario club (ruoli in src/lib/session.ts, tipi di notifica, provisioning in src/services/requests.service.ts, listClubs in src/repos/tenants.repo.ts, ordinamento club-first in auth.service.ts, validRoles in invites.service.ts) e il codice è organizzato per tipo tecnico. Gli ospiti sono testo libero in 4 tabelle, l'opt-in marketing non è revocabile, ci sono circa 43 hard delete, la navigazione ClubNav.tsx è statica, 15 conferme usano window.confirm, home, prezzi, servizi e AuthBrandPanel.tsx parlano ancora di nightlife e discoteca, rate limit e bus SSE sono in memoria.

OBIETTIVO
Trasformare il Club in un modulo montato su un Core indipendente dal verticale: routing per tenant, shell guidata dai manifest dei moduli, codice in src/modules, CRM con consensi, soft delete e produzione pronta per più istanze.

PREREQUISITI E GATE
- TS-5.3 completata (i permessi alimentano manifest e layout); D-03 chiusa.
- Gate commerciale: LOI del design partner Restaurant firmata (09/04/2027). Se non è firmata non iniziare: fermati, dimmelo e proponi l'annotazione del gate nella tabella di avanzamento con TS-5.1 prolungata.
- Gate di misura: almeno 3 club attivi in produzione. Se sono meno, non iniziare senza una deroga motivata che decido io e che va registrata nella tabella di avanzamento (R-08).
- Decisione D-12 (modello ordini per Restaurant) entro il 28/05/2027, formalizzata nell'ADR di TS-6.4.

EPICHE E TASK INCLUSI
- TS-6.1 Routing per tenant: 1 src/app/app/t/[tenantSlug]/layout.tsx con le pagine core team, sedi, audit, dispositivi, impostazioni, moduli, billing e il Club sotto src/app/app/t/[tenantSlug]/club/* con requireModule('club'); 2 API sotto /api/t/[tenantSlug]/{core,club}/*, rewrite (non redirect) da /api/club/:slug/* con header Deprecation e log d'uso per 6 mesi, redirect 308 da /app/club/:slug/* con mappa per segmento, alias per le 6 route con tenantId; 3 codemod clubSlug → tenantSlug in una PR dedicata e path forniti dai manifest in src/lib/space-switch.ts, src/app/app/AppSpaceSwitcher.tsx e nella landing dei device PIN.
- TS-6.2 Core de-clubbato e spostamento in src/modules: 1 registry del Core per ruoli e tipi di notifica club e hook onTenantProvisioned, rimozione dei riferimenti club da tenants.repo, auth.service e invites.service; 2 scripts/codemods/move-module.ts, una PR per sotto-modulo verso src/modules/core, src/modules/notifications e src/modules/club secondo l'Appendice B, vi.mock aggiornati, nessuno shim di re-export; 3 catalogo, menu, magazzino, tavoli e piantina fermi, con regola di lint che vieta loro di importare eventi, live e prenotazioni; 4 regola core → club in error e scripts/check-import-graph.ts in CI.
- TS-6.3 CRM base, consensi, soft delete: 1 core.customers e core.customer_consents, customer_id nullable su club.table_reservations e club.pr_list_entries con deduplica per telefono ed email; 2 opt-in marketing revocabile, export e cancellazione GDPR per cliente e per account utente, retention policy dei dati personali applicata da un job del worker (I.8), G.8 storico ingressi costruito su customers; 3 soft delete con filtro centralizzato nei repository e indici univoci parziali, al posto dei circa 43 hard delete sulle entità di business.
- TS-6.4 Shell, posizionamento, scope Restaurant: 1 src/modules/club/nav-manifest.ts e src/modules/core/shell/TenantNav.tsx risolti lato server, FeatureGate, error/loading/not-found per area (oggi esiste solo src/app/app/club/[clubSlug]/loading.tsx), primitivi Button, ConfirmDialog (al posto delle 15 chiamate window.confirm), PageHeader, EmptyState in src/ui; 2 posizionamento hospitality (home, prezzi, servizi, AuthBrandPanel.tsx, termini), /discoteche resta directory del Club, dizionario del vocabolario per modulo; 3 docs/verticals/restaurant/MVP.md firmato col design partner e ADR su moduli condivisi e modello ordini.
- TS-6.5 Multi-istanza: 1 RateLimiterPort e PubSubPort con driver memory e Redis gestito applicati a src/lib/rate-limit.ts e src/lib/serata-sync-bus.ts, canali tenant:module:resource, ricontrollo periodico dell'autenticazione sugli stream SSE lunghi; 2 due istanze dietro load balancer in staging con lo stesso Redis.

VINCOLI
- Compatibilità completa: nessuna feature rimossa; bookmark, PWA installate, landing dei device PIN e SSE sul vecchio path continuano a funzionare. API con rewrite (POST e SSE devono restare validi), UI con 308.
- Ordine: TS-6.1 prima di TS-6.2, perché i file si spostano dopo il codemod clubSlug → tenantSlug.
- I codemod sono script ripetibili committati nel repository. Prima di ogni PR di spostamento chiedimi se ci sono hotfix di produzione aperti, per concordare un freeze breve sui file coinvolti. Nessuno shim di re-export: un vi.mock sullo shim non intercetta il modulo reale.
- Catalogo, magazzino e venue non si spostano ora: vanno direttamente in src/modules/shared in TS-7.1.
- Soft delete: active, archived_at e revoked_at restano; checklist delle tabelle con unique per tenant e test "nome riutilizzabile" per ciascuna.
- CRM: invio condizionato ai consensi tramite outbox; export e cancellazione GDPR solo sui clienti del tenant; matrice cross-tenant su customers; i testi privacy li valido io.
- Vocabolario tramite dizionario per modulo, mai sostituzioni globali di stringhe; interfaccia solo in italiano.
- Redis gestito in produzione lo configuro io; nei test solo driver memory, nessuna dipendenza da Redis.
- Il contenuto di MVP.md viene dal design partner: tu prepari struttura e proposte tecniche, contenuti e firma li porto io. La comunicazione ai club sul cambio di URL è mia.

PASSI
1. Orientamento: conteggi aggiornati di clubSlug, /app/club/ e /api/club/; inventario degli hard delete, del vocabolario club nel Core e dei punti con prefissi di path scritti nel codice.
2. Piano per la prima epica non completata, nell'ordine TS-6.1 → TS-6.2 → TS-6.3 → TS-6.4 → TS-6.5 (TS-6.3 può procedere in parallelo se non tocca gli stessi file), e attesa della conferma.
3. Checkpoint obbligatori: rewrite e redirect in next.config.mjs; PR del codemod clubSlug; ogni PR di spostamento; migrazione di customers e deduplica; soft delete di ciascuna tabella; sostituzione di ClubNav con il manifest; driver Redis; test multi-istanza in staging.
4. Chiusura di ogni epica con verifiche, criteri, DoD e proposta di aggiornamento della roadmap; poi stop.

VERIFICHE FINALI (in sequenza, riportando l'esito)
- pnpm test:e2e e2e/legacy-urls.spec.ts   → bookmark /app/club/x/serate con 308; POST sul vecchio /api/club/x/event-orders funzionante; SSE sul vecchio path connesso
- MSYS_NO_PATHCONV=1 git grep -n "/app/club/" -- src   → nessuna riga (i redirect vivono in next.config.mjs)
- pnpm exec tsx scripts/check-import-graph.ts   → grafo core → club vuoto
- git grep -nE "cambusa|serata|public_club_profiles" -- src/modules/core   → nessuna riga
- test: con consenso revocato nessuna notifica marketing; matrice cross-tenant su customers verde
- test: evento cancellato con deleted_at valorizzato, assente dalle GET, nome riutilizzabile
- pnpm test:integration src/test/component/<test di navigazione>   → club.pr non vede Analytics né Magazzino; tenant senza club.floorplan vede il FeatureGate
- git grep -niE "nightlife|della tua discoteca|gestionale serate|locali e discoteche" -- src/app/page.tsx src/app/prezzi/page.tsx src/app/servizi/page.tsx "src/app/(auth)/components/AuthBrandPanel.tsx"   → nessuna riga (la directory /discoteche è esclusa)
- staging, con me: mutazione sull'istanza A ricevuta entro 2 s dal client SSE sull'istanza B; rate limit del login condiviso
- pnpm typecheck, pnpm lint, pnpm test:integration, pnpm build e pnpm test:e2e verdi a ogni PR di spostamento

DOCUMENTI DA AGGIORNARE
- Roadmap: riga TS-6, checkbox dei criteri, D-12 con link all'ADR, note dell'Appendice B per i file spostati, §7.1 per G.8.
- docs/verticals/restaurant/MVP.md, ADR su moduli condivisi e modello ordini, docs/realtime-sse.md aggiornato a Redis pub/sub, testi privacy per i consensi CRM.
- CLAUDE.md: routing /app/t/[tenantSlug] e /api/t/[tenantSlug], struttura src/modules, soft delete (P-02), manifest di navigazione, dizionario del vocabolario; G-11 e P-13 indicati come pienamente vincolanti.

CRITERI DI CHIUSURA FASE
- Criteri di accettazione di TS-6.1, TS-6.2, TS-6.3, TS-6.4 e TS-6.5 spuntati con evidenza; MVP.md e ADR approvati.
- Nuovi URL con compatibilità completa, Club multi-istanza in staging e pronto per la produzione.
- Tag club-v2.2.0 creato (da me); riga TS-6 a Completata 100%; revisione di §6, §8 e §10 e versione della roadmap incrementata.

Inizia dall'orientamento.
```

### TS-7 — Tavo x Restaurant MVP

```text
KICKOFF FASE TS-7 — Tavo x Restaurant MVP

MODALITÀ DI LAVORO
Leggi per intero la roadmap (docs/TAVO_SYSTEM_ROADMAP.md), CLAUDE.md, docs/adr/ e docs/verticals/restaurant/MVP.md; non leggere .env. Resta in plan mode e non modificare file finché non approvo il piano. Un branch per epica e, in TS-7.1, una PR per modulo condiviso estratto; step piccoli con verifiche mirate e commit conventional in italiano "tipo(ambito): descrizione (TS-n.m)". Fermati ai checkpoint (migrazioni, auth e permessi, cancellazioni, cambi visibili, nuove dipendenze, divergenze dalla roadmap o dall'MVP, test che non passano dopo tre tentativi) e a fine epica per la revisione umana. Mai test disattivati o indeboliti, mai segreti, niente push, merge, tag o deploy senza conferma.

CONTESTO
TS-6 è chiusa: routing per tenant, Core senza vocabolario club, codice in src/modules, CRM con consensi, soft delete, shell da manifest, Redis multi-istanza e MVP Restaurant firmato. Catalogo, magazzino e venue sono ancora nelle posizioni originali, protetti da una regola di lint; stock_movements.source_type contiene il valore club event_order; venue_tables ha campi solo club (table_kind = live_event, created_for_event_id); i cover per-pax del Club sono JSON dentro table_reservations; l'AI Gateway ha solo l'adapter Anthropic.

OBIETTIVO
Portare in servizio un secondo verticale reale costruito sul Core e sui moduli condivisi estratti solo ora, per validare le astrazioni e mettere un ristorante in esercizio.

PREREQUISITI E GATE
- TS-6 completata; docs/verticals/restaurant/MVP.md firmato; design partner disponibile per affiancamento e test.
- D-12 chiusa con ADR (tabelle restaurant separate e moduli condivisi); ADR F10 di TS-5.5 per il bridge delle stampanti.
- D-15 (collocazione di TS-9.5: biglietti e prevendite Club, asporto, fidelity) entro il 28/05/2027: se è aperta segnalamelo, perché influenza il disegno di core.payments in TS-7.4 (deve reggere vendite online a clienti finali).
- Calendario: sviluppo 31/05–30/07/2027, pausa estiva 02/08–20/08, pilota dal 23/08, M3 entro il 03/09/2027.

EPICHE E TASK INCLUSI
- TS-7.1 Estrazione moduli condivisi: 1 src/modules/shared/catalog/ (prodotti, categorie, product_volumes, menu e voci di menu con service e repository) montato sotto club e restaurant; 2 src/modules/shared/inventory/ con warehouse_*, stock_*, stock_loads e il task inventory.ddt_extract, stock_movements.source_type → source_module + source_id con backfill; 3 src/modules/shared/venue/ con location_zones, venue_tables come anagrafica core (campi club in un'estensione club), editor di piantina non live e tipi di oggetto semantici zona, bancone, sala, dancefloor; 4 regola di lint: shared non importa club né restaurant.
- TS-7.2 Sala e prenotazioni: 1 pgSchema('restaurant') con service_shifts e reservations (coperti, stato, customer_id) sul venue condiviso e walk-in; 2 pagina pubblica /r/[slug]/prenota con rate limit e conferma via notification_outbox; 3 pagine /app/t/[tenantSlug]/restaurant/{sala,prenotazioni} con nav-manifest, ruoli restaurant.waiter, restaurant.chef, restaurant.host, API /api/t/[tenantSlug]/restaurant/* con withTenantRoute({ module: 'restaurant' }).
- TS-7.3 Comande, cucina, magazzino food: 1 restaurant.orders e restaurant.order_items (varianti, stato del piatto) separate da club.event_orders; 2 KDS /app/t/[tenantSlug]/restaurant/cucina aggiornato via PubSubPort sul canale tenant:restaurant:kitchen; 3 ricette con scarico del magazzino condiviso alla chiusura della comanda e food cost di base; 4 stampa comande tramite il bridge scelto dall'ADR.
- TS-7.4 Menu, conto, pagamenti core, AI-1: 1 14 allergeni UE e varianti in shared/catalog, inseriti solo a mano; 2 core.payments e core.payment_transactions, conto del tavolo con ricevuta da src/lib/reports/pdf-builder.ts, migrazione dei cover per-pax del Club dal JSON; 3 adapter src/modules/core/ai/providers/openai-compatible.provider.ts, task public menu.translate e copy per gli eventi, tabella core.ai_suggestions con flusso di accettazione e audit ai.suggestion.accepted con ai_request_id.
- TS-7.5 Rilascio pilota Restaurant: 1 modulo restaurant nei plans, onboarding di tenant solo restaurant e misti club+restaurant; 2 E2E del servizio completo su build di produzione, deploy e affiancamento dal 23/08/2027.

VINCOLI
- La suite del Club (integration ed E2E) è gate di ogni PR. Estrazione per modulo, mai in blocco, e solo di ciò che Restaurant usa davvero; il resto resta nel modulo club. Spostamenti con scripts/codemods/move-module.ts, senza shim.
- Ogni route restaurant entra nella matrice di sicurezza; ogni tabella restaurant ha campi standard, tenant_id primo negli indici e policy RLS.
- Allergeni solo manuali: in questa fase l'AI non li propone.
- AI-1 solo tramite gateway: eventuali SDK solo in src/modules/core/ai/providers/**, task con sensibilità public, suggerimenti applicati solo dopo accettazione, test con FakeAiProvider. Nuovo provider = informativa privacy aggiornata (la valido io) e chiavi fornite da me via ambiente.
- Migrazione dei pagamenti: backfill idempotente con verifica; l'incasso a pavimento delle serate già chiuse non deve cambiare; checkpoint prima di eseguirla su staging o produzione. Il conto non si chiude se la somma dei pagamenti non coincide col totale.
- Hardware di cucina e stampanti si provano con il partner prima del go-live (azione mia).
- Asporto, recensioni, fidelity, promozioni e anagrafica fornitori sono fuori perimetro (TS-9.5), come le integrazioni con piattaforme di delivery (TS-9.3): non implementarli.
- Rilasci mai durante gli orari di servizio del ristorante pilota né nel weekend.

PASSI
1. Orientamento: inventario dei candidati condivisi e dei loro import da eventi, live e prenotazioni; campi club su venue_tables; struttura attuale dei pagamenti per-pax.
2. Piano per la prima epica non completata, nell'ordine TS-7.1 → TS-7.2 → TS-7.3 → TS-7.4 → TS-7.5 (la parte AI di TS-7.4 richiede solo TS-7.1 e TS-2.1), e attesa della conferma.
3. Checkpoint obbligatori: ogni PR di estrazione; migrazione dello schema restaurant; backfill di source_module; migrazione dei pagamenti; adapter OpenAI-compatible; realtime del KDS; go-live.
4. Chiusura di ogni epica con verifiche, criteri, DoD e proposta di aggiornamento della roadmap; poi stop.

VERIFICHE FINALI (in sequenza, riportando l'esito)
- pnpm test:integration e pnpm test:e2e: suite del Club invariata e verde a ogni PR
- pnpm test:integration <test del magazzino con source_module = 'restaurant'>
- test: due prenotazioni sullo stesso tavolo e turno → la seconda riceve 409
- pnpm exec tsx scripts/list-tenant-routes.ts e matrice: tenant solo Club → 403 su /api/t/x/restaurant/*
- pnpm test:e2e e2e/restaurant-service.spec.ts   → comanda → KDS → piatto pronto → stato in sala in meno di 3 s
- test sulle fixture: scarico dello stock atteso e food cost corretto
- regressione: incasso a pavimento delle serate chiuse invariato dopo la migrazione dei pagamenti
- test: conto non chiudibile con somma diversa dal totale; traduzione AI non salvata senza approvazione
- git grep -nE "from ['\"]openai['\"]" -- src   → solo in src/modules/core/ai/providers/
- git grep -nE "@/modules/(club|restaurant)" -- src/modules/shared   → nessuna riga
- test: tenant club+restaurant vede entrambi i moduli; tenant solo restaurant → 403 su /api/t/x/club/*
- pnpm typecheck
- pnpm lint
- pnpm build

DOCUMENTI DA AGGIORNARE
- Roadmap: riga TS-7 con note su pausa estiva e pilota, checkbox dei criteri, §7.1 (oggetti semantici F2, scarico real-time E.13, F5, pagamenti F12), note delle Appendici A e B, milestone M3.
- docs/verticals/restaurant/ (MVP aggiornato con eventuali varianti concordate, runbook del servizio), informativa privacy per il nuovo provider AI, .env.example con segnaposto.
- CLAUDE.md: regola dei moduli condivisi, core.payments, core.ai_suggestions e flusso di accettazione.

CRITERI DI CHIUSURA FASE
- Criteri di accettazione di TS-7.1, TS-7.2, TS-7.3, TS-7.4 e TS-7.5 spuntati con evidenza.
- Tag club-v2.3.0 e restaurant-v0.9.0 creati (da me).
- M3: primo servizio reale del pilota Restaurant entro il 03/09/2027 senza incidenti Sev1, confermato da me; riga TS-7 a Completata 100%; revisione di §6, §8 e §10 e versione della roadmap incrementata.

Inizia dall'orientamento.
```

### TS-8 — Tavo x Hotel MVP (resort-first)

```text
KICKOFF FASE TS-8 — Tavo x Hotel MVP (resort-first)

MODALITÀ DI LAVORO
Leggi per intero la roadmap (docs/TAVO_SYSTEM_ROADMAP.md), CLAUDE.md, docs/adr/ e i documenti in docs/verticals/ (hotel, se già presenti); non leggere .env. Resta in plan mode e non modificare file finché non approvo il piano. Un branch per epica, step piccoli con verifiche mirate e commit conventional in italiano "tipo(ambito): descrizione (TS-n.m)". Fermati ai checkpoint (migrazioni, auth e permessi, dati personali degli ospiti, cancellazioni, cambi visibili, nuove dipendenze, divergenze dalla roadmap, test che non passano dopo tre tentativi) e a fine epica per la revisione umana. Mai test disattivati o indeboliti, mai segreti, niente push, merge, tag o deploy senza conferma.

CONTESTO
TS-7 è chiusa: moduli condivisi catalog, inventory e venue, Restaurant in servizio, ledger core.payments, core.ai_suggestions e adapter OpenAI-compatible. Il terzo verticale tratta dati personali degli ospiti, compresi i documenti d'identità, e deve validare un tenant multi-modulo (resort con Hotel, Restaurant e Club). Oggi l'analytics è calcolata interamente su tabelle club (src/services/event-analytics.service.ts), le viste salvate filtrano per serata_id, non esistono webhook in ingresso né API key per tenant e le integrazioni sono cablate nei service.

OBIETTIVO
Costruire il verticale Hotel su Core, CRM, pagamenti e moduli condivisi, con booking senza overbooking, housekeeping, servizi agli ospiti, report e obblighi essenziali, e mettere in esercizio un resort con tre moduli attivi.

PREREQUISITI E GATE
- TS-7 stabile in esercizio.
- Gate: design partner resort individuato entro il 06/08/2027 (D-13, raccomandazione resort multi-modulo) e DPIA sui documenti degli ospiti completata prima di trattarli. Entrambe sono azioni mie, con consulenti: se mancano, fermati.
- Consulente per gli obblighi normativi italiani coinvolto da inizio fase; provider del channel manager scelto con il partner (azione mia).
- Segnalami la scadenza di D-14 (hosting dell'AI locale) al 26/11/2027.

EPICHE E TASK INCLUSI
- TS-8.1 Camere, tariffe, booking: 1 pgSchema('hotel') con room_types, rooms, rates e bookings, vincolo EXCLUDE USING gist su daterange contro le sovrapposizioni, ospiti come record di core.customers; 2 check-in e check-out con stato della camera, documenti degli ospiti come file privati in core.files con retention definita; 3 pagine /app/t/[tenantSlug]/hotel/{camere,planning,booking,arrivi} e ruoli hotel.receptionist e hotel.housekeeper.
- TS-8.2 Housekeeping e servizi ospiti: 1 hotel.housekeeping_tasks e attività di manutenzione con interfaccia PWA mobile-first per il personale; 2 room service sul modello ordini di Restaurant, minibar su shared/inventory, folio dell'ospite su core.payments, richieste e servizi degli ospiti nella tabella hotel.guest_requests con notifiche al personale via outbox.
- TS-8.3 Report e obblighi: 1 src/modules/analytics con registro dei report e filtri per periodo e sede, ricavato da src/services/analytics-saved-views.service.ts con filtri generici al posto di serata_id, report di occupazione, ADR e RevPAR; 2 MVP di Alloggiati Web e imposta di soggiorno validato col consulente; 3 OCR dei documenti d'identità definito come task restricted, solo provider locale e disattivato fino a TS-9.4 (fail-closed).
- TS-8.4 Integrazioni in ingresso e channel manager: 1 src/modules/integrations con webhook in ingresso verificati con firma HMAC e API key per tenant (hash, scope, rate limit nel gateway); 2 adapter per il channel manager scelto, con sincronizzazione idempotente di disponibilità e booking.
- TS-8.5 Pilota resort: 1 onboarding del tenant multi-modulo (Hotel, Restaurant, Club), runbook operativo dedicato e affiancamento nei primi giorni.

VINCOLI
- Le suite di Club e Restaurant sono gate di ogni PR; il Club si rilascia in modo indipendente e non riceve nuove feature non richieste da clienti paganti.
- Estensione btree_gist tramite migrazione; il test di overbooking gira su Postgres reale, non su PGlite.
- Documenti d'identità: nessun trattamento prima della DPIA; file privati con URL firmati di breve durata e retention; mai nei log; nessuna AI sui documenti in questa fase (task restricted disattivato, fail-closed).
- Obblighi normativi: non inventare formati, aliquote o esenzioni. Codifica solo ciò che il consulente ha validato, in forma parametrica per comune, ed elenca esplicitamente le assunzioni.
- API key salvate solo come hash e mostrate una sola volta; confronto delle firme HMAC a tempo costante; webhook in ingresso idempotenti e con rate limit.
- Channel manager: solo sandbox; le credenziali di produzione le imposto io; adapter dietro un'interfaccia, un solo provider.
- La generalizzazione dell'analytics non deve cambiare i risultati dell'analytics del Club: test di regressione.
- Housekeeping come interfaccia PWA mobile-first, non come app nativa (TS-9.2).

PASSI
1. Orientamento: stato reale delle epiche, riuso possibile di customers, files, payments, inventory e del modello ordini di Restaurant.
2. Piano per la prima epica non completata, nell'ordine TS-8.1 → TS-8.2 → TS-8.3 → TS-8.4 → TS-8.5 (TS-8.4 può partire in parallelo dopo TS-8.1), e attesa della conferma.
3. Checkpoint obbligatori: schema hotel e btree_gist; archiviazione dei documenti degli ospiti; riuso del modello ordini per il room service; estrazione del modulo analytics; policy del task restricted; API key e webhook; test sul sandbox del channel manager; onboarding del resort.
4. Chiusura di ogni epica con verifiche, criteri, DoD e proposta di aggiornamento della roadmap; poi stop.

VERIFICHE FINALI (in sequenza, riportando l'esito)
- pnpm test:integration src/test/integration/overbooking.integration.test.ts su Postgres reale   → due booking concorrenti sulla stessa camera: uno riesce, l'altro riceve conflitto
- pnpm exec tsx scripts/list-tenant-routes.ts e matrice tenant-modulo con le route hotel incluse
- pnpm test:e2e <spec hotel>   → check-out → task di pulizia → camera di nuovo disponibile
- test: consumo del minibar che scala lo stock e compare nel folio
- test sulle fixture: ADR e RevPAR corretti; regressione dell'analytics Club invariata
- policy test: un task restricted non raggiunge mai un provider esterno, nemmeno quello fake
- test: firma errata → 401; booking esterno ricevuto due volte gestito in modo idempotente
- con me: sincronizzazione verificata sul sandbox del provider
- pnpm typecheck
- pnpm lint
- pnpm test:integration
- pnpm build
- pnpm test:e2e

DOCUMENTI DA AGGIORNARE
- Roadmap: riga TS-8, checkbox dei criteri, D-13 con link all'ADR, nota su D-14, Appendice A.2 per le tabelle nuove, rischio R-09 nel §10 se emergono novità, milestone M4.
- docs/verticals/hotel/ (MVP, riferimento alla DPIA, runbook del resort), testi privacy per gli ospiti validati da me.
- CLAUDE.md: modulo integrations, regole su API key e webhook, fail-closed dei task restricted.

CRITERI DI CHIUSURA FASE
- Criteri di accettazione di TS-8.1, TS-8.2, TS-8.3, TS-8.4 e TS-8.5 spuntati con evidenza.
- Tag hotel-v0.9.0 e club-v2.4.0 creati (da me), quest'ultimo perché TS-8.3 generalizza l'analytics usata dal Club; suite Club e Restaurant verdi.
- M4: resort attivo con 3 moduli entro il 17/12/2027, confermato da me; riga TS-8 a Completata 100%; revisione di §6, §8 e §10 e versione della roadmap incrementata.

Inizia dall'orientamento.
```

### TS-9 — Client nativi, integrazioni estese, AI locale

```text
KICKOFF FASE TS-9 — Client nativi, integrazioni estese, AI locale

MODALITÀ DI LAVORO
Leggi per intero la roadmap (docs/TAVO_SYSTEM_ROADMAP.md), CLAUDE.md e docs/adr/ (in particolare gli ADR F10 e F11); non leggere .env. Resta in plan mode e non modificare file finché non approvo il piano. Un branch per epica, step piccoli con verifiche mirate e commit conventional in italiano "tipo(ambito): descrizione (TS-n.m)". Fermati ai checkpoint (migrazioni, auth e sessioni, cancellazioni, cambi visibili, nuove dipendenze, divergenze dalla roadmap, test che non passano dopo tre tentativi) e a fine epica per la revisione umana. Mai test disattivati o indeboliti, mai segreti, niente push, merge, tag, deploy o pubblicazioni sugli store senza conferma.

CONTESTO
Il web usa circa 215 fetch scritte a mano in 74 file client (conteggio alla baseline) e l'app mobile ridefinisce l'envelope in apps/mobile/src/api/types.ts. L'autenticazione accetta solo il cookie (src/lib/auth.ts). apps/mobile è un'app Expo SDK 52 di 621 righe con login disabilitato, esclusa da tsconfig.json e da eslint.config.mjs; nel workspace convivono React 18 (mobile) e React 19 (web) e pnpm-workspace.yaml include solo apps/*. DATABASE_URL è risolto con process.cwd(). Le pagine marketing sono duplicate rispetto al repository separato TavoSitoVetrina. Mancano webhook in uscita, POS, delivery, SMS e WhatsApp, AI locale, RAG, previsioni e report incassi su AI locale; i task restricted di TS-8.3 sono definiti ma disattivati. Mancano anche biglietti e prevendite Club, commissioni PR, asporto, fidelity, promozioni, recensioni e anagrafica fornitori (TS-9.5).

OBIETTIVO
Completare i client target (App Mobile Staff, web-public, Desktop solo se serve, App Clienti), le integrazioni F12, l'AI locale con RAG e, se D-15 la colloca in questa fase, la crescita dei verticali di TS-9.5, restando nella Fase 1 dello schema. Il perimetro è ampio e si ripianifica ogni trimestre.

PREREQUISITI E GATE
- TS-5 completata per TS-9.1 e TS-9.2 (anticipabili dal 12/04/2027 con un secondo sviluppatore, D-04); TS-8 completata per TS-9.4.
- ADR F10 e F11 di TS-5.5 presenti; D-14 (hosting dell'AI locale) chiusa; per TS-9.5, D-15 chiusa e TS-7.4 (core.payments) e TS-6.3 (consensi) completate. Se mancano, fermati.
- Azioni mie: noleggio GPU e VPN, account Expo/EAS e developer account degli store, provider SMS e WhatsApp, accordi con partner POS e delivery, provider di pagamento per i clienti finali (D-15), accesso al repository TavoSitoVetrina.
- Pausa 20/12–31/12/2027.

EPICHE E TASK INCLUSI
- TS-9.1 Monorepo e auth nativa: 1 packages/shared-types, packages/validation e packages/api-client (envelope, codici stale e no_op, idempotenza), apps/web-admin e apps/web-public (che assorbe TavoSitoVetrina e le pagine /, /prezzi, /servizi), Turborepo, pnpm-workspace.yaml esteso a packages/*, transpilePackages e outputFileTracingRoot (già presente in next.config.mjs) spostato sulla root del monorepo, DATABASE_URL assoluto, pacchetti condivisi senza React; 2 access JWT di breve durata e platform.sessions con refresh token e revoca immediata anche per gli operatori PIN, bearer con CORS esplicito solo per i client nativi, magic link e passkeys opzionali.
- TS-9.2 App Mobile Staff (F11): 1 app Expo aggiornata con login su expo-secure-store, navigazione per ruolo e modulo, check-in QR, ordini per bar e cucina, housekeeping, push via outbox, realtime con polyfill SSE o polling; 2 build EAS interna e beta con i piloti club, restaurant e resort, apps/mobile incluso in lint e typecheck.
- TS-9.3 Desktop, App Clienti, integrazioni in uscita (F10/F12): 1 apps/desktop con Electron o Tauri attorno al kiosk /dispositivo solo se l'ADR F10 lo richiede, con auto-update e firma; 2 webhook in uscita per tenant con registro delle consegne, firma HMAC e retry sulla coda, integrazioni POS e delivery, SMS e WhatsApp vincolati a core.customer_consents; 3 App Clienti web-first sul CRM (prenotazioni, liste, storico) che sostituisce progressivamente src/app/app/personal.
- TS-9.4 AI locale e RAG: 1 GPU UE con vLLM dietro VPN esposta come API OpenAI-compatibile e registrata come provider local (LOCAL_LLM_BASE_URL), src/modules/core/ai/redaction.ts completo, routing per sensibilità completo; 2 pgvector nello stesso cluster con tenant_id su ogni chunk e task core.rag.embed e core.rag.answer con citazioni; 3 src/modules/club/forecast/attendance-forecast.service.ts con baseline deterministica e task club.forecast.explain; 4 riattivazione dell'OCR dei documenti ospiti solo sul provider locale; 5 task restricted club.revenue.report: importi calcolati in modo deterministico da event-revenue-reconciliation.service.ts e dalle query di event-revenue, commento per il manager scritto dal solo provider local.
- TS-9.5 Crescita dei verticali: biglietti e prevendite Club, asporto e fidelity Restaurant (fuori baseline, collocata da D-15). Task: 1 club.ticket_types e club.tickets con QR firmato, vendita online con idempotenza e pagamento su core.payments, check-in all'ingresso con club.security, feature club.tickets; 2 commissioni PR calcolate in modo deterministico a chiusura serata, senza pagamenti automatici; 3 artisti e lineup come dati dell'evento, pacchetti bottiglia e open bar come prodotti composti del catalogo condiviso; 4 ordini takeaway su restaurant.orders con pagina /r/[slug]/ordina e passaggio al KDS; 5 fidelity e promozioni su core.customers, richieste di recensione solo con consenso via outbox, anagrafica core.inventory_suppliers con backfill da stock_loads.supplier_name.

VINCOLI
- Il web resta invariato per gli utenti e il Club rilasciabile; l'app staff è in beta.
- Ristrutturazione del monorepo a piccole PR: prima i pacchetti senza spostare le app, poi la divisione tra web-admin e web-public, con build ed E2E verdi a ogni passo; il middleware passa in apps/web-admin. Gli URL pubblici esistenti non si perdono.
- I pacchetti condivisi non dipendono da React.
- Bearer solo per i client nativi con CORS esplicito; l'autenticazione web via cookie non cambia; refresh token salvati come hash; revoca immediata coperta da test.
- Desktop solo se l'ADR F10 lo richiede; altrimenti registra l'esito "non necessario".
- SMS e WhatsApp solo con consenso; prima il sandbox dei provider; credenziali impostate da me.
- AI locale: i dati restricted vanno solo al provider local e, se non è raggiungibile, il task risponde AI_UNAVAILABLE senza fallback esterno; LOCAL_LLM_BASE_URL da variabile d'ambiente; isolamento vettoriale per tenant; la previsione è un modello deterministico e l'AI spiega soltanto il numero.
- All'inizio della fase proponimi un piano trimestrale e chiedimi quali epiche prioritizzare; ogni nuova dipendenza (Turborepo, upgrade di Expo, pgvector, Electron o Tauri) passa da un checkpoint.

PASSI
1. Orientamento: stato di apps/mobile, inventario delle fetch manuali e dei tipi duplicati, stato degli ADR F10 e F11.
2. Piano trimestrale e piano per la prima epica concordata (ordine predefinito TS-9.1 → TS-9.2 → TS-9.3 → TS-9.4 → TS-9.5, quest'ultima solo se collocata qui da D-15), e attesa della conferma.
3. Checkpoint obbligatori: modifiche al workspace; introduzione di platform.sessions e del bearer; divisione delle app; prima build EAS; ogni integrazione esterna; registrazione del provider local; migrazione pgvector; riattivazione del task restricted.
4. Chiusura di ogni epica con verifiche, criteri, DoD e proposta di aggiornamento della roadmap; poi stop.

VERIFICHE FINALI (in sequenza, riportando l'esito)
- pnpm -r typecheck   → verde, con apps/mobile compilata contro @tavo/api-client
- pnpm lint   → apps/mobile incluso
- pnpm test:integration src/test/integration/bearer-auth.integration.test.ts   → refresh token revocato 401; device revocato 401 immediato
- build EAS verde in CI; test Maestro su login e check-in QR
- test: firma dei webhook in uscita verificabile dal destinatario; retry sulle risposte 5xx
- test: SMS verso un cliente senza consenso rifiutato
- test: provider locale non raggiungibile → AI_UNAVAILABLE, nessun fallback esterno
- test di isolamento vettoriale per tenant; MAPE della previsione registrato serata per serata
- policy test: club.revenue.report raggiunge solo il provider local; importi del report uguali a event-revenue sulle fixture
- TS-9.5: acquisto di biglietto ripetuto con la stessa chiave di idempotenza → un solo biglietto e un solo pagamento; QR già usato rifiutato al secondo check-in; commissioni PR corrette sulle fixture; ordine d'asporto pagato visibile nel KDS; nessuna richiesta di recensione verso clienti senza consenso
- git grep -nE "@anthropic-ai/sdk|from ['\"]openai['\"]" -- apps packages src   → solo nei provider del gateway
- pnpm test:integration
- pnpm build (tutte le app)
- pnpm test:e2e

DOCUMENTI DA AGGIORNARE
- Roadmap: riga TS-9 con le note della ripianificazione trimestrale, checkbox dei criteri, D-14 e D-15 con link agli ADR, §7.1 (F10, F11, F12, residui Auth), Appendice B per packages e apps.
- README.md (auth bearer ora reale, comandi del monorepo), ADR sugli strumenti del monorepo, informativa privacy per SMS, WhatsApp e AI locale.
- CLAUDE.md: struttura del monorepo, pacchetti senza React, regole sul bearer, routing verso il provider local.

CRITERI DI CHIUSURA FASE
- Criteri di accettazione di TS-9.1, TS-9.2, TS-9.3, TS-9.4 e, se collocata in questa fase, TS-9.5 spuntati con evidenza, oppure epiche residue esplicitamente ripianificate e annotate.
- Tag club-v2.5.0 e staff-app-v0.1.0-beta creati (da me).
- Riga TS-9 a Completata 100%; revisione di §6, §8 e §10 e versione della roadmap incrementata.

Inizia dall'orientamento.
```

### TS-10 — Scala: servizi separati (Fase 2) ed enterprise (Fase 3)

```text
KICKOFF FASE TS-10 — Scala: servizi separati (Fase 2) ed enterprise (Fase 3)

MODALITÀ DI LAVORO
Leggi per intero la roadmap (docs/TAVO_SYSTEM_ROADMAP.md), CLAUDE.md e docs/adr/; non leggere .env. Resta in plan mode e non modificare file finché non approvo il piano. Un branch per epica e per servizio estratto, step piccoli con verifiche mirate e commit conventional in italiano "tipo(ambito): descrizione (TS-n.m)". Fermati ai checkpoint (migrazioni, separazione di dati, auth e SSO, cancellazioni, cambi visibili, nuove dipendenze o servizi, divergenze dalla roadmap, test che non passano dopo tre tentativi) e a fine epica per la revisione umana. Mai test disattivati o indeboliti, mai segreti, nessuna azione su infrastruttura o produzione senza conferma.

CONTESTO
La Fase 1 dello schema è completa: un monolite modulare con PostgreSQL unico separato per schemi, tre verticali in esercizio, AI locale e le porte già pronte per l'estrazione (ports.ts dell'AI Gateway, StoragePort, PubSubPort, RateLimiterPort, outbox e worker pg-boss). TS-10 non è un'evoluzione automatica: si attiva solo su trigger misurati o su contratto, non prima del 20/03/2028, e la Fase 3 dal secondo semestre 2028 su contratto.

OBIETTIVO
Estrarre servizi e separare fisicamente i database solo quando metriche o contratti lo richiedono, e poi soddisfare i requisiti enterprise, senza cambiare il comportamento dei moduli.

PREREQUISITI E GATE
- TS-9 completata.
- Per ogni estrazione, un ADR in docs/adr/ con il trigger documentato (p95 delle route calde, costi, carico) oppure con il contratto enterprise che la giustifica (G-23).

EPICHE E TASK INCLUSI
- TS-10.1 Servizi separati (Fase 2): 1 estrazione di AI Gateway, worker delle notifiche e job come servizi separati dietro le porte esistenti, senza cambiare i moduli che li usano; 2 analytics prima con viste materializzate o read replica e poi con Analytics DB dedicato, Audit DB separato alimentato dall'outbox.
- TS-10.2 Separazione fisica dei DB: 1 Platform DB e DB verticali separati per schema (pg_dump per schema) solo dove serve, con connessioni per modulo nel client del database.
- TS-10.3 Enterprise (Fase 3): 1 ruoli custom per tenant (tabelle roles e role_permissions, con permessi sempre presi dal registro in codice), SSO OIDC/SAML, report cross-tenant per organizzazione, white-label; 2 cluster, multi-region, repliche, disaster recovery con RTO e RPO documentati, SLA e monitoring avanzato; se D-14 ha portato a server propri, backup secondario on-premise cifrato e incluso nel DR drill.

VINCOLI
- Primo passo obbligatorio: verifica del trigger. Se per l'estrazione proposta non esiste un ADR con metrica o contratto, non scrivere codice di servizio: proponi solo l'ADR con le misure da raccogliere e fermati.
- Le estrazioni avvengono dietro porte invariate; i moduli che le usano non cambiano; contract test tra monolite e servizio.
- Matrice di sicurezza tenant-modulo invariata; isolamento per tenant e RLS preservati in ogni database separato.
- Ogni ADR contiene la stima dei costi; runbook e monitoring esistono prima di ogni estrazione.
- Infrastruttura (cluster, regioni, repliche, servizi gestiti) provisionata da me: tu prepari configurazioni, runbook e checklist.
- I ruoli custom non definiscono mai permessi fuori dal registro in codice. Per SSO, segreti degli identity provider solo da variabili d'ambiente e test con un IdP di prova.

PASSI
1. Orientamento: ADR di trigger esistenti, metriche disponibili (p95, costi, carico), stato reale delle epiche.
2. Piano per il trigger o il contratto approvato, con l'epica corrispondente, e attesa della conferma.
3. Checkpoint obbligatori: approvazione dell'ADR; estrazione di ciascun servizio; separazione dei dati; SSO e ruoli custom; DR drill.
4. Chiusura di ogni epica con verifiche, criteri, DoD e proposta di aggiornamento della roadmap; poi stop.

VERIFICHE FINALI (in sequenza, riportando l'esito)
- contract test tra monolite e servizio verdi; tenant-route-matrix.integration.test.ts invariata e verde
- SLO p95 delle route calde rispettati dopo l'estrazione, con misura prima e dopo
- restore del singolo database provato; nessuna query cross-DB residua (test e revisione delle query che uniscono schemi diversi)
- con me: DR drill completato entro RTO e RPO dichiarati
- SSO e ruoli custom coperti dalla matrice di sicurezza
- pnpm typecheck
- pnpm lint
- pnpm test:integration
- pnpm build
- pnpm test:e2e

DOCUMENTI DA AGGIORNARE
- Un ADR per ogni estrazione con metrica o contratto e stima dei costi; runbook in docs/ops/; documento di SLA con RTO e RPO.
- Roadmap: riga TS-10, checkbox dei criteri, rischi nel §10 (estrazione prematura, costi, complessità operativa).
- CLAUDE.md: confini dei servizi estratti, contract test obbligatori, regole sui ruoli custom.

CRITERI DI CHIUSURA FASE
- Criteri di accettazione delle epiche attivate spuntati con evidenza; le epiche non attivate restano Non iniziata o Rinviata con motivazione.
- Tag per ciascun servizio estratto creati (da me); revisione trimestrale dei costi registrata; versione della roadmap incrementata.

Inizia dall'orientamento.
```

---

## 4. Prompt di audit di conformità architetturale

Da usare a fine fase, prima di un tag di rilascio, prima di mergiare PR grandi (codemod, spostamenti, migrazioni) o periodicamente. L'audit è in sola lettura e distingue le violazioni vere dal debito atteso: una regola il cui "Attivo da" non è ancora arrivato non produce violazioni sul codice preesistente, ma sì sul codice nuovo.

```text
AUDIT DI CONFORMITÀ ARCHITETTURALE — Tavo System

Sei Claude Code. Esegui un audit di conformità del repository TavoV2 rispetto ai guardrail del §2 e alla Definition of Done del §9 della roadmap. L'audit è in SOLA LETTURA: non modificare file, non creare branch, non fare commit, non installare dipendenze. Non leggere .env.

PREPARAZIONE
1. Leggi la roadmap (docs/TAVO_SYSTEM_ROADMAP.md, oppure Tavo_System_Roadmap.md in root se TS-0.4 non è chiusa), CLAUDE.md e docs/adr/.
2. Esegui git status, git branch --show-current e git log --oneline -10; annota il commit auditato.
3. Dalla tabella di avanzamento e dai criteri spuntati ricava quali epiche sono completate. Per ogni guardrail usa la colonna "Attivo da": se l'epica abilitante non è completata, le evidenze contrarie sul codice preesistente sono "Debito atteso"; il codice nuovo (commit successivi alla baseline b06060a) che contraddice la regola resta una violazione.
4. Ambito: <TUTTO IL REPOSITORY | DIFF DEL BRANCH RISPETTO A main>. Se l'ambito è il diff, limita le evidenze ai file restituiti da git diff --name-only main...HEAD, ma esegui comunque i test indicati.
Se uno script o un test citato non esiste ancora perché la sua epica non è chiusa, annota "Non ancora applicabile" e passa oltre.

CHECKLIST (per ogni voce esegui i comandi, confronta con l'atteso e annota l'esito)

Isolamento tenant e accesso
- G-01 withTenantRoute. git grep -n "tenantsRepo.findBySlug" -- src/app/api/club   → nessuna riga. git grep -L "withTenantRoute" -- "src/app/api/club/**/route.ts" "src/app/api/t/**/route.ts"   → nessun file. pnpm test:integration src/test/integration/tenant-route-matrix.integration.test.ts; confronta le route elencate da pnpm exec tsx scripts/list-tenant-routes.ts con quelle coperte dalla matrice.
- G-02 e G-03 modulo inattivo e tenant sospeso. pnpm test:integration src/test/integration/entitlements.integration.test.ts; la matrice deve contenere per ogni route i casi 403 MODULE_NOT_ACTIVE e 423 TENANT_SUSPENDED.
- G-04 platform admin. git grep -nE "role (===|!==) ['\"]admin['\"]" -- src   → nessuna riga. pnpm test:integration src/test/integration/platform-admin-isolation.integration.test.ts.
- G-05 sessione fresca. git grep -L -e requireFreshAuth -e withTenantRoute -- "src/app/api/club/**/route.ts"   → nessun file.
- P-07 permessi (da TS-5.3). git grep -n "WRITE_ROLES" -- src/app e git grep -nE "\[\s*['\"](owner|admin|manager|staff|cassa|cambusa|pr)['\"]\s*," -- src/app   → nessuna riga. pnpm test:integration src/test/unit/permission-matrix.snapshot.test.ts.
- G-22 e P-06 RLS (da TS-5.2). pnpm test:integration src/test/integration/rls.integration.test.ts su Postgres reale; confronta l'elenco delle tabelle con tenant_id con quelle che hanno una policy nelle migrazioni.

AI
- G-06 SDK e model ID. git grep -nE "@anthropic-ai/sdk|from ['\"](openai|@google/genai|ollama|groq-sdk)['\"]|@mistralai/" -- src apps packages   → solo file in src/modules/core/ai/providers/. git grep -nE "claude-(opus|sonnet|haiku|[0-9])|gpt-[0-9]" -- src apps packages   → nessuna riga. Verifica in eslint.config.mjs la regola no-restricted-imports sugli SDK.
- G-07 restricted fail-closed. pnpm test:integration src/test/unit/ai-gateway   → policy test verdi, incluso il caso restricted senza provider locale.
- G-08 approvazione umana. Per ogni task con flag di approvazione verifica che l'output passi da una bozza o da core.ai_suggestions e che l'applicazione registri audit con ai_request_id (git grep -n "ai_request_id" -- src).
- P-09 ogni file in src/modules/core/ai/tasks/ dichiara sensibilità e schema zod di output e ha almeno un test con FakeAiProvider.

Dati e database
- G-09 e P-01 campi standard. pnpm test:integration src/test/integration/standard-fields.integration.test.ts. Per le migrazioni aggiunte dopo la baseline (git log --diff-filter=A --name-only b06060a..HEAD -- drizzle) verifica che le tabelle nuove abbiano id, tenant_id se dato di tenant, created_at, updated_at, created_by, updated_by, deleted_at e indici con tenant_id primo.
- G-10 accesso al DB (da TS-3.1). git grep -nE "sqliteDb|\.prepare\(" -- src ":!src/test" ":!src/db" e git grep -n "better-sqlite3" -- src ":!src/db"   → nessuna riga.
- Migrazioni additive. git grep -nE "DROP (TABLE|COLUMN)|RENAME (TO|COLUMN)" -- drizzle   → ogni occorrenza successiva alla baseline va giustificata da un'epica o da un expand/contract documentato. git log --diff-filter=M --name-only b06060a..HEAD -- drizzle   → nessuna migrazione esistente modificata. Drift (da TS-0.2): pnpm db:generate non produce file nuovi (git status --porcelain -- drizzle vuoto) e pnpm exec tsx scripts/check-schema-drift.ts non rileva differenze; drizzle-kit check da solo non basta, perché verifica solo la storia delle migrazioni.
- G-14 concorrenza. pnpm test:integration sui file optimistic-write-*, live-table-no-op-* e, su PostgreSQL, concurrency.integration.test.ts.
- G-16 idempotenza. pnpm test:integration src/test/integration/idempotency.integration.test.ts e, da TS-5.5, test del webhook Stripe.
- P-02 soft delete (da TS-6.3). git grep -nE "\.delete\(" -- src/repos src/modules   → ogni occorrenza su entità di business va motivata.

Confini e struttura
- G-11 confini. pnpm lint   → 0 errori. pnpm exec tsx scripts/check-import-graph.ts (da TS-6.2). git grep -n "@/app/" -- src/components src/modules   → nessuna riga. git grep -nE "@/modules/(club|restaurant|hotel)" -- src/modules/core src/modules/shared   → nessuna riga. git grep -n "@/db" -- src/lib/client   → nessuna riga.
- G-12 server-only. git grep -L "server-only" -- src/services src/repos   → nessun file; pnpm build verde.
- P-13 vocabolario verticale nel Core (da TS-6.2). git grep -nEi "cambusa|serata|discotec|public_club_profiles" -- src/modules/core   → nessuna riga.
- G-23 estrazioni. Per ogni pacchetto in packages/, app in apps/ diversa da mobile e servizio separato esiste un ADR in docs/adr/ che cita il secondo consumer o la metrica.

API, file, notifiche, audit, osservabilità
- G-15 envelope. git grep -L -e "api-response" -e "withTenantRoute" -- "src/app/api/**/route.ts"   → ogni file restituito va motivato; la matrice verifica l'header x-request-id.
- G-13 backend fonte di verità. Leggi public/sw.js e verifica che /api sia network-only.
- G-17 e P-08 audit (da TS-5.4). git grep -n "insert(auditLog)" -- src ":!src/modules/core/audit" e git grep -n "INSERT INTO audit_log" -- src   → nessuna riga.
- G-18 e P-11 file (da TS-4.2). git grep -n "public/uploads" -- src e git grep -nE "fs\.(writeFile|writeFileSync|createWriteStream)" -- src ":!src/test"   → nessuna riga fuori da script una tantum.
- G-19 e P-10 I/O lento (da TS-5.4). git grep -nE "await send[A-Za-z]*(Email|Mail|Sms|Push)" -- src/services src/app/api   → nessun invio diretto dentro la request; test con SMTP irraggiungibile verde.
- G-24 e P-12 osservabilità (da TS-4.3). Esiste src/app/api/health/route.ts; git grep -n "errors.log" -- src   → nessuna riga; git grep -n "error.message" -- src/app/api   → verifica caso per caso che nessun messaggio interno di librerie o provider arrivi al client.

Processo, CI, test e segreti
- G-20 e P-15 tracciabilità. git log --format=%s b06060a..HEAD   → i titoli successivi all'introduzione della regola contengono un ID TS-n.m.
- G-21 e P-14 CI. git grep -nE "pnpm (typecheck|lint|test:integration|build|test:e2e)" -- .github/workflows   → presenti tutti i passi. Esegui in sequenza pnpm typecheck, pnpm lint, pnpm test:integration, pnpm build.
- Test indeboliti. git grep -nE "\.(skip|only|fixme)\(" -- src/test e2e   → ogni occorrenza va motivata. git grep -n "eslint-disable" -- src   → elenca e valuta le occorrenze introdotte dopo la baseline.
- Segreti. git ls-files .env   → nessuna riga (senza leggere il file). git grep -nE "sk-ant-[A-Za-z0-9]|sk_live_|sk_test_[A-Za-z0-9]{10}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----" -- .   → nessuna riga. .env.example contiene solo segnaposto.

FORMATO DEL RISULTATO
1. Intestazione: commit auditato, ambito, fase ed epica correnti secondo la roadmap.
2. Tabella con colonne: ID | Regola | Esito (Conforme, Violazione, Debito atteso, Non ancora applicabile, Non verificabile) | Evidenze (comando, file:riga, nome del test) | Gravità (bloccante, alta, media, bassa) | Azione proposta con l'epica TS-n.m di riferimento.
3. Riepilogo: conteggio per esito; le 5 azioni più urgenti in ordine di gravità; regole che la roadmap considera attive ma che non hanno ancora un lint o un test che le verifichi.
4. Non correggere nulla. Alla fine chiedimi quali azioni trasformare in task e su quale branch.
```

---

## 5. Template "Aggiungi un nuovo verticale"

Da usare quando si decide di aggiungere un verticale oltre Club, Restaurant e Hotel (per esempio stabilimenti balneari, spa, catering). Il template ripercorre lo schema già usato in TS-7 e TS-8 e presuppone che le fondamenta multi-verticale (TS-6) e i moduli condivisi (TS-7.1) esistano. Prima di incollarlo si compilano i parametri.

```text
TEMPLATE — AGGIUNGI UN NUOVO VERTICALE A TAVO SYSTEM

PARAMETRI (da compilare prima di incollare)
- Chiave del modulo: <CHIAVE_MODULO>   (minuscolo, senza spazi, per esempio spa)
- Nome commerciale: <NOME_COMMERCIALE>   (per esempio Tavo x Spa)
- Design partner e accordo firmato: <DESIGN_PARTNER> / <RIFERIMENTO_ACCORDO>
- Fase ed epiche assegnate nella roadmap: <TS-n> con epiche <TS-n.1 … TS-n.k>   (se non esistono ancora, il primo deliverable è proporle)
- Dati personali o sensibili trattati: <NESSUNO | ELENCO>
- Capacità di Core e moduli shared che si prevede di riusare: <ELENCO>

Sei Claude Code e lavori su TavoV2 / Tavo System. Obiettivo: aggiungere il verticale <NOME_COMMERCIALE> come nuovo modulo della piattaforma, costruito su Core e moduli condivisi, senza cambiare il comportamento di Club, Restaurant e Hotel.

LETTURE
Leggi la roadmap (docs/TAVO_SYSTEM_ROADMAP.md), in particolare §1.6, §1.7, §2, le schede di TS-6, TS-7 e TS-8 come modello, il §9 e le Appendici A e B; poi CLAUDE.md, docs/adr/ e i file docs/verticals/*/MVP.md esistenti come esempio. Non leggere .env. Lavora in plan mode fino alla mia approvazione.

PREREQUISITI DA VERIFICARE (se uno manca, fermati e dimmelo)
1. TS-6 completata (routing /app/t/[tenantSlug] e /api/t/[tenantSlug], manifest di navigazione, codice in src/modules, CRM, soft delete) e TS-7.1 completata (moduli condivisi catalog, inventory, venue).
2. Accordo con il design partner firmato e docs/verticals/<CHIAVE_MODULO>/MVP.md approvato: senza requisiti reali non si disegnano i confini (G-23, rischio R-08).
3. Se il verticale tratta dati personali o sensibili: DPIA completata (azione mia) e task AI su quei dati classificati confidential o restricted.
4. Il verticale ha una fase con epiche e ID stabili nella roadmap; se non li ha, il primo deliverable è la proposta di scheda di fase con la struttura del §5 (obiettivo, prerequisiti, epiche con task, migrazioni, deliverable, criteri verificabili, Club rilasciabile, rischi e mitigazioni, stima), da approvare prima di scrivere codice.

REGOLE DEL VERTICALE
- Il verticale contiene solo logica di settore. Auth, tenant, ruoli core, permessi, billing, CRM, notifiche, file, audit, analytics, pagamenti, integrazioni e AI si usano dal Core; le anagrafiche comuni dai moduli shared. Se serve una capacità che il Core non ha, proponi di aggiungerla al Core in forma agnostica (senza vocabolario del verticale) con un ADR, invece di duplicarla nel modulo.
- Import: src/modules/<CHIAVE_MODULO>/** può importare solo src/modules/core e src/modules/shared; non importa altri verticali; core, shared e gli altri verticali non importano il nuovo modulo. Aggiorna di conseguenza eslint.config.mjs e scripts/check-import-graph.ts.
- Modulo non venduto = modulo inaccessibile: tutte le route usano withTenantRoute({ module: '<CHIAVE_MODULO>', feature, permission }), le pagine stanno sotto un layout con requireModule('<CHIAVE_MODULO>') e i job non girano per tenant senza il modulo.
- Dati: pgSchema('<CHIAVE_MODULO>') in src/db/schema/<CHIAVE_MODULO>/, campi standard, tenant_id primo negli indici, soft delete sulle entità di business, policy RLS su ogni tabella con tenant_id, migrazioni solo additive.
- Nessuna chiamata AI diretta: eventuali funzioni AI seguono il template "Nuova funzionalità AI via AI Gateway".
- Le suite di Club, Restaurant e Hotel sono gate di ogni PR.

PASSI (un'epica per branch, stop a fine epica)
1. Discovery in sola lettura: confronto tra MVP.md e capacità esistenti; elenco di ciò che si riusa, di ciò che manca nel Core e di ciò che è specifico del verticale; rischi normativi, hardware e di integrazione. Output: proposta o verifica della scheda di fase e bozza di ADR "moduli e modello dati del verticale <CHIAVE_MODULO>". STOP per approvazione.
2. Registro ed entitlement: modulo <CHIAVE_MODULO> in src/modules/core/entitlements/registry.ts con feature <CHIAVE_MODULO>.* e limiti; righe in plans e plan_modules; ruoli di modulo <CHIAVE_MODULO>.<ruolo> e chiavi <CHIAVE_MODULO>.<risorsa>.<azione> nel registro permessi. Test: tenant senza modulo → 403 MODULE_NOT_ACTIVE.
3. Schema e migrazioni: tabelle del verticale con campi standard, vincoli di dominio (per esempio EXCLUDE per le sovrapposizioni temporali), policy RLS e test di concorrenza sugli invarianti critici su Postgres reale. STOP prima di applicare la migrazione.
4. Service e repository in src/modules/<CHIAVE_MODULO>/<sotto-modulo>/, con test integration dei casi felici e dei casi limite (cross-tenant, stale, conflitto).
5. API e matrice: route sotto src/app/api/t/[tenantSlug]/<CHIAVE_MODULO>/ con withTenantRoute; nella stessa PR aggiornamento di scripts/list-tenant-routes.ts e di tenant-route-matrix.integration.test.ts (401 anonimo, 403 altro tenant, 403 modulo inattivo, 423 tenant sospeso, 404 risorsa altrui).
6. UI e shell: pagine sotto src/app/app/t/[tenantSlug]/<CHIAVE_MODULO>/, src/modules/<CHIAVE_MODULO>/nav-manifest.ts con requiredModule, permission e feature, vocabolario del modulo nel dizionario, primitivi di src/ui, stati di caricamento, vuoto ed errore; component test su navigazione per ruolo e FeatureGate.
7. Integrazione con il Core: clienti su core.customers, file tramite StoragePort, incassi su core.payments, notifiche via outbox nel rispetto dei consensi, audit con audit.record(), report tramite il registro di src/modules/analytics, eventuale hook onTenantProvisioned per i dati iniziali.
8. E2E del flusso principale su build di produzione in e2e/<CHIAVE_MODULO>-*.spec.ts; test del tenant multi-modulo: un tenant con il nuovo verticale e uno esistente vede entrambi i moduli, un tenant solo <CHIAVE_MODULO> riceve 403 sugli altri.
9. Onboarding e pilota: modulo nei plans, onboarding di tenant solo <CHIAVE_MODULO> e misti, runbook in docs/verticals/<CHIAVE_MODULO>/, proposta del tag <CHIAVE_MODULO>-v0.9.0 (lo creo io), aggiungendo il prefisso <CHIAVE_MODULO>-v* ai trigger del workflow di CD.

VERIFICHE (a ogni chiusura di epica, in sequenza)
- pnpm typecheck
- pnpm lint   (regole di confine incluse)
- pnpm exec tsx scripts/check-import-graph.ts   → nessun import da core o shared verso <CHIAVE_MODULO> e nessun import tra verticali
- git grep -n "@/modules/<CHIAVE_MODULO>" -- src/modules/core src/modules/shared src/modules/club src/modules/restaurant src/modules/hotel   → nessuna riga
- pnpm db:migrate
- pnpm db:verify
- pnpm test:integration   (matrice con le nuove route inclusa)
- pnpm build
- pnpm test:e2e   (suite di tutti i verticali verde)

DOCUMENTI DA AGGIORNARE
- Roadmap: scheda di fase del verticale, tabella di avanzamento, §1.6 e §1.7 se cambiano moduli o esempi di tenant, §6 (dipendenze e calendario), §8 (nuove decisioni), §10 (rischi), Appendici A e B.
- docs/verticals/<CHIAVE_MODULO>/MVP.md, ADR del verticale, informativa privacy se cambiano i trattamenti.
- CLAUDE.md: nuovo schema e nuovo modulo nelle regole di confine.

Inizia dal passo 1 e fermati per la mia approvazione.
```

---

## 6. Template "Nuova funzionalità AI via AI Gateway"

Da usare per qualsiasi nuovo caso d'uso AI, in qualunque modulo. Il template impone la classificazione della sensibilità prima di scrivere codice e ricalca il percorso già seguito per `inventory.ddt_extract` in TS-2.2 e per `menu.translate` in TS-7.4.

```text
TEMPLATE — NUOVA FUNZIONALITÀ AI VIA AI GATEWAY

PARAMETRI (da compilare prima di incollare)
- Chiave del task: <MODULO>.<AZIONE>   (per esempio restaurant.dish_description)
- Modulo che la usa: <MODULO>
- Descrizione: <COSA FA, CHI LA USA, IN QUALE SCHERMATA O PROCESSO>
- Input: <TESTO | IMMAGINE | PDF | DATI DEL DB>, dimensione massima <LIMITE>, origine <ORIGINE>
- Output atteso: <STRUTTURA DEI CAMPI>
- Sensibilità proposta: <public | confidential | restricted>
- L'output modifica dati operativi (prezzi, allergeni, stock, messaggi ai clienti, documenti)? <SÌ | NO>
- Modalità: <INTERATTIVA | ASINCRONA>
- Epica della roadmap: <TS-n.m>

Sei Claude Code e lavori su TavoV2 / Tavo System. Implementa la funzionalità AI descritta dai parametri esclusivamente tramite l'AI Gateway, rispettando i guardrail G-06, G-07, G-08 e G-19 e i punti P-09 e P-10 della Definition of Done.

LETTURE
Leggi nella roadmap (docs/TAVO_SYSTEM_ROADMAP.md) il §1.5 (schema AI e routing per sensibilità), il §2, le schede TS-2.1 (interfaccia e pipeline in 8 passi), TS-2.2 (esempio completo), TS-7.4 (ai_suggestions) e TS-9.4 (provider locale); poi CLAUDE.md, il codice in src/modules/core/ai/ e config/ai-models.json. Non leggere .env. Lavora in plan mode fino alla mia conferma.

PREREQUISITI (se uno manca, fermati)
1. TS-2.1 completata: gateway, registro dei task, catalogo modelli, ai_requests e tenant_ai_settings esistono.
2. restricted richiede il provider local di TS-9.4: prima di TS-9.4 il task si registra disattivato e risponde AI_UNAVAILABLE, senza fallback esterni. confidential verso un provider esterno richiede consenso del tenant (allow_external_confidential), DPA con il provider e informativa aggiornata. public può usare i provider esterni già registrati (Anthropic da TS-2.1, OpenAI-compatible da TS-7.4).
3. Se l'output modifica dati operativi: esiste un flusso bozza-conferma o core.ai_suggestions (TS-7.4).
4. Se la modalità è asincrona: esistono outbox e coda (TS-5.4).

PASSI
1. Classificazione. Proponi la sensibilità motivandola con il §1.5: dati di clienti, fatture e incassi vanno per default all'AI locale e verso provider esterni solo come confidential con consenso e anonimizzazione; i documenti d'identità degli ospiti sono restricted; testi generici e copy non sensibili sono public. Indica provider ammessi, rischio privacy e costo stimato per chiamata e per mese. STOP per conferma.
2. Definizione del task. Crea src/modules/core/ai/tasks/<chiave-task>.task.ts e registralo in task-registry.ts con versione del prompt, system prompt, sensibilità di default, tipo di input e limiti, limite di output, timeout, catena di chiavi logiche del modello, flag di approvazione umana e schema zod dell'output.
3. Modello e costi. Aggiungi o riusa una chiave logica in config/ai-models.json con prezzi per milione di token e capacità; nessun model ID nel codice. Un provider nuovo si aggiunge solo come adapter in src/modules/core/ai/providers/, con ADR e informativa aggiornata.
4. Entitlement. Feature <MODULO>.<feature> nel registro e nei piani, in aggiunta ad ai.enabled; budget e limiti del tenant rispettati tramite tenant_ai_settings.
5. Service di dominio. Il service del modulo chiama aiGateway.run({ tenantId, userId, module, task, input, outputSchema, sensitivity, requestId, idempotencyKey }) e mappa i codici del gateway (AI_DISABLED, TASK_NOT_ALLOWED, BUDGET_EXCEEDED, RATE_LIMITED, INPUT_INVALID, PROVIDER_UNAVAILABLE, TIMEOUT, REFUSED, OUTPUT_INVALID, OUTPUT_TRUNCATED, AI_UNAVAILABLE) su codici di dominio. Nessun import di SDK. Abbinamenti, calcoli e previsioni numeriche restano deterministici e fuori dal gateway: l'AI propone o spiega, non calcola i numeri di business.
6. Route o job. Interattiva: route con withTenantRoute({ module: '<MODULO>', feature, permission, rateLimit: 'aiPerTenantTask' }), validazione lato server di MIME e dimensione, envelope con aiRequestId, errori del provider solo verso reportError. Asincrona: job sulla coda con idempotenza e risultato notificato tramite outbox.
7. Approvazione umana (se l'output modifica dati). L'output diventa una bozza o una riga di core.ai_suggestions (pending, accepted, edited, rejected); l'applicazione avviene solo su azione esplicita, con audit (per esempio ai.suggestion.accepted) e ai_request_id sull'entità modificata.
8. UI. Indicazione chiara che il contenuto è generato dall'AI, stati di caricamento ed errore (AI non disponibile, budget esaurito, consenso mancante) e percorso manuale sempre disponibile.
9. Test.
   - Unit con FakeAiProvider: AI_DISABLED, BUDGET_EXCEEDED, PROVIDER_UNAVAILABLE, OUTPUT_TRUNCATED, OUTPUT_INVALID; per restricted, policy test che dimostra che il task non raggiunge mai un provider esterno, nemmeno quello fake.
   - Integration: successo con aiRequestId; tenant senza feature → 403; tenant senza consenso per confidential esterno → 403 AI_CONSENT_REQUIRED; budget superato → 429; riga in ai_requests con costo calcolato e input non salvato in chiaro.
   - Con approvazione: il dato operativo non cambia senza accettazione.
   - La nuova route entra nella matrice di sicurezza.
10. Eval. Crea evals/<chiave-task>/ con casi reali anonimizzati, risultati attesi e uno script offline fuori dalla CI; lo esegui solo con il mio via libera, perché consuma crediti. Riporta in evals/<chiave-task>/REPORT.md accuratezza, costo medio e latenza per modello candidato.

VERIFICHE (in sequenza)
- git grep -nE "@anthropic-ai/sdk|from ['\"](openai|@google/genai|ollama|groq-sdk)['\"]|@mistralai/" -- src   → solo in src/modules/core/ai/providers/
- git grep -nE "claude-(opus|sonnet|haiku|[0-9])|gpt-[0-9]" -- src   → nessuna riga
- pnpm test:integration src/test/unit/ai-gateway
- pnpm test:integration <test integration della funzionalità>
- pnpm test:integration src/test/integration/tenant-route-matrix.integration.test.ts
- pnpm typecheck
- pnpm lint
- pnpm build
- pnpm test:e2e   (se c'è UI, sempre con FakeAiProvider)

DOCUMENTI DA AGGIORNARE
- Roadmap: task e criteri dell'epica <TS-n.m>, §8 se emerge una decisione, §10 se cambiano rischi di privacy o di costo.
- ADR se si aggiunge un provider o cambia la policy di sensibilità; evals/<chiave-task>/REPORT.md; informativa privacy se cambia un provider o un trasferimento; .env.example con eventuali nuove variabili come segnaposto.

Inizia dal passo 1 e fermati per la mia conferma sulla classificazione.
```

---

## 7. Prompt "Aggiorna documentazione"

Da usare alla chiusura di un'epica o di una fase, quando una decisione del §8 viene presa, quando emerge un nuovo rischio o quando una data slitta. Il prompt aggiorna la roadmap secondo le regole del suo §0.3 e, solo se richiesto esplicitamente, anche la Roadmap Master e il suo `.docx`.

```text
AGGIORNA DOCUMENTAZIONE — Tavo System

PARAMETRI (da compilare prima di incollare)
- Evento da registrare: <CHIUSURA EPICA TS-n.m | CHIUSURA FASE TS-n | DECISIONE D-xx PRESA | NUOVO RISCHIO | SLITTAMENTO>
- Dettagli che fornisco io: <ESITO, DATE EFFETTIVE, PR, TAG, ADR, MOTIVO DI UNO SLITTAMENTO>
- Aggiornare anche Tavo_Roadmap_Master.md e Tavo_Roadmap_Master.docx: <NO | SÌ, CON QUESTE INDICAZIONI: …>

Sei Claude Code. Il tuo compito è aggiornare la documentazione di progetto perché rifletta lo stato reale del repository. Non modifichi codice, test o configurazioni. Non leggere .env.

REGOLE GENERALI
- Ogni cambio di stato ha un'evidenza verificabile: commit su main che citano l'ID, test o comandi eseguiti, file esistenti, tag presenti. Se un'evidenza manca non spuntare nulla e chiedimi.
- Rispetta le regole del §0.3 (come si aggiorna lo stato) e del §0.4 (convenzioni) della roadmap.
- Prima mostri le modifiche proposte, poi scrivi solo dopo la mia approvazione, infine un unico commit di documentazione.

PASSO 1 — RACCOLTA DELLE EVIDENZE (sola lettura)
1. Individua la roadmap: docs/TAVO_SYSTEM_ROADMAP.md se TS-0.4 è chiusa, altrimenti Tavo_System_Roadmap.md in root.
2. Esegui git status, git log --oneline -30 e git log --oneline --grep "TS-<n>" main per l'epica o la fase interessata; verifica i tag con git tag --list.
3. Per ogni task dell'epica o della fase indica se è completato (mergiato su main con CI verde) e per ogni criterio di accettazione l'evidenza: esegui i controlli non distruttivi previsti (git grep, test mirati con pnpm test:integration <percorso>) oppure usa gli esiti riportati nelle PR che ti indico.
4. Presentami un riepilogo: cosa risulta completato, cosa no, cosa non è verificabile, e l'elenco delle modifiche che proponi.

PASSO 2 — AGGIORNAMENTO DELLA ROADMAP
a) Tabella di avanzamento, riga della fase:
   - Stato solo tra Non iniziata, In avvio, In corso, Bloccata, Completata, Rinviata. Completata solo se tutti i criteri di accettazione delle epiche della fase sono verificati e il tag di rilascio della scheda esiste.
   - Percentuale = task completati / task totali delle epiche della fase, arrotondata al 5%, con il calcolo mostrato nel riepilogo.
   - Fine prevista: cambia solo se nella colonna Note scrivi la causa dello slittamento. La baseline del §6.4 non si modifica mai.
   - Note: gate commerciali, decisioni attese, slittamenti, milestone raggiunte o mancate con data effettiva.
b) Criteri di accettazione: spunta solo quelli con evidenza, aggiungendo se utile un riferimento breve alla PR o al commit.
c) §7.1: colonna Note aggiornata con l'esito del triage o la destinazione effettiva delle voci della Roadmap Master.
d) §8: una decisione presa passa a Chiusa con il link all'ADR in docs/adr/. Se l'ADR non esiste proponi di crearlo (contesto, opzioni, decisione, conseguenze). Se la scelta differisce dalla raccomandazione, elenca fasi ed epiche impattate.
e) §10: nuovi rischi con ID progressivo R-xx, mitigazione e fasi coinvolte.
f) Alla chiusura di una fase: rileggi §6 (calendario), §8 (decisioni in scadenza) e §10 (rischi) proponendo gli aggiornamenti; incrementa la versione nell'intestazione (1.0 → 1.1 …) e aggiungi una riga al Registro modifiche con data e sintesi.
g) Non rinumerare ID e non rinominare fasi o epiche; un'epica abbandonata diventa Rinviata o Annullata con la motivazione.
h) Coerenza: se l'evento cambia percorsi, regole attive o struttura, proponi anche gli aggiornamenti a CLAUDE.md, README.md e alle Appendici A e B.

PASSO 3 — ROADMAP MASTER (solo se il parametro è SÌ)
- Prima di TS-0.4 Tavo_Roadmap_Master.md è ancora in root: aggiorni solo le sezioni indicate nei dettagli, senza reintrodurre decisioni superate. Se emerge un conflitto con la roadmap Tavo System prevale quest'ultima e il conflitto va annotato nel suo §7.2.
- Dopo TS-0.4 i file sono archiviati in docs/legacy/club/ e congelati: li modifichi solo nei limiti che ti indico esplicitamente, di norma la nota di supersessione o correzioni puntuali.
- Il file .docx non si modifica a mano: si rigenera dal .md aggiornato. Cerca nel repository uno script o una procedura di conversione già usata e seguila; se non esiste, proponimi lo strumento (per esempio pandoc, se già installato) e chiedi conferma prima di installare qualsiasi cosa. Dopo la conversione confronta la struttura tra .md e .docx (titoli, tabelle, elenchi) e riporta la stessa versione e data in entrambi.
- Tavo_funzionamento_completo_a_z.md e il suo .docx non si toccano, salvo richiesta esplicita.

PASSO 4 — VERIFICA E COMMIT
- Controlla che le tabelle Markdown siano ben formate, che i link dell'indice funzionino, che le date siano nel formato gg/mm/aaaa e che tutti gli ID citati esistano nella roadmap.
- Mostrami git diff --stat e il diff completo.
- Dopo la mia approvazione crea un solo commit, per esempio "docs(roadmap): aggiorna avanzamento dopo la chiusura di TS-1.2 (TS-1.2)"; per la Roadmap Master "docs(legacy): allinea la Roadmap Master allo stato di TS-n (TS-n.m)". Nessun push senza conferma.
```
