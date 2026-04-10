# Multi-client sync — analisi strategica vincolata (Task 5.1)

**Ambito:** codebase `TavoV2` al momento dell’analisi. **Nessuna modifica runtime** è stata introdotta per questo documento.

---

# 1. Executive summary

- **Livello di rischio attuale:** **alto** per concorrenza reale su **stessa prenotazione** o **stesso `(eventId, venueTableId)` live**, **medio** su configurazione tavoli/floorplan se due client inviano payload parziali incoerenti.
- **Aree più pericolose:** (1) `updateReservation` che tratta campi opzionali omessi come **valori di default o null** e riscrive JSON pax in blocco; (2) **anello live ↔ reservation** dopo `PATCH live-tables` (`syncOperationalReservationFromVenueLive` + `reconcileLiveRowForReservation`) senza token di concorrenza; (3) `upsertVenueLive` che in presenza di riga esistente **sovrascrive** stato live core (status, people, guest, payment fields) con il payload del chiamante, preservando solo geometria mappa se i campi map non sono passati.
- **Pattern riusabili:** `updateLiveState` applica **patch per chiavi presenti** (`payload.* !== undefined`) su `event_table_live` in update; `setReservedFromReservation` / `setActiveFromReservation` in ramo `existing` **preservano** alcuni campi se `opts` non li passa; `PATCH /api/tables/:id` aggiorna solo chiavi presenti nel body.
- **`updatedAt`:** presente su `table_reservations` e `event_table_live` ma **solo scritto**, **mai letto** per condizioni di update (nessun optimistic lock o confronto).
- **Versioning:** **assente** su `table_reservations` e `event_table_live`. `version` su altre tabelle (floorplan/layout) **non** applicabile al dominio operativo serata senza estensione schema.
- **Conclusione preliminare:** il sistema **non** è pronto a una sync multi-client **robusta** (rilevazione conflitti, merge sicuro, garanzie su lost update) senza **normalizzazione delle API di update** e **vincoli di concorrenza** sulle entità condivise. Si può comunque procedere per **fasi**, partendo da **semantica patch esplicita** e **separazione dei domini** aggiornabili.

---

# 2. Mappa dei write path

| Area dominio | File | Funzione/API | Tipo write | Tabelle/campi toccati | Full overwrite / patch / upsert | Rischio conflitto | Note |
|--------------|------|--------------|------------|------------------------|----------------------------------|-------------------|------|
| Prenotazioni — creazione | `src/app/api/club/[clubSlug]/reservations/route.ts` | `POST` → `reservationsService.createReservation` | INSERT + side effect live | `table_reservations`; `event_table_live` via `setReservedFromReservation` | Insert riga prenotazione; live upsert/update | Medio | Un solo writer per nuova riga; conflitto su hold tavolo gestito altrove (`VENUE_TABLE_ALREADY_HELD`). |
| Prenotazioni — dettaglio | `src/app/api/club/[clubSlug]/reservations/[reservationId]/route.ts` | `PATCH` (branch dettagli) → `updateReservation` | UPDATE | `table_reservations` (`updateDetailsForTenant`: tutti i campi elencati nel repo) | **Overwrite riga** con oggetto completo costruito dal service (campi omessi → null/default) | **Alto** | Vedi §4: `guestName`/`notes`/… omessi → `null`; `pax` omesso → `0`; pax JSON rigenerati se `paxPaymentMethods`/`paxPrices` undefined. |
| Prenotazioni — stato | Stesso | `PATCH` (branch `{ status }`) → `transitionReservationStatus` | UPDATE | `table_reservations.status`, `updatedAt` | Patch di stato + `reconcileLiveRowForReservation` | Medio–alto | Rollback stato se reconcile live fallisce (righe 865–878 `reservations.service.ts`). Due client su transizioni diverse → ordine non serializzato. |
| Prenotazioni — eliminazione | Stesso | `DELETE` → `deleteReservation` | DELETE + reconcile | `table_reservations`; live via `reconcileLiveForVenueTableInEvent` | Delete + ricalcolo live | Medio | Client A elimina mentre B aggiorna stessa prenotazione: race classica. |
| Live tavoli — PATCH | `src/app/api/club/[clubSlug]/live-tables/[venueTableId]/route.ts` | `PATCH` → `updateLiveState` + `syncOperationalReservationFromVenueLive` | UPDATE/UPSERT + UPDATE reservation | `event_table_live`; poi `table_reservations` se prenotazione operativa | Live: **patch per chiavi presenti** su update; upsert se riga assente; poi `updateDetailsForTenant` / `updateStatusForTenant` su reservation | **Alto** | Due operatori su mappa + lista stesso tavolo: ultimo `PATCH` live vince su campi live; sync può **CANCELLED** o **SEATED** e riscrivere dettagli prenotazione da snapshot live. |
| Live tavoli — lista stato | `src/services/live-table.service.ts` | `getLiveStateForEvent` | Read | — | — | Basso | Solo lettura. |
| Live tavoli — POST nuovo tavolo serata | `src/app/api/club/[clubSlug]/live-tables/route.ts` | `POST` → `createLiveEventVenueTable` | INSERT venue + INSERT live | `venue_tables`, `event_table_live` | Creazione accoppiata (compensazione su fallimento live) | Basso–medio | Conflitto se due POST concorrenti stesso naming/business; non è lost update su stessa riga. |
| Live — orchestrazione | `src/services/live-table.service.ts` | `updateLiveState`, `reconcileLiveRowForReservation`, `setReservedFromReservation`, `setActiveFromReservation`, `clearLiveHoldForVenueTable`, purge, remediation batch | Varie | `event_table_live` via `event-table-live-writes.internal.ts` | Mix patch/upsert/delete | Alto (reconcile + PATCH) | Entrypoint canonico mutazioni live per policy documentata. |
| Reconcile reservation→live | `src/services/reservations.service.ts` | `reconcileLiveRowForReservation` (indirettamente da transition/update/delete) | UPDATE/UPSERT live | `event_table_live` | Upsert/update da stato prenotazione | Alto | Chiamato dopo molte mutazioni prenotazione; ordine con PATCH live non garantito. |
| Sync live→reservation | `src/services/reservations.service.ts` | `syncOperationalReservationFromVenueLive` | UPDATE status/details | `table_reservations` | Aggiornamento da riga live corrente | **Alto** | Solo dopo PATCH live riuscita; può sovrascrivere guest/pax/notes su prenotazione con valori live. |
| Venue tables (anagrafica) | `src/app/api/tables/[id]/route.ts` | `PATCH` | UPDATE | `venue_tables` | **Patch** (solo chiavi presenti in body) | Medio | Due PATCH concorrenti su stessi campi: last-write-wins. |
| Venue tables — delete | Stesso | `DELETE` | DELETE + live | `venue_tables`; `deleteAllLiveRowsForVenueTable` | Delete | Medio | |
| Floorplan oggetti (admin) | `src/app/api/floorplans/[id]/objects/route.ts` | `PUT` | DELETE+INSERT oggetti; sync; purge | `floorplan_objects`; `venue_tables` (materializzazione); `event_table_live` (purge) | **Replace totale** oggetti non locked + side effects | Alto per editor | `replaceAllForFloorplan` elimina tutti gli oggetti del floorplan poi reinserisce (`floorplan-objects.repo.ts`). Due PUT concorrenti: perdita oggetti. |
| Event lifecycle | `src/app/api/events/[eventId]/transition/route.ts` | `POST` → `transitionEventStatus` | UPDATE | `events.status` | Patch stato | Medio | Non aggiorna direttamente prenotazioni/live; cambia operabilità serata (`requireEventOperableForSerata`). |
| Legacy remediation | `src/services/live-table.service.ts` | `remediateLegacyOrphanLiveEventTables` | INSERT live | `event_table_live` | Insert idempotente | Basso (operatore) | Batch esplicito, non UI concorrente tipica. |
| Purge live | `src/services/live-table.service.ts` | `purgeStaleEventTableLiveRowsForTenant` | DELETE SQL | `event_table_live` | Purge per predicati | Medio | Concorrenza con PATCH live teorica; SQLite tipicamente serializza. |

---

# 3. Inventario campi di concorrenza/snapshot già esistenti

| Elemento | Dove | Uso attuale | Affidabilità per concurrency | Perché |
|----------|------|-------------|------------------------------|--------|
| `table_reservations.updatedAt` | `src/db/schema.ts` (`updated_at`) | Impostato su ogni `updateDetailsForTenant` / `updateStatusForTenant` | **Non affidabile** come controllo | Mai confrontato con un valore inviato dal client; nessun `WHERE updated_at = ?`. |
| `event_table_live.updatedAt` | `src/db/schema.ts` | Impostato in ogni update/upsert/create via service | **Non affidabile** | Stesso motivo; aggiornato automaticamente a `now` nel service. |
| `event_table_live.createdAt` | schema | Metadato insert | **Non** per sync | Immutabile dopo creazione; non esposto come precondizione di update nelle API verificate. |
| `table_reservations` JSON (`paxPaymentJson`, `paxPricesJson`, `paxPaidJson`) | schema + `reservations.service.ts` | Snapshot pagamenti per pax | **Parzialmente incoerente** tra client | In `updateReservation`, se `paxPaymentMethods`/`paxPrices` sono **undefined**, le normalizzazioni **rigenerano** array (es. default `"contanti"`, prezzi `0`) — non merge dal DB per quei campi quando omessi (vedi `normalizePaxPaymentJson` / `normalizePaxPricesJson` righe 204–278). |
| `guestName` su `table_reservations` | schema (commento: snapshot/audit) | Duplicato rispetto a `event_table_live.guest_name` | **Rischio divergenza** | Commento schema: operativo in sala è live; sync da live a reservation aggiorna reservation da live. |
| `floorplans.version` | `src/db/schema.ts` (text) | Versione documento piantina club | **Non** collegato a live/reservations | Dominio diverso; potrebbe ispirare pattern ma oggi non usato per lock ottimistico nelle API live. |
| `floorplan_layouts.version` | schema (integer) | Versioning layout admin | **Non** collegato | Idem. |
| `floorplan_assignments.sourceLayoutUpdatedAt` | schema | Traccia template sorgente | **Non** per operational CRUD | Metadato assegnazione. |
| Colonna DB `version` / `revision` su `event_table_live` / `table_reservations` | — | — | **Non trovato** | Nessuna colonna di questo tipo su queste tabelle nello schema citato. |

---

# 4. Endpoint/API a rischio overwrite distruttivo

| File / funzione | Payload ingresso | Modalità update | Scenario conflitto concreto | Severità |
|-----------------|------------------|-----------------|----------------------------|----------|
| `reservations.service.ts` → `updateReservation` | `UpdateReservationPayload` (venueTableId obbligatorio; altri opzionali) | `tableReservationsRepo.updateDetailsForTenant` con **oggetto completo** | Client A carica form con `guestName="X"`; Client B salva solo `pax` senza reinviare `guestName`; se il client omette chiavi, il service imposta `guestName: null`, `notes: null`, `pax` a `0` se omesso, e rigenera JSON pax. **Lost update** su campi non toccati intenzionalmente. | **Alta** |
| `live-tables/[venueTableId]/route.ts` `PATCH` + `syncOperationalReservationFromVenueLive` | Campi live opzionali | Live: patch per chiave; poi sync **sovrascrive** `guestName`, `pax`, `notes`, `prName` su reservation da live; può impostare `CANCELLED` o `SEATED` | Operatore A aggiorna prenotazione (lista); Operatore B marca tavolo FREE sulla mappa → sync può **CANCELLED** la prenotazione (righe 737–743 `reservations.service.ts`). Oppure due PATCH live in sequenza inversa: ultimo write su `peopleCount`/`guestName` vince senza avviso. | **Alta** |
| `event-table-live-writes.internal.ts` → `upsertVenueLive` | `InsertEventTableLiveVenue` | Se riga esiste: `update` con subset campi; **map*** solo se `data.mapCanvas* !== undefined` | Chiamata da `setReserved`/`setActive`/reconcile: **sovrascrive** `liveStatus`, `peopleCount`, `guestName`, ecc. con argomenti del chiamante. Due sorgenti (reconcile vs PATCH) alterne → ultimo vince su quei campi. | **Alta** |
| `floorplan-objects.repo.ts` → `replaceAllForFloorplan` | Array completo oggetti | **DELETE tutti** gli oggetti del floorplan + INSERT | Due tab admin aperti: secondo salvataggio **sostituisce** intera geometria; oggetti aggiunti dall’altro client persi. | **Alta** (ambito config) |
| `reservations.service.ts` → `updateReservation` rollback (righe 647–660) | Snapshot in memoria | Ripristino riga prenotazione se `reconcileLiveRowForReservation` fallisce | Stato intermedio: prima write applicata poi rollback; altro client può aver letto versione intermedia (**non verificato** se GET espone tra le due fasi in stesso processo). | Media |

---

# 5. Analisi per tipo di conflitto

### Lost update

- **Dove:** `updateReservation` con payload parziale che **non** preserva campi omessi (costruzione valori a righe 625–636 `reservations.service.ts`).
- **Esempio:** Due manager aggiornano la stessa prenotazione; il secondo invia solo `venueTableId` identico e `pax: 4` senza ripetere `guestName` → `guestName` diventa `null`.
- **Impatto:** Perdita dati testuali e possibile incoerenza con quanto mostrato in sala se il live non è stato aggiornato allo stesso istante.

### Stale write

- **Dove:** Qualsiasi `PATCH` su prenotazione o live basato su dati caricati all’apertura schermata, senza `If-Match` / versione.
- **Esempio:** Client A e B caricano lista; A cambia stato a SEATED; B invia PATCH dettaglio con dati vecchi di `pax` o guest.
- **Impatto:** Sovrascrittura con snapshot vecchio; nessun errore 409 per “stale”.

### Full overwrite di campi non modificati

- **Dove:** Stesso meccanismo `updateDetailsForTenant` con valori derivati da payload incompleto; normalizzazioni pax con `undefined` → default (righe 580–597, 204–278).
- **Impatto:** Reset silenzioso di breakdown pagamenti a default anche se l’utente non intendeva modificarli.

### Race tra entità correlate (reservation ↔ live)

- **Dove:** `PATCH live-tables` → `syncOperationalReservationFromVenueLive` → `reconcileLiveRowForReservation` dopo mutazioni reservation (`transitionReservationStatus`, `updateReservation`).
- **Esempio:** PATCH live imposta `guestName`; subito dopo `updateReservation` riconcilia live dalla prenotazione ancora non allineata (o viceversa) → ordine delle due operazioni determina lo stato finale.
- **Impatto:** Divergenza transitoria o finale tra `table_reservations` e `event_table_live`; commento schema già ammette ruoli diversi per `guestName`.

### Divergenza UI mappa vs tabella/lista

- **Dove:** Due entrypoint API distinti sullo stesso `(eventId, venueTableId)` senza lock.
- **Impatto:** Modifiche concorrenti; sync da mappa modifica prenotazione senza che la lista abbia un token di concorrenza.

### Doppia scrittura non atomica

- **Dove:** `createReservation`: insert prenotazione poi sync live; `updateReservation`: update reservation poi reconcile; rollback parziale in alcuni fallimenti.
- **Impatto:** Finestre in cui una tabella è aggiornata e l’altra no; codice mitiga alcuni casi con rollback esplicito (es. delete prenotazione se live sync fallisce in create — verificato in `createReservation` intorno a righe 461–463).

---

# 6. Compatibilità delle strategie possibili

1. **Optimistic locking con `version` (colonna dedicata)**  
   - **Pro:** controllo esplicito, errori 409 chiari.  
   - **Contro:** richiede migrazione schema + propagazione a tutti i client su `table_reservations` e `event_table_live` (minimo).  
   - **Compatibilità:** bassa oggi (colonne assenti).  
   - **Costo migrazione:** medio–alto.  
   - **Rischio:** regressioni su tutti i PATCH finché non aggiornati.  
   - **Raccomandazione:** **forse** (dopo normalizzazione semantica PATCH).

2. **Optimistic locking con `updatedAt`**  
   - **Pro:** colonna già presente; niente nuova colonna.  
   - **Contro:** confronto su stringa ISO dipende da clock e da aggiornamenti sempre effettuati; aggiornamenti “touch” possono far fallire client innocui se non si definisce regola fine.  
   - **Compatibilità:** media (serve `WHERE updated_at = ?` in repo + API).  
   - **Costo:** medio.  
   - **Rischio:** medio (falsi conflitti se ogni reconcile tocca `updatedAt`).  
   - **Raccomandazione:** **forse**, solo se si limita a endpoint scelti e si evita di bumpare `updatedAt` senza cambio semantico.

3. **Conditional write lato service**  
   - **Pro:** niente cambio DB minimo se si usa campo esistente; logica centralizzata nei service già esistenti.  
   - **Contro:** duplicazione guard se non unificata.  
   - **Compatibilità:** **alta** con architettura attuale (service + repo).  
   - **Costo:** medio.  
   - **Rischio:** basso se rollout graduale.  
   - **Raccomandazione:** **sì** come passo immediato dopo definizione contratto.

4. **Patch semantics rigorosa**  
   - **Pro:** elimina lost update da “omit = null”; allineata a `updateLiveState`.  
   - **Contro:** breaking change per client che oggi dipendono dal comportamento attuale (se ce ne sono).  
   - **Compatibilità:** richiede revisione `updateReservation` e route.  
   - **Costo:** medio.  
   - **Rischio:** medio (breaking API).  
   - **Raccomandazione:** **sì** come **prerequisito** prima di version/ETag.

5. **Server-side merge field-by-field**  
   - **Pro:** massima tolleranza a client stantii su campi non inviati.  
   - **Contro:** complessità e regole di business per campo (chi vince su `guestName` live vs reservation?).  
   - **Compatibilità:** va progettata per dominio; oggi **nessun** merge generico centralizzato.  
   - **Costo:** alto.  
   - **Rischio:** alto (bug di merge).  
   - **Raccomandazione:** **no** come prima ondata; **forse** solo per pochi campi dopo policy esplicita.

6. **Last-write-wins controllato**  
   - **Pro:** comportamento attuale implicito; zero sforzo.  
   - **Contro:** non risolve perdita dati; solo logging/metriche.  
   - **Compatibilità:** totale.  
   - **Costo:** basso.  
   - **Rischio:** resta alto per l’utente.  
   - **Raccomandazione:** **no** come strategia finale; **sì** come **documentazione** del default attuale finché non si migliora.

7. **Separazione per domini aggiornabili indipendentemente**  
   - **Pro:** riduce superficie di conflitto (es. geometria mappa vs breakdown pagamenti).  
   - **Contro:** richiede API più granulari o campi consentiti per endpoint.  
   - **Compatibilità:** buona con aggiunta route o validazione campi consentiti.  
   - **Costo:** medio.  
   - **Rischio:** basso.  
   - **Raccomandazione:** **sì** in combinazione con patch rigorosa.

8. **Event sourcing / light audit trail**  
   - **Pro:** ricostruibilità e debug conflitti.  
   - **Contro:** ingombro storage, complessità, non risolve da solo la UX conflitto.  
   - **Compatibilità:** ortogonale; nessuna infrastruttura attiva nel codice analizzato per operational tables.  
   - **Costo:** alto.  
   - **Rischio:** medio.  
   - **Raccomandazione:** **no** come prossimo passo; **forse** audit mirato solo su transizioni critiche.

---

# 7. Strategia raccomandata

**Posizione:** la strategia principale per Tavò deve essere **(A) normalizzare la semantica delle API di update sulla prenotazione in patch esplicita**, **(B) introdurre precondizioni di scrittura (optimistic) su `updatedAt` o `version` solo dopo (A))**, e **(C) trattare `event_table_live` e `table_reservations` come due domini con regole di sincronizzazione documentate**, riducendo al minimo i **sync bidirezionali impliciti** senza consenso del client.

**Motivazione sul codice:**

- `updateLiveState` dimostra che il codebase **sa** fare patch corretta (`!== undefined` in `applyPayload`, `live-table.service.ts` circa righe 801–824).
- `updateReservation` oggi **contraddice** quel pattern (costanti `null`/`0`/JSON rigenerati per campi omessi) ed è la fonte più chiara di **lost update** verificabile.
- Il loop **PATCH live → `syncOperationalReservationFromVenueLive`** è una **seconda fonte di verità** che scrive sulla prenotazione senza concorrenza; va **regolato per policy prodotto** (quando è ammesso) e **allineato** al contratto del client (es. conferma esplicita “libera tavolo = annulla prenotazione?” già parzialmente implicito nel codice FREE→CANCELLED).

**Reservation domain:** obbligo di **merge esplicito**: solo i campi inviati nel body aggiornano la riga; opzionalmente `expectedUpdatedAt` obbligatorio per write da UI multi-client.

**Live table domain:** mantenere patch per chiave; aggiungere **stesso** modello di precondizione (`updatedAt` della riga live letta al load) su `PATCH live-tables`.

**Aggiornamenti composti:** vietare o serializzare sul server le combinazioni “modifica prenotazione + interpretazione live” nella stessa richiesta senza ordine definito; oggi l’ordine è **definito dal codice** (prima una tabella poi l’altra) ma **non** è esposto al client.

**Snapshot stantii:** finché (A) non è fatto, ogni client che non reinvia tutti i campi è **vulnerabile**; la documentazione API deve dichiarare il comportamento attuale oppure il codice va cambiato — **non** entrambi ambigui.

---

# 8. Piano di implementazione proposto (solo roadmap)

| Step | Obiettivo | File impattati (previsti) | Rischio | Dipendenze | Test richiesti | Rollback |
|------|-----------|---------------------------|---------|------------|--------------|----------|
| **Task 5.2** | Specifica OpenAPI/README per `PATCH` reservations: documentare comportamento attuale **o** congelare contratto “full replace” (scelta esplicita). | `docs/*`, eventuali commenti route | Basso | Nessuna | Test esistenti + checklist manuale | Revert doc |
| **Task 5.3** | Implementare **patch semantica** in `updateReservation` (solo campi presenti nel payload; pax/pax JSON coerenti con regole esplicite). | `reservations.service.ts`, `reservations/[id]/route.ts` (zod), `table-reservations.repo` (update parziale o merge in service) | **Alto** (breaking) | 5.2 decisione prodotto | Integration su update parziale; regression create/transition | Feature flag o versione API `v2` se necessario |
| **Task 5.4** | Aggiungere `If-Unmodified-Since` o body `expectedUpdatedAt` su `PATCH` reservations e live-tables (scelta unica). | Route + service + repo `WHERE updated_at = ?` | Medio | 5.3 stabile | Concorrenza simulata due richieste | Disabilitare guard se flag off |
| **Task 5.5** | Policy scritta su **syncOperationalReservationFromVenueLive**: quali transizioni reservation sono ammesse da mappa; eventuale conferma UI. | `docs/*`, `reservations.service.ts` | Medio | Accordo prodotto | E2E scenari mappa+lista | Revert singola funzione |
| **Task 5.6** | Metriche/log strutturati su conflitti 409 (senza cambiare merge). | Observability | Basso | 5.4 | Log assertion in test | — |

---

# 9. Gap aperti / informazioni mancanti

- **Deployment runtime:** se l’app gira su **più istanze** Node dietro load balancer, il comportamento SQLite vs Postgres in produzione **non è verificato** in questa analisi (solo schema e path codice).
- **Comportamento effettivo dei client web/mobile:** se le UI reinvi sempre tutti i campi su `updateReservation`, la severità del bug “omit → null” in produzione è **ridotta** ma **non verificata** dal solo backend.
- **Frequenza reale** di `PATCH` live vs `PATCH` reservation sullo stesso tavolo in operatività club: **non** misurabile dal codice.
- **Transazioni DB multi-tabella:** uso di transazioni esplicite per coppia reservation+live **non** trovato nei percorsi analizzati (solo pattern compensazione documentato altrove per create live_event).

---

# 10. Decisione finale

**Non implementare ancora** optimistic locking, `version` colonne o ETag **finché** non si è completata la **Task 5.2/5.3**: definizione e implementazione di una **semantica di update non distruttiva** per `updateReservation` (o una versione API nuova equivalente).  

**Si può procedere prima** su: **documentazione del contratto attuale** (5.2) e **allineamento del comportamento del backend al contratto dichiarato** (5.3), perché oggi il codice di `updateReservation` è la principale **evidenza** di incompatibilità con una sync multi-client sicura.

**Serve prima normalizzare le API patch** (almeno per il dominio prenotazioni) **prima** di introdurre qualsiasi strategia di lock ottimistico sulle stesse risorse.

---

*Analisi prodotta per Task 5.1. Nessun file runtime è stato modificato per generare questo documento.*
