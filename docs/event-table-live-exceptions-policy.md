# Policy — Eccezioni amministrative e di lifecycle su `event_table_live`

Documento di riferimento per Task 2 (eccezioni legittime). Complementare a `eslint.config.mjs` (enforcement meccanico) e a `live-table.service.ts` (implementazione).

---

## A. Principio generale

- **`src/services/live-table.service.ts`** è l’**unico orchestratore** delle mutazioni su `event_table_live`: tutte le scritture persistite passano da qui (Drizzle tramite `event-table-live-writes.internal.ts`, più **una** eccezione SQL documentata per la purge fisica).
- **Flusso canonico (non è eccezione):** aggiornamento stato live in serata operativa (`updateLiveState` con `requireEventOperableForSerata`), creazione tavolo `live_event` con bootstrap riga live (`createLiveEventVenueTable`), allineamento da prenotazioni (`setReservedFromReservation`, `setActiveFromReservation`, `clearLiveHoldForVenueTable`, `reconcileLiveRowForReservation`). Questi percorsi sono il comportamento normale del dominio, non scorciatoie.
- **Eccezione (nel senso di policy):** operazione che **non** segue il gate “serata operativa” tipico, oppure che **cancella righe** per integrità referenziale / pulizia fisica / riallineamento layout. Ogni eccezione deve restare **esplicita nel codice**, **motivata**, **limitata nel campo d’azione** e **richiamabile da questo documento**.
- **Bypass vietato:** qualsiasi INSERT/UPDATE/DELETE su `event_table_live` **fuori** da `live-table.service.ts` (e dal writer interno da esso usato) è illegittimo; vedi enforcement ESLint e Task 1.

---

## B. Matrice eccezioni

| Nome eccezione | Tipo | Punto di ingresso (file + funzione) | Consentita | Motivo | Precondizioni | Campi che può toccare | Campi che non deve toccare | Invarianti | Rischio se abusata | Nota enforcement / futuro |
|----------------|------|--------------------------------------|------------|--------|---------------|------------------------|----------------------------|------------|-------------------|----------------------------|
| Purge righe orfane / drift sede | `purge` | `live-table.service.ts` → `purgeStaleEventTableLiveRowsForTenant`; chiamata: `app/api/floorplans/[id]/objects/route.ts` (PUT) | **Sì** | Rimuove righe live il cui `venue_table_id` non esiste più in `venue_tables`, o con incoerenza `events.location_id` vs `venue_tables.location_id`. Evita FK ghost e drift dopo materializzazione/unassign. | Tenant noto; eseguita dopo `syncOperationalTablesFromAssignedLayout` su piantina **active** (admin platform). | Intera riga (DELETE). | Non applicabile (delete row). | Solo tenant richiesto; idempotente; non deve cancellare righe ancora coerenti con FK e location. | Perdita stato live per errori nelle query o invocazioni fuori contesto. | SQL solo in `live-table.service.ts`; lint `no-raw-dml-on-event-table-live`. Valutare logging/metriche (Task 4). |
| Delete live per eliminazione tavolo | `lifecycle` | `live-table.service.ts` → `deleteAllLiveRowsForVenueTable`; `app/api/tables/[id]/route.ts` (DELETE) | **Sì** | Prima di `venue_tables` delete: FK e coerenza; il tavolo non deve più avere stato live. | Tavolo esistente; prenotazioni attive già bloccate a livello API. | Tutte le righe `(tenant_id, venue_table_id)`. | n/a | Solo quel `venue_table_id` nel tenant. | Cancellazione stato live ancora necessario se chiamata senza i check di business della route. | Solo via service; nessun altro caller oggi. |
| Delete live bulk pre delete `venue_tables` (materializzazione) | `lifecycle` | `live-table.service.ts` → `deleteLiveRowsForTenantAndVenueTableIds`; `floorplan-materialization.service.ts` → `clearMaterializedOperationalTablesForLocation` | **Sì** | Permette `DELETE venue_tables` quando le righe live referenziano quegli id. | Lista id materializzati per location. | Stesso di sopra per ciascun id. | n/a | Tenant + id tavolo coerenti con query di selezione materializzati. | Stessa riga “delete tavolo”. | **`clearMaterializedOperationalTablesForLocation`:** **cablato** il 2026-07-05 in `admin-floorplan-assignment.service.ts` → `unassignLayoutFromLocation`. Comportamento **ibrido**: cancella i materializzati **senza** prenotazioni (con le loro righe live), **detach** quelli **con** prenotazioni (preserva storico + FK NOT NULL). `deleteLiveRowsForTenantAndVenueTableIds` chiamata solo sul sottoinsieme da cancellare. |
| Sync oggetti piantina + purge | `admin` + `recovery` | `PUT /api/floorplans/:id/objects` → `syncOperationalTablesFromAssignedLayout` poi `await purgeStaleEventTableLiveRowsForTenant` | **Sì** | Admin platform su piantina assegnata/attiva: riallinea `venue_tables` dagli oggetti; purge ripulisce live orfano/drift nello stesso tenant. | `requireAdmin`; `floorplan.isActive`. | Purge: come riga purge. | La route non scrive live direttamente. | Ordine: replace objects → sync → purge. | Purge su tenant sbagliato o sync senza purge lascia righe stale (Task 4). | **Osservabilità purge:** `console.info` JSON per evento con righe candidate (`LIVE_EVENT_PURGE_EXECUTED`); se post-DELETE restano righe che matchano ancora i predicati stale, `console.error` (`LIVE_EVENT_PURGE_INCONSISTENT_RESULT`). Conteggi purge non nel JSON HTTP di risposta. |
| Riconciliazione da prenotazioni | `reconcile` | `reservations.service.ts` → `liveTableService.reconcileLiveRowForReservation` / `setReservedFromReservation` / `clearLiveHoldForVenueTable` / `reconcileLiveForVenueTableInEvent` | **Sì (canonico dominio)** | Non è eccezione amministrativa: è il percorso previsto per allineare live a `table_reservations`. | Policy prenotazioni operativa. | Campi live coerenti con stato prenotazione (status, pax, guest, payment summary, …). | Non aggirare `requireEventOperable` dove applicabile al flusso UI serata. | Unicità logica `(event_id, venue_table_id)`. | Divergenza live ↔ prenotazione se reconcile saltato. | Già centralizzato nel service; Task 5: notifiche client dopo mutazioni. |
| PATCH live-tables club | `canonical` | `live-tables/[venueTableId]/route.ts` → `updateLiveState` | **Sì** | Stato sala durante serata operativa. | `requireEventOperableForSerata`, vincoli sede/tavolo. | Payload PATCH (stato, conteggi, testi, map canvas). | n/a | Gate evento operabile. | Incoerenze se gate bypassato (non previsto). | Canonico. |
| Creazione tavolo `live_event` (POST live-tables) | `canonical` / `bootstrap` | `live-tables/route.ts` → `createLiveEventVenueTable` | **Sì** | Crea `venue_tables` e subito `event_table_live` (FREE, conteggi 0, mappa null) nello stesso service; vedi **§H** (compensazione, non transazione unica). | Evento operabile con sede (`requireEventOperableForSerata`). | Riga live completa coerente con default “tavolo libero”. | Nessun campo prenotazione senza prenotazione. | Unicità `(event_id, venue_table_id)`. | Doppio fallimento insert live + compensazione → **stato anomalo non accettabile**, repair richiesto (§H). | Test: `event-table-live-task2-policy.integration.test.ts` (Task 3 bootstrap). |

---

## C. Operazioni vietate

- Import o uso di `event-table-live-writes.internal` fuori da `live-table.service.ts` (enforcement ESLint).
- `db.insert` / `db.update` / `db.delete` su `eventTableLive` fuori dal writer interno (enforcement ESLint).
- SQL `DELETE` / `UPDATE` / `INSERT` su `event_table_live` fuori da `live-table.service.ts` (enforcement ESLint + policy).
- Uso del repo read-only `event-table-live.repo.ts` per mutazioni (il repo non espone write; aggirare con altro canale è vietato).
- Nuove purge o delete bulk **senza** passare da funzioni esistenti nel service e senza aggiornare questa policy.

---

## D. Invarianti (minimi)

1. **Unicità:** al più una riga `event_table_live` per `(event_id, venue_table_id)` (indice DB).
2. **Tenant:** `tenant_id` sulla riga live coerente con tenant dell’evento e del tavolo nelle operazioni canonico-reconcile.
3. **FK:** non lasciare `venue_table_id` che non esiste in `venue_tables` dopo operazioni di lifecycle completate (purge e delete esistono per ripulire eccezioni).
4. **Location:** per tavoli sede (non `live_event` di serata), `venue_tables.location_id` deve combaciare con `events.location_id` dove il codice lo impone; la purge “drift” rimuove violazioni fisiche residue.
5. **Gate serata:** mutazioni “in sala” da API club passano da `requireEventOperableForSerata` salvo percorsi esplicitamente lifecycle/admin documentati in matrice.

---

## E. Dipendenze verso task successivi

- **Task 3 — bootstrap `live_event`:** **chiuso** in `createLiveEventVenueTable` (riga live + compensazione applicativa; vedi §H). `LIVE_ROW_MISSING` per tavoli sede senza riga o per **legacy pre-Task-3** (§I); non per POST live-tables nuovo.
- **Task 4 — policy post-purge:** purge e delete lifecycle non restituiscono sempre metriche al chiamante API; definire se serve audit, logging, o risposta strutturata dopo purge admin.
- **Task 5 — sync multi-client:** ogni mutazione canonica/reconcile deve restare osservabile dal client (polling/eventi già presenti altrove); questa policy non introduce sync ma elenca i punti che **devono** innescare aggiornamento UI quando cambiano.

---

## F. Operational freeze for Task 2

**Eccezioni consentite (mutazioni / delete su `event_table_live`, oltre al flusso canonico nel service)**

1. **Purge SQL** — `purgeStaleEventTableLiveRowsForTenant` (solo in `live-table.service.ts`; chiamata admin nota: `PUT /api/floorplans/:id/objects` quando `isActive`).
2. **Delete per tavolo** — `deleteAllLiveRowsForVenueTable` (ingresso: `DELETE /api/tables/:id` dopo vincoli route).
3. **Delete bulk pre `venue_tables`** — `deleteLiveRowsForTenantAndVenueTableIds` (usato da `clearMaterializedOperationalTablesForLocation`; hook Step 3 **cablato** in `unassignLayoutFromLocation` dal 2026-07-05, comportamento **ibrido**: delete-se-senza-prenotazioni / detach-se-con).

**Bypass vietati**

- Scrittura su `event_table_live` fuori da `live-table.service.ts` / writer interno / regole ESLint Task 1.5.
- Nuove purge o delete senza aggiornare questa policy e i test di smoke.

**Gap rimandati (fuori Task 2)**

- **Task 4:** esporre / loggare esito purge admin; policy post-purge dettagliata.
- **Task 5:** sync multi-client coerente con ogni mutazione elencata in matrice.

**Task 3 (bootstrap live row):** implementato in `createLiveEventVenueTable` — non è più gap operativo.

**Criterio di uscita Task 2**

- Ogni percorso reale create/update/delete/purge/reconcile/bulk-delete è classificato nella matrice (§B) o come canonico in §A.
- Marker nel codice allineati al formato `[ALLOWED_EXCEPTION …]` / `[SUSPECT_EXCEPTION → Task N]` / `[LIFECYCLE_HOOK_UNWIRED]`.
- Test `src/test/integration/event-table-live-task2-policy.integration.test.ts` verdi (`npm run test:integration`).
- `clearMaterializedOperationalTablesForLocation` ha stato esplicito: **cablato** in `unassignLayoutFromLocation` (§F.3), comportamento ibrido documentato.

---

## G. Residui per Task 4 / Task 5

- **Task 4:** vedi ripartizione **§J** (4A vs 4B). Non include in questa revisione la policy post-purge completa.
- **Task 5:** dopo POST live-tables il client deve comunque aggiornare lista/mappa (polling o eventi esistenti); il bootstrap DB non sostituisce il canale di sync.

---

## H. Bootstrap `venue_table` + `event_table_live`: compensazione vs atomicità DB

**Indivisibilità logica:** per il dominio, creare un tavolo `live_event` operativo richiede **sia** la riga `venue_tables` **sia** la riga `event_table_live` coerente. Il successo dell’operazione di business è “entrambe presenti”; il fallimento è “nessuna incoerenza lasciata come stato normale”.

**Non atomicità transazionale:** l’implementazione **non** usa oggi una **singola transazione SQL** che includa entrambi gli insert. Non va quindi descritta come “atomica” nel senso ACID di un unico commit DB.

**Compensazione applicativa:** ordine attuale — insert `venue_tables`, poi insert `event_table_live` via writer interno. Se il secondo passo fallisce, si esegue **compensazione** con delete della riga `venue_tables` appena creata (`removeById`). Questo ripristina l’assenza del tavolo come se l’operazione fosse fallita end-to-end, salvo il caso sotto.

**Stato anomalo esplicito (non accettabile):** se l’insert live fallisce **e** la compensazione (rimozione `venue_tables`) fallisce a sua volta, il sistema restituisce `LIVE_ROW_BOOTSTRAP_FAILED` con messaggio che indica incoerenza possibile. Questo **non** è uno stato operativo da tollerare: richiede **repair** (operatore/supporto, intervento DB, o strumento di remediation futuro). Non va mascherato come successo né normalizzato dalla UI.

**Wording:** in codice e documentazione usare *compensazione applicativa* / *rollback applicativo*; evitare “atomico” salvo riferimento esplicito a transazione DB se un giorno verrà introdotta.

---

## I. Record `live_event` legacy (pre-Task-3) senza `event_table_live`

**Definizione:** un `venue_tables` con `table_kind = live_event` e `created_for_event_id` valorizzato, per cui **non** esiste alcuna riga in `event_table_live` per la coppia `(event_id, venue_table_id)`, è classificato come **legacy inconsistent** rispetto al modello post-Task-3 (bootstrap obbligatorio al create).

**Policy:**

1. **Non sanare implicitamente dalla UI** (nessun side effect nascosto solo perché l’utente apre una schermata o un flusso secondario).
2. **Non normalizzare con workaround sparsi** (patch ad hoc in componenti, reconcile opportunistici non documentati, o scritture live fuori da `live-table.service.ts`).
3. **Percorsi ammessi oggi** solo se **già canonici e deliberati:** ad es. prima PATCH/reconcile che crea la riga tramite `updateLiveState` / flussi prenotazioni documentati in matrice — ma non come “fix silenzioso” del debito legacy; il debito resta nominale finché non si interviene.
4. **Remediation batch esplicita (§L):** funzione `remediateLegacyOrphanLiveEventTables` in `live-table.service.ts` — **non** è auto-remediation runtime; va invocata in modo deliberato (script, job, supporto). Criteri di eligibility rigidi; skip con log strutturato; idempotente.

Il codice può continuare a esporre `LIVE_ROW_MISSING` per tavolo sede senza riga o per legacy; la distinzione è di **classificazione dati** (§I), non di cambio contratto errore immediato.

---

## L. Legacy orphan remediation batch (`live_event` senza `event_table_live`)

**Scopo:** allineare al modello post-Task-3 i soli casi in cui esiste `venue_tables` con `table_kind = live_event` e `created_for_event_id` valorizzato ma **manca** la riga in `event_table_live` per `(event_id, venue_table_id)`.

**Non è auto-remediation:** la funzione **`remediateLegacyOrphanLiveEventTables(tenantId, eventId?)`** non è chiamata da `updateLiveState`, `reconcileLiveRowForReservation`, purge, né da route HTTP nel perimetro attuale. È un batch **esplicito e auditabile** (log JSON + report di ritorno).

**Perimetro:**
- con `eventId` valorizzato: solo orphan per quella serata (`detectOrphanLiveEventTables` equivalente);
- senza `eventId`: tutti i `live_event` del tenant con `created_for_event_id` non null e senza riga live (scan via `listLiveEventVenuesWithCreatedForEventByTenant`).

**Eligibility (tutte vere per eseguire repair):**

1. `table_kind = live_event`
2. `created_for_event_id` non vuoto
3. l’evento esiste (`events`)
4. `event.tenant_id === tenantId` e `trim(venue_tables.location_id) === trim(events.location_id)` (tavolo sulla sede della serata)
5. ancora nessuna riga `event_table_live` per quella coppia (verifica anche subito prima dell’insert per idempotenza/race)

Se una condizione fallisce: **nessun** insert; `console.warn` JSON `LIVE_EVENT_LEGACY_ORPHAN_SKIPPED` con `reason` stabile (`NOT_LIVE_EVENT`, `MISSING_CREATED_FOR_EVENT_ID`, `EVENT_NOT_FOUND`, `EVENT_TENANT_MISMATCH`, `EVENT_LOCATION_EMPTY`, `LOCATION_MISMATCH`, `LIVE_ROW_ALREADY_EXISTS`, `INSERT_FAILED`).

**Bootstrap riga live:** stessi default minimi di `createLiveEventVenueTable` → `createVenueRow` (FREE, conteggi zero, map null, `mapCanvasRotation` 0). **Non** si eliminano `venue_tables`.

**Idempotenza:** seconda esecuzione sullo stesso dato: orphan assenti o skip `LIVE_ROW_ALREADY_EXISTS`; nessun duplicato (unique `(event_id, venue_table_id)`).

**Log aggiuntivi:** per ogni repair `console.info` `LIVE_EVENT_LEGACY_ORPHAN_REPAIRED`; a fine run `console.info` `LIVE_EVENT_LEGACY_REMEDIATION_COMPLETED` con `scanned`, `eligible`, `repaired`, `skipped` e `eventId` null se scope tenant-wide.

**Limiti:** non ripara tavoli su sede diversa dall’evento; non crea eventi né venue; errori di insert restano skip con `INSERT_FAILED`.

---

## J. Ripartizione suggerita Task 4 (pre/post purge)

- **Task 4A — integrità / remediation / osservabilità bootstrap:** audit o metriche per `LIVE_ROW_BOOTSTRAP_FAILED` e doppio fallimento; strumento o runbook **remediation legacy** §I; eventuale transazione DB unica in un secondo tempo (se deciso esplicitamente).
- **Task 4B — purge / post-purge:** policy post-purge completa, esito purge in risposta API dove applicabile, metriche purge admin (estende §E e riga matrice purge).

---

## K. Task 4 — Enforcement, perimetro canonico, test

### Perimetro canonico (mutazioni `event_table_live`)

- **Orchestratore:** solo `src/services/live-table.service.ts` invoca `event-table-live-writes.internal.ts` e l’unico SQL DML raw (`purgeStaleEventTableLiveRowsForTenant`).
- **Writer Drizzle:** solo `src/repos/event-table-live-writes.internal.ts` esegue `insert/update/delete` su `eventTableLive`.
- **Letture:** `event-table-live.repo.ts` (read-only) da `live-table.service.ts`, `event-table-live-writes.internal.ts` (read per upsert), `reservations.service.ts` (sola lettura per allineamento prenotazioni).

### Eccezioni (già in matrice §B)

- Purge SQL, delete lifecycle, delete bulk materializzazione, bootstrap `createLiveEventVenueTable` con compensazione (§H).

### Garanzie effettive

- **ESLint** (`eslint.config.mjs`, plugin `event-table-live-boundary`): blocca import del writer interno (stringa `event-table-live-writes.internal`, inclusi dynamic import), mutazioni Drizzle `.insert/.update/.delete(eventTableLive)` fuori dal file internal, SQL DML su stringa `event_table_live` fuori da `live-table.service.ts`.
- **Eccezione lint:** `src/test/**` escluso dal blocco writer-internal (solo test di integrazione che usano `vi.spyOn` sul writer — **non** produzione).
- **Test di integrità superficie:** export pubblici del repo read-only senza metodi di scrittura.

### Rischi residui (reali)

- **Test fuori `src/test`:** se aggiunti file che importano il writer senza spostarli sotto `src/test`, il lint non applicherà il blocco se il path non matcha `src/test/**`.
- **SQL / Drizzle aggirati:** template string spezzato, `schema["eventTableLive"]`, oppure mutazioni via altro table handle non rilevate dalle regole attuali.
- **Compensazione doppio fallimento:** stato DB incoerente possibile (venue senza live) — esplicito in §H; nessun auto-repair. **Task 4B.1:** detection `detectOrphanLiveEventTables` + log strutturato `console.error` JSON (`code: LIVE_EVENT_VENUE_WITHOUT_LIVE_ROW`) in `createLiveEventVenueTable` (post-fallimento), `reconcileLiveRowForReservation`, `updateLiveState` (prima dell’upsert implicito su `live_event`); **nessuna** delete venue né insert live aggiuntivo oltre ai flussi già esistenti.
- **Purge osservabilità:** `purgeStaleEventTableLiveRowsForTenant` è `async`; stessi due `DELETE` di prima; log per `event_id` interessato solo se esistono righe candidate al purge in quell’invocazione. Conteggi nei log JSON: `afterLiveRowCount` (INFO, righe `event_table_live` residue per quell’evento); `remainingStaleCount` (ERROR, venue distinti ancora stale secondo i predicati purge).

### Mapping test → comportamento (`event-table-live-task2-policy.integration.test.ts`)

| Test | Comportamento verificato (stato DB ove indicato) |
|------|---------------------------------------------------|
| updateLiveState post-reservation | Mutazione canonica; `peopleCount` persistito. |
| purge dopo drift | Righe incoerenti eliminate; assenza riga post-purge. |
| deleteAllLiveRowsForVenueTable | Zero righe live per `(event, venue_table)`. |
| export repo read-only | Nessun simbolo di scrittura sul repo pubblico. |
| createLiveEventVenueTable success | Riga live con default Task 3. |
| createLiveEventVenueTable + fallimento live + compensazione OK | Conteggio `live_event` invariato (venue rimossa). |
| map-only su nuovo live_event | Riga live esiste; geometria aggiornata. |
| LIVE_ROW_MISSING sede senza riga | Codice errore; **nessuna** riga `event_table_live` creata. |
| purge due volte | Seconda purge 0 eliminazioni; idempotenza purge. |
| due PATCH stesso `peopleCount` | Valore stabile in DB. |
| fallimento live + fallimento `removeById` | `LIVE_ROW_BOOTSTRAP_FAILED`; **venue orfana** in DB, **nessuna** riga live; log JSON Task 4B.1 (`LIVE_EVENT_VENUE_WITHOUT_LIVE_ROW`). |
| Task 4B.1 `detectOrphanLiveEventTables` | Orfano inserito in test → rilevato; nessuna riga live per quell’id. |
| Task 4B.1 reconcile con orfano sulla serata | Log JSON con id orfano; reconcile **non** crea riga live per l’orfano. |
| Task 4B.1 `updateLiveState` su orfano `live_event` | Log JSON `before_implicit_upsert`; upsert esistente crea/aggiorna riga (comportamento invariato). |
| Purge drift + `LIVE_EVENT_PURGE_EXECUTED` | `afterLiveRowCount === 0` per serata; `purgeVenueTableIds` contiene il tavolo spostato; stessi conteggi `deleted*` del purge. |
| Purge idempotente (seconda run) | Nessuna riga `LIVE_EVENT_PURGE_EXECUTED` dopo `mockClear` (zero candidate). |
| Purge con orfano `live_event` | `orphanVenueTableIdsBefore` contiene id venue orfano; venue orfano resta dopo purge. |
| Legacy remediation: repair base | Orphan eligibile → riga live; log `LIVE_EVENT_LEGACY_ORPHAN_REPAIRED`; report coerente. |
| Legacy remediation: skip tenant mismatch | `EVENT_TENANT_MISMATCH`; nessuna riga live (FK impedisce evento inesistente in insert normale). |
| Legacy remediation: skip location | `LOCATION_MISMATCH`; nessuna riga live. |
| Legacy remediation: idempotenza | Seconda run `repaired === 0`, `scanned === 0` (scope serata). |
| Legacy remediation: batch misto tenant-wide | Un repair + uno skip; conteggi `scanned/eligible/repaired/skipped` attesi. |
| deleteAll due volte | Ancora zero righe live. |

---

*Ultima revisione: allineata al codice in `src/services/live-table.service.ts`, `src/repos/venue-tables.repo.ts`, `src/app/api/floorplans/[id]/objects/route.ts`, `src/app/api/tables/[id]/route.ts`, `src/services/floorplan-materialization.service.ts`, `src/services/reservations.service.ts`, `src/app/api/club/[clubSlug]/live-tables/*`, `src/test/integration/event-table-live-task2-policy.integration.test.ts`.*
