# Specifica contrattuale — write path critici (prenotazioni / live / sync)

**Fonte di verità:** codice attuale (API route, service, repo, componenti UI che chiamano `fetch`). **Nessuna modifica runtime** introdotta da questo documento.

---

# 1. Executive summary

Oggi il contratto **HTTP** per `PATCH` prenotazioni è **ambiguo**: lo schema Zod accetta campi opzionali, ma `updateReservation` costruisce un **`UPDATE` completo** su `table_reservations` in cui **campi stringa omessi o `null` diventano `NULL` in DB**, **`pax` omesso diventa `0`**, e i JSON pax seguono regole distinte (`paxPaid` può essere **preservato dalla riga** se omesso; pagamenti/prezzi no). La UI React verificata invia in genere **payload “da form completo”**, quindi il rischio **lost-update per omissione** è soprattutto **contrattuale** (client esterni, bug futuri), non il caso felice quotidiano.

Il **`PATCH` live** è invece **patch per chiave**: solo i campi con `payload.* !== undefined` aggiornano `event_table_live` (ramo riga esistente). **Dopo un `PATCH` live con successo**, la route invoca `syncOperationalReservationFromVenueLive` **solo se il body include almeno un campo operativo** (ADR-LIVE-RES-SYNC-001, `livePatchRequestBodyTriggersReservationSync` in `src/lib/live-patch-sync-gate.ts`): le patch di **sola geometria** aggiornano la live ma **non** innescano il sync. Con trigger operativo, il sync può ancora portare a **CANCELLED** se `liveStatus === "FREE"` dopo il write e la macchina stati lo consente.

Prima di Task 5.3–5.5 vanno **formalizzate** le decisioni di dominio: **chi è autoritativo** tra live e reservation per guest/pax/note/pr; se **FREE implica sempre annullamento** della prenotazione operativa; se il **sync post-PATCH** deve restare **incondizionato** anche per sole modifiche mappa.

---

# 2. Ambito della specifica

| Livello | Elementi inclusi |
|--------|-------------------|
| **HTTP** | `POST /api/club/[clubSlug]/reservations` · `PATCH /api/club/[clubSlug]/reservations/[reservationId]` · `DELETE /api/club/[clubSlug]/reservations/[reservationId]` · `PATCH /api/club/[clubSlug]/live-tables/[venueTableId]` |
| **Service** | `createReservation` · `updateReservation` · `transitionReservationStatus` · `deleteReservation` · `syncOperationalReservationFromVenueLive` · `reconcileLiveForVenueTableInEvent` (`reservations.service.ts`) · `updateLiveState` · `reconcileLiveRowForReservation` · `setReservedFromReservation` (effetto collaterale da create) (`live-table.service.ts`) |
| **Repo** | `tableReservationsRepo.create` · `updateDetailsForTenant` · `updateStatusForTenant` · `deleteByIdAndTenantId` · `eventTableLiveWrites.update` · `upsertVenueLive` (implicit create su live) |
| **UI (caller `fetch` verificati)** | `UnifiedVenueTableModal.tsx` · `LiveTableEditPanel.tsx` · `LiveFloorplanView.tsx` · `EventTavoliSection.tsx` (POST create + DELETE; edit tramite modale unificata) |

Fuori ambito esplicito: letture GET, policy RBAC dettagliata, purge/repair documentati altrove.

---

# 3. Matrice dei write path

| Write path | Entry point | UI caller reale | Campi input (tipico) | Campi DB toccati | Tipo update | Side effects | Ambiguità |
|------------|-------------|-----------------|----------------------|------------------|-------------|--------------|-----------|
| **Crea prenotazione** | `POST …/reservations` → `createReservation` | `EventTavoliSection`, `UnifiedVenueTableModal`, `LiveTableEditPanel` | `venueTableId`, `guestName`, `pax`, `notes`, `prName`, `zone`, `eventId?`, breakdown pax se `pax>0` | Insert `table_reservations` | Insert | `setReservedFromReservation` → scrive/aggiorna `event_table_live` (stato RESERVED, people, guest, note, pr, payment summary) | Create non è PATCH; hold tavolo validato prima dell’insert |
| **Aggiorna dettagli prenotazione** | `PATCH …/reservations/[id]` (body dettagli) → `updateReservation` | `UnifiedVenueTableModal` (edit lista/mappa), rami walk-in con `reservationId`; `LiveTableEditPanel` (structural + reservation) | `venueTableId`, **`expectedUpdatedAt`** obbl.; resto come da form; breakdown assenti in JSON se `pax===0` (modale) o `[]` se walk-in/pannello | `table_reservations` **tutte** le colonne dettaglio nel `set` repo | Replace logico riga dettaglio | `reconcileLiveRowForReservation`; se cambio `venueTableId`, `reconcileLiveForVenueTableInEvent` sul tavolo vecchio | **Omissione ≠ merge**: vedi §4 |
| **Transizione stato prenotazione** | `PATCH …/reservations/[id]` body `{ status, expectedUpdatedAt }` → `transitionReservationStatus` | Stessi modali dopo save dettagli se stato lista cambiato; walk-in quando stato live ≠ stato prenotazione | `status` + token | `table_reservations.status`, `updatedAt` | Update stato | `reconcileLiveRowForReservation` (rollback stato se reconcile fallisce) | Due PATCH in sequenza dalla UI → finestra tra le richieste |
| **Elimina prenotazione** | `DELETE …/reservations/[id]` → `deleteReservation` | `EventTavoliSection`, `UnifiedVenueTableModal` | — | Delete riga | Delete | `reconcileLiveForVenueTableInEvent` sul `venueTableId` | — |
| **PATCH live — operativo completo** | `PATCH …/live-tables/[venueTableId]` → `updateLiveState` → **sync** se body operativo | `UnifiedVenueTableModal` (walk-in senza prenotazione), `LiveTableEditPanel` (ramo default non structural+res) | `eventId`, **`expectedUpdatedAt`** se riga live esiste, `liveStatus`, `peopleCount`, … | Solo chiavi `!== undefined` su `event_table_live` (riga esistente) | Patch per campo | `syncOperationalReservationFromVenueLive` se `eventId` risolto **e** gating operativo | Upsert se riga manca usa default diversi (vedi §5) |
| **PATCH live — solo payers** | Stesso endpoint | Walk-in/pannello dopo PATCH reservation (structural + `reservationId`) | `{ eventId, expectedUpdatedAt, payersCount }` | `payersCount` (+ `updatedAt`) tipicamente | Patch parziale | Sync + `reconcileLiveRowForReservation` da sync | Ordine: reservation PATCH poi live PATCH |
| **PATCH live — solo geometria** | Stesso endpoint | `LiveFloorplanView` (drag/rotate/seed) | `eventId`, **`expectedUpdatedAt`**, `mapCanvasX/Y/W/H`, `mapCanvasRotation` | Solo colonne mappa (+ `updatedAt`) | Patch parziale | **Nessun** sync verso reservation (ADR 5.5-b / `live-patch-sync-gate`) | **Non** imposta `liveStatus` |

---

# 4. Contratto attuale di `updateReservation`

**Task 5.3 — PATCH non distruttiva (implementato).**

**Routing API:** `PATCH …/reservations/[id]`. Se il body è `{ status, expectedUpdatedAt }`, passa da `transitionReservationStatus`. Il branch dettagli usa `updateReservation` (vedi route).

**Task 5.4 — `expectedUpdatedAt` (obbligatorio sui PATCH reservation):** stringa non vuota che deve coincidere con `table_reservations.updated_at` al momento della write. Mismatch → errore strutturato **`RESERVATION_STALE_WRITE`** con `currentUpdatedAt`; token assente o solo spazi → **`RESERVATION_EXPECTED_UPDATED_AT_REQUIRED`**. Non è atomicità transazionale cross-processo: due writer possono ancora intercalare tra lettura e write.

**Semantica:** la route costruisce `detailKeys` con `Object.prototype.hasOwnProperty.call` sul body JSON per: `guestName`, `pax`, `notes`, `prName`, `zone`, `paxPaymentMethods`, `paxPrices`, `paxPaid`. Solo quelle chiavi **presenti** nel JSON attivano l’aggiornamento del relativo campo. **`venueTableId`** è obbligatorio nello schema e viene **sempre** applicato (cambio tavolo / conferma tavolo).

**Payload atteso dalla UI reale**

- **Obbligatorio:** `venueTableId`, **`expectedUpdatedAt`** (allineato alla riga letta).
- **Opzionali nello schema:** come prima; la UI che invia il form completo include tutte le chiavi pertinenti → comportamento equivalente al vecchio “replace” sui campi inviati.
- **`UnifiedVenueTableModal` (edit):** con `pax === 0` omette i tre array dal JSON → quei campi **non** sono in `detailKeys` → i JSON esistenti restano invariati se non si tocca `pax`.

**Campo omesso (chiave assente nel JSON)**

- Il valore sul DB **non cambia** per quel campo.

**Campo presente con `null`**

- **Stringhe** (`guestName`, `notes`, `prName`, `zone`): dopo trim, stringa vuota o `null` → **`NULL` in DB**.
- **`paxPaymentMethods` / `paxPrices` / `paxPaid` con chiave presente e valore `null`:** `normalizePax*Json` tratta `null` come input “default” per l’`effectivePax` corrente (contanti / 0 / false per slot) quando `effectivePax > 0`.

**Campo presente con `0` o array**

- **`pax: 0`:** `effectivePax = 0` → i tre JSON pax diventano **`null`**.
- **Array con chiave presente:** validati da `normalizePax*Json` (lunghezza = `effectivePax` quando `effectivePax > 0`). Un array **vuoto** con `pax > 0` è **400** (lunghezza non valida). Questo distingue **`[]` esplicito** da **chiave assente**.

**`pax` e JSON correlati**

- **`pax` omesso:** `effectivePax` resta quello della riga; i tre JSON **non** vengono ricalcolati se le relative chiavi sono omesse.
- **`pax` presente** senza `paxPaymentMethods` / `paxPrices` / `paxPaid`: i JSON vengono **ridimensionati** dalla riga esistente (trim/pad: contanti, 0€, false per i nuovi indici), non rigenerati da zero ignorando lo storico.
- **Solo** `paxPrices` (o solo uno dei breakdown) **presente:** si aggiorna solo quel JSON; gli altri restano invariati se le loro chiavi sono omesse.

**Persistenza**

- `updateDetailsForTenant` riceve comunque l’oggetto completo **dopo merge** in memoria (valori finali per ogni colonna dettaglio).

**Limiti noti**

- **`updatedAt`** aggiornato a ogni PATCH dettagli riuscito; **nessun** optimistic lock / `If-Match`.

---

# 5. Contratto attuale di `PATCH live table`

**Schema Zod (`route.ts`):** campi opzionali; `eventId` opzionale/nullable (risoluzione evento attivo se assente lato service). **`expectedUpdatedAt`:** obbligatorio lato service quando esiste già la riga `event_table_live` per `(evento, tavolo)`; mismatch → **`LIVE_TABLE_STALE_WRITE`** con `currentUpdatedAt`; assente → **`LIVE_TABLE_EXPECTED_UPDATED_AT_REQUIRED`**. Con riga assente (upsert implicito o percorsi equivalenti) il token non è richiesto.

**Cosa invia la UI**

| Scenario | Componente | Body tipico |
|----------|------------|-------------|
| Stato sala / ospiti | `UnifiedVenueTableModal`, `LiveTableEditPanel` | `expectedUpdatedAt`, `liveStatus`, `peopleCount`, `payersCount`, `paymentSummary`, `prName`, `notes`, `guestName`, `eventId` |
| Dopo aggiornamento prenotazione walk-in | Stessi | `{ eventId, expectedUpdatedAt, payersCount }` |
| Solo mappa | `LiveFloorplanView` | `eventId`, `expectedUpdatedAt`, `mapCanvas*` |

**Geometria vs stato operativo**

- **Geometria:** nessun `liveStatus` nel body → stato live **invariato** dal PATCH (solo mappa).
- **Operativo:** può cambiare `liveStatus`, conteggi, testi; è il percorso che può portare la riga live a **FREE** e quindi innescare il ramo sync §6.

**Cosa tocca `updateLiveState` (riga esistente)**

- `applyPayload` (`live-table.service.ts`): aggiorna **solo** proprietà con `!== undefined` (inclusi `mapCanvas*` che possono essere impostati a `null` se inviati esplicitamente).

**Quando scatta il sync**

- `live-tables/[venueTableId]/route.ts`: solo se **`updateLiveState` ha avuto successo** (`result.ok`), se `evId` è valorizzato **e** `livePatchRequestBodyTriggersReservationSync(body)` → **`syncOperationalReservationFromVenueLive`** (await). Un conflitto ottimistico (`result.ok === false`) **non** esegue il sync.

**Puro drag / geometry patch**

- `event_table_live`: cambiano solo coordinate/rotazione (+ `updatedAt` ad ogni write applicata).
- **`liveStatus` non muta** da questo body → **nessun** FREE→CANCELLED indotto dal solo drag.
- **Sync:** con il gating attuale (ADR / `live-patch-sync-gate`) il body **solo geometria** **non** innesca `syncOperationalReservationFromVenueLive`.

**Ambiguità**

- Se **non** esiste riga live e il body tocca **solo** geometria (tavolo strutturale): `updateLiveState` può rispondere **`LIVE_ROW_MISSING`** (non upsert implicito da sola geometria).
- Ramo **upsert** (tavolo `live_event` senza riga): `liveStatus` default **`FREE`** se omesso nel payload — rilevante solo per percorsi che creano riga, non per PATCH tipico da UI mappa su riga già esistente.

---

# 6. Contratto attuale di `syncOperationalReservationFromVenueLive`

**Trigger reali**

- **Unico call site HTTP:** `PATCH …/live-tables/[venueTableId]` dopo `updateLiveState` OK, con `eventId` risolto.

**Precondizioni**

- Riga `event_table_live` per `(eventId, venueTableId)` esistente e `tenantId` coerente.
- Esiste almeno una prenotazione per quel tavolo/evento/tenant con **hold operativo** (`venueTableIdHeldByOperationalReservation` su riga arricchita); altrimenti **no-op**.

**Campi `table_reservations` modificabili**

- Sempre (ramo non-FREE dopo eventuale transizione): `guestName`, `pax` (da `peopleCount`), `notes`, `prName` da **live**; `zone`, `paxPaymentJson`, `paxPricesJson`, `paxPaidJson` dalla **prenotazione corrente** (`current`); `venueTableId` invariato nel `set`; `updatedAt` nuovo.

**Alterazione stato prenotazione**

- **`live.liveStatus === "FREE"`:** se prenotazione non già `CANCELLED` e transizione ammessa → **`CANCELLED`**; poi `reconcileLiveRowForReservation` sulla prenotazione aggiornata.
- **`live.liveStatus === "ACTIVE"`** e prenotazione **`RESERVED`:** se transizione a **`SEATED`** ammessa → aggiorna stato; poi prosegue con allineamento dettagli.

**FREE → CANCELLED: quando avviene davvero**

- Solo se **dopo** il PATCH la riga live letta da DB ha **`liveStatus === "FREE"`**. La UI che imposta esplicitamente **Libero** nei modali/pannello invia `liveStatus: "FREE"`. **Il solo PATCH geometria non imposta FREE.**

**Seconda source of truth operativa?**

- **Sì, per design implicito:** per guest/pax/note/pr la **live** è fonte al momento del sync; la prenotazione resta fonte per **zona** e **breakdown pagamenti** in quel blocco. Poi `reconcileLiveRowForReservation` può riallineare la live dalla prenotazione — il sistema **oscilla** intenzionalmente tra i due layer nella stessa richiesta.

**Rischi e ambiguità**

- Sync **incondizionato** dopo ogni PATCH live → write amplification e bump `updatedAt` su prenotazione anche per drag.
- Concorrenza: due client (lista + mappa) possono intercalare PATCH reservation e PATCH live+sync senza guard.

---

# 7. Decisioni di dominio da formalizzare

1. **La live può modificare la prenotazione?** Oggi **sì**, tramite sync: fino a **CANCELLED**, **SEATED** (condizionato), e **overwrite** di guest/pax/note/pr.
2. **`FREE` deve implicare `CANCELLED` sempre?** Oggi **sì** se transizione macchina stati lo consente e non è già cancellata; va deciso se è **sempre** desiderato in prodotto (eccezioni: tavolo libero ma prenotazione da mantenere?).
3. **Geometria live deve avere side-effect di sync sulla prenotazione?** Oggi **sì** (se c’è prenotazione operativa); va deciso se accettabile o se il sync deve essere **condizionale** (es. solo se cambiano campi “operativi”).
4. **Proprietà di dominio:** definire canonicamente: **guest/pax/note/pr** “in sala” vs “in lista”; oggi coesistono **live** e **table_reservations** con allineamenti bidirezionali in punti diversi.
5. **Ruoli:** `RESERVATION_CREATE_ROLES` vs `LIVE_TABLE_EDIT_ROLES` possono agire su entità correlate senza policy esplicita di precedenza.
6. **Due PATCH sequenziali** (dettagli + stato) dalla stessa modale: va accettato come contratto UI ufficiale o unificare in un’unica mutazione server-side.

---

# 8. Contratto raccomandato target

*Solo target; non implementato.*

### Update reservation

- **Semantica raccomandata:** **PATCH semantico / merge esplicito**: campi **omessi** non modificano la colonna; `null` esplicito = clear; oppure header **`If-Match: updatedAt`** (o version) per rifiutare stale.
- **Side effects ammessi:** reconcile live dopo coerenza dominio (stesso ordine transazionale ove possibile).
- **Side effects vietati:** overwrite silenziosa di campi non presenti nel payload.
- **Compatibilità:** breaking per client che oggi dipendono dall’azzeramento per omissione; **non breaking** per la UI che già invia il form completo se si mantiene comportamento “campo presente = replace campo”.

### PATCH live

- **Semantica raccomandata:** mantenere **patch per chiave**; documentare che **`undefined` = non toccare**, `null` = clear dove ammesso.
- **Side effects ammessi:** sync **solo** quando il body tocca campi definiti “operativi” **oppure** quando `liveStatus` cambia; oppure sync esplicito con flag (discussione prodotto).
- **Side effects vietati:** sync che annulla prenotazioni su eventi non voluti (FREE accidentale).
- **Compatibilità:** restrizione sync può cambiare comportamento osservabile rispetto a oggi (geometria senza sync).

### Sync live → reservation

- **Semantica raccomandata:** policy scritta: **matrice** (stato live × stato prenotazione) con effetti ammessi; eventuale **idempotenza** dichiarata; **no-op** se solo `mapCanvas*` mutati.
- **Side effects ammessi:** allineamento campi secondo policy; metriche/logging.
- **Side effects vietati:** CANCELLED senza azione utente esplicita se il prodotto non lo vuole.
- **Compatibilità:** ridurre sync può lasciare `updatedAt` prenotazione fermo dopo drag — valutare se accettabile per Task 5.4.

---

# 9. Impatti su future task

- **Task 5.3 (patch non distruttiva):** questa spec fissa **quali campi** devono diventare opzionali a livello semantico e **l’eccezione attuale `paxPaid`**, così il refactor non è interpretativo.
- **Task 5.4 (optimistic guard):** chiarisce che **`updatedAt` oggi viene aggiornato anche da sync post-geometria** — i guard devono considerare **tutte** le fonti di write o spostare sync (policy 5.5).
- **Task 5.5 (policy live→reservation):** la matrice §3 e §6 fornisce lo **stato attuale** da sostituire con **regole esplicite**; senza questo documento si rischia di “fixare” un solo endpoint ignorando sync.

---

# 10. Decisione finale

**Implementare subito dopo questa spec (ordine logico):**

1. **Policy / gating del sync** (contenuto di Task 5.5) **documentata e approvata** — anche solo come ADR breve — perché incide su cosa 5.3 e 5.4 devono preservare.
2. **Task 5.3** — merge semantico o equivalente, con test contract sul payload **minimo** vs **completo**.

**Non implementare ancora** finché la policy non è chiara:

- Guard ottimistici **globali** (5.4) senza aver deciso se **`updatedAt` prenotazione** dopo sync geometria è rumore accettabile o va eliminato a monte.

---

*Task 5.2: documentazione contrattuale completata. Nessuna modifica runtime al repository per questo deliverable.*
