# Multi-client sync — audit critico del report Task 5.1 (Task 5.1-bis)

**Ambito:** confronto tra `docs/multi-client-sync-strategy-analysis.md` e verifica sul codice (API, service, repo, **UI React**). **Nessuna implementazione** eseguita per questo documento.

---

# 1. Executive verdict

**Parzialmente affidabile**, con **priorità e severità da ricalibrare** alla luce della UI attuale.

**Perché:** le letture di **service/repo** nel report precedente sono in gran parte **corrette** (semantica `updateReservation`, patch in `updateLiveState`, assenza di conditional write su `updatedAt`). Il report **sottostima** però il grado in cui la **UI oggi invia payload “completi”** per il flusso modale principale, e **mescola** senza separare nettamente (i) rischi **sempre veri sul contratto API**, (ii) rischi **operativi con la UI shipping**, (iii) **effetti collaterali** (es. sync dopo ogni PATCH live). Alcune narrative (es. FREE→CANCELLED “dopo PATCH mappa”) vanno **ristrette** al caso in cui il body includa davvero `liveStatus: FREE` o equivalente flusso.

---

# 2. Conclusioni confermate

1. **`updateReservation`** (`reservations.service.ts`, `table-reservations.repo.ts` `updateDetailsForTenant`) costruisce un **oggetto `set` unico** con tutti i campi; per stringhe usa `payload.field?.trim() || null` → **`undefined` nel payload TypeScript diventa `null` in DB** per quel campo (non “lascia invariato”).
2. **`normalizePaxPaymentJson` / `normalizePaxPricesJson`** con `raw === undefined` **rigenerano** array (default contanti / zeri) quando `pax > 0` — verificato in `reservations.service.ts`.
3. **`updateLiveState`** → `applyPayload` aggiorna **solo chiavi con `payload.* !== undefined`** — patch reale sulla riga esistente (`live-table.service.ts`).
4. **`syncOperationalReservationFromVenueLive`** è invocato **solo** da `src/app/api/club/[clubSlug]/live-tables/[venueTableId]/route.ts` dopo **ogni** `PATCH` live con successo (righe 115–119).
5. **`updatedAt`** su `table_reservations` / `event_table_live` è **scritto** ma **non** usato in `WHERE` per concorrenza — verificato (nessun grep di confronto client/server nel flusso update).
6. **Nessuna colonna `version`** su `table_reservations` / `event_table_live` in `schema.ts` — confermato.
7. **`upsertVenueLive`** su riga esistente aggiorna **sempre** i campi “core” passati nel body dell’upsert; i `mapCanvas*` sono condizionali (`event-table-live-writes.internal.ts`).

---

# 3. Conclusioni da ridimensionare o correggere

1. **Lost update da “PATCH parziale” sulla prenotazione:** il report implica un rischio **alto in generale**. Per le schermate analizzate, la **UnifiedVenueTableModal** e **LiveTableEditPanel** inviano su **update** un **insieme fisso di campi** (venue, guest, pax, notes, pr, zone + pax arrays quando `pax > 0`, o omessi via `JSON.stringify` quando `pax === 0`). Il caso **“omesso = null”** è **reale sul contratto API** ma **non riprodotto** dal flusso modale standard quando l’utente salva il form completo. **Ricalibrazione:** rischio **teorico/alto per client non conformi**; **realistico e frequente** solo se esistono altri caller o payload manuali (non trovati in `src/` oltre i componenti citati).
2. **“PATCH mappa → CANCELLED prenotazione”:** `syncOperationalReservationFromVenueLive` esegue FREE→CANCELLED solo se **`live.liveStatus === "FREE"`** (`reservations.service.ts`). **`LiveFloorplanView`** invia PATCH con **solo** `mapCanvas*` + `eventId` (nessun `liveStatus`) — quindi **non** attiva quel ramo. Il percorso CANCELLED è **realistico** quando l’operatore imposta **Libero** in **UnifiedVenueTableModal** / **LiveTableEditPanel** (body con `liveStatus: "FREE"`). **Correzione:** non attribuire FREE→CANCELLED al **solo** drag mappa.
3. **Severità “alto” sul sync dopo ogni PATCH:** dopo PATCH **solo geometria**, il sync **riscrive** comunque la prenotazione operativa con valori letti dalla live (guest, pax, notes, pr da live; zone + JSON pax da reservation corrente). Se la live **non** è cambiata nei campi copiati, l’effetto è sostanzialmente **idempotente sul dato logico**, ma **`updatedAt` della prenotazione avanza** — rilevante per un futuro optimistic lock. Questo è più **amplificazione di scrittura / coupling** che **lost update** da geometria da sola.
4. **“Sistema non pronto a sync multi-client robusta”:** resta **valido** come obiettivo architetturale; va **contestualizzato** che **SQLite + singolo processo** (tipico dev) **serializza** le richieste; il problema **multi-client** emerge con **più tab/browser** o **deploy multi-istanza** (quest’ultimo **non verificato** nel repo).

---

# 4. Verifica uso reale dalla UI

| Write path | Componenti / schermate | Payload | Completo vs parziale | Rischio operativo |
|------------|------------------------|---------|----------------------|-------------------|
| **PATCH reservation (dettagli)** | `UnifiedVenueTableModal` (da `EventTavoliSection` “Modifica”, da mappa); `LiveTableEditPanel` (pannello live) | Oggetto con `venueTableId`, `guestName`, `pax`, `notes`, `prName`, `zone`; se `pax > 0` include `paxPaymentMethods`, `paxPrices`, `paxPaid` (o `[]` nel walk-in con prenotazione esistente) | **Quasi sempre “completo” rispetto al form**; chiavi `undefined` omesse da `JSON.stringify` (es. breakdown se `pax === 0`) | **Realistico raro** lost update tra due modali sulla stessa prenotazione con salvataggi interleaved; **non** il caso “campo omesso perché non in form” nella stessa sessione |
| **PATCH reservation (solo status)** | Stessi modali | `{ status }` | Parziale ma branch dedicato (`transitionReservationStatus`) | **Realistico** cambio stato; conflitto con altro client su stessa riga senza guard |
| **POST reservation** | `EventTavoliSection`, modali | Body create con stessi pattern pax | N/A | Basso per concorrenza lost-update (nuova riga); hold tavolo gestito server |
| **PATCH live-tables (pannello / modale walk-in)** | `UnifiedVenueTableModal`, `LiveTableEditPanel` | Spesso `liveStatus`, `peopleCount`, `paymentSummary`, `guestName`, … oppure solo `payersCount` dopo PATCH reservation | **Misto** | **Realistico** interleaving con PATCH reservation nello stesso flusso UI (sequenza orchestrata: reservation poi live o viceversa in base al ramo) |
| **PATCH live-tables (solo mappa)** | `LiveFloorplanView` (drag/rotate/seed posizione) | Solo `eventId` + `mapCanvas*` | **Parziale voluto** | **Non** innesca FREE→CANCELLED; **sì** chiama `syncOperationalReservationFromVenueLive` (write reservation ricorrente) |
| **DELETE reservation** | Modali, lista | — | — | **Realistico** race con edit concorrente |

**Flow serata live:** `SerataLiveMap` / pagina serata caricano GET live + reservations; le mutazioni passano dai componenti sopra.

---

# 5. Analisi approfondita di `updateReservation`

**Payload dai client verificati**

- **UnifiedVenueTableModal** (righe ~315–325): costruzione esplicita; breakdown omesso solo quando `paxNumForForm` non è > 0 (allora `undefined` → assente nel JSON).
- **LiveTableEditPanel** (righe ~375–385): analogo; con prenotazione esistente usa `[]` per breakdown se `paxNum` non > 0 (diverso dalla modale — ma con pax 0 la normalizzazione server usa comunque regole `pax <= 0`).

**Normalizzazioni server (già nel report):** `pax` default 0; JSON pax da `undefined` → default o parse da riga per `paxPaid` se `payload.paxPaid === undefined`.

**Lost update attivabile dalla UI attuale?**

- **Due operatori** su **due browser** sulla **stessa** prenotazione, salvataggi in ordine incrociato: **sì**, ultimo `updateReservation` vince (**realistico ma raro** in operatività reale).
- **Un solo operatore**, un solo modale, salva una volta: **no** lost update da campi omessi — il form **reinvia** i valori correnti.

**PATCH semantica rigorosa: breaking?**

- **Sì, potenzialmente breaking** per **qualsiasi client** che oggi si affida (anche involontariamente) al comportamento “reinvio solo `venueTableId` e azzera il resto” — non è la UI verificata, ma è il **contratto HTTP effettivo del backend**.
- Per la **UI attuale**, passare a merge esplicito è **probabilmente non-breaking** se il body resta lo stesso; il beneficio è per **API future / bug client**.

---

# 6. Analisi approfondita di `syncOperationalReservationFromVenueLive`

**Call site reali:** **unico** — `live-tables/[venueTableId]/route.ts` dopo `updateLiveState` OK.

**Campi / tabelle toccati**

- Lettura `event_table_live` + lista `table_reservations` per `(tenant, event, venue)`.
- Scrittura: `updateStatusForTenant` (CANCELLED o percorso SEATED); `updateDetailsForTenant` con `guestName`, `pax` ← `peopleCount`, `notes`, `prName` da live, `zone` e JSON pax da `current` reservation (`reservations.service.ts` ~756–771).
- Possibile `reconcileLiveRowForReservation` dopo aggiornamento stato.

**Condizioni di scrittura**

- Early return se nessuna prenotazione operativa per quel tavolo.
- Ramo FREE→CANCELLED con guard su transizione ammessa.
- Ramo default: allinea dettagli prenotazione ai valori live + reconcile.

**Seconda source of truth?**

- **Sì, architetturalmente:** la live è fonte per nome/pax/note/pr nel sync; la prenotazione resta fonte per zone e JSON pagamenti in quel blocco. Il prodotto **intende** allineamento dopo edit da mappa/pannello — non è un bug accidentale, ma **comportamento da documentare e da sottoporre a policy** (cosa succede con due client).

**Severità reale**

- **FREE esplicito da UI:** **alta** (annullamento prenotazione).
- **Solo geometria:** **bassa** per perdita dati funzionali; **media** per side-effect (write ripetute, `updatedAt`, accoppiamento API).

---

# 7. Rischi mancanti nel report precedente

1. **Write amplification:** ogni PATCH live riuscita → **sempre** `syncOperationalReservationFromVenueLive`, inclusi PATCH **solo mappa** — aumenta carico e aggiorna `updatedAt` prenotazione senza cambiamento funzionale apparente.
2. **Doppio round-trip UI** (reservation PATCH + live PATCH) nei rami structural con `reservationId` — finestra di inconsistenza letta da terzo client **tra** le due richieste (**realistico raro**).
3. **Optimistic UI locale** in `LiveFloorplanView` (rotazione) con rollback su errore — rischio **divergenza temporanea** UI vs server; non persiste se refresh.
4. **Ruoli diversi:** PATCH live consente **cassa** (`LIVE_TABLE_EDIT_ROLES`); PATCH reservation **owner/manager** (`RESERVATION_CREATE_ROLES`). Due ruoli diversi possono mutare entità correlate **senza** coordinamento — non discusso nel primo report.
5. **Deploy multi-istanza / DB non SQLite:** assunzione di serializzazione **non** dimostrata dal codice.

---

# 8. Ordine corretto della roadmap

**Valutazione dell’ordine 5.2 → 5.3 → 5.4 → 5.5 → 5.6**

- **5.2 prima di tutto:** **confermato**. Senza contratto scritto, ogni cambio semantico è interpretabile come regressione.
- **5.5 (policy live→reservation) vs 5.3:** il primo report metteva 5.5 dopo 5.4. **Ricalcolo:** la policy **“quando il sync può cancellare / sedere / sovrascrivere”** è **preponderante sul prodotto** e **non dipende** dalla patch semantica su reservation. **Raccomandazione:** integrare in **5.2** (o **5.2bis immediato**) un **capitolo “Sync post-PATCH live”** (matrice UI × effetti su `table_reservations`), oppure eseguire **5.5 subito dopo 5.2** e **prima** di 5.3 se il team vuole congelare regole business prima del refactor merge.
- **5.3 (patch non distruttiva)** resta **prima di 5.4** (guard ottimistici): altrimenti i client inviano ancora payload ambigui e i 409 saranno rumorosi o ingiusti.
- **5.6 (osservabilità)** può anticipare 5.4 in **ambiente staging** (log conflitti) con **basso rischio**.

**Ordine rivisto proposto:** **5.2** (include o immedesima doc sync) → **5.5** (policy formale, se non assorbita in 5.2) → **5.3** → **5.4** → **5.6** (parzialmente parallelizzabile a 5.3).

---

# 9. Decisione finale operativa

**Procedere subito con Task 5.2**, **estendendo** il deliverable a: (1) contratto **documentato** di `PATCH` reservations (comportamento attuale byte-per-byte su campi omessi), (2) **tabella effetti** di `syncOperationalReservationFromVenueLive` per tipo di body `PATCH` live (solo mappa vs stato FREE vs full).

**Non** bloccare tutto sulla “source of truth” finché non si chiarisce: la codebase **già** definisce comportamenti (live vs reservation); il gap è **documentazione + governance**, non assenza di implementazione.

**Mini-audit aggiuntivo mirato:** necessario **solo** se si introduce un **nuovo client** (mobile, integrazione esterna) senza riusare i componenti React verificati — allora andrebbe ristretto il contratto API con test contract.

---

# 10. Appendice evidenze

**Report precedente**

- `docs/multi-client-sync-strategy-analysis.md`

**API / service / repo**

- `src/app/api/club/[clubSlug]/reservations/[reservationId]/route.ts`
- `src/app/api/club/[clubSlug]/live-tables/[venueTableId]/route.ts`
- `src/services/reservations.service.ts` (`updateReservation`, `syncOperationalReservationFromVenueLive`, normalizzazioni pax)
- `src/services/live-table.service.ts` (`updateLiveState`, `applyPayload`)
- `src/repos/table-reservations.repo.ts`
- `src/repos/event-table-live-writes.internal.ts` (`upsertVenueLive`)
- `src/db/schema.ts` (`table_reservations`, `event_table_live`)

**UI**

- `src/components/floor-plan/UnifiedVenueTableModal.tsx`
- `src/components/floor-plan/LiveTableEditPanel.tsx`
- `src/components/floor-plan/LiveFloorplanView.tsx`
- `src/app/app/club/[clubSlug]/serate/[eventId]/EventTavoliSection.tsx`
- `src/app/app/club/[clubSlug]/serate/[eventId]/SerataLiveMap.tsx` (fetch GET)

**Ricerca**

- `grep syncOperationalReservationFromVenueLive`, `grep` PATCH `/live-tables`, `/reservations` in `src/`

---

*Task 5.1-bis: audit critico completato. Nessun file runtime modificato; aggiunto solo questo documento.*
