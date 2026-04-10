# ADR: Policy sync `live` → `table_reservations` (`syncOperationalReservationFromVenueLive`)

**ID:** ADR-LIVE-RES-SYNC-001  
**Data:** 2026-04-09  
**Ambito:** Tavò — serata live, prenotazioni operative, multi-client.

---

# 1. Status

`Accepted` (implementazione parziale Task **5.5-b**)

Il **gating** sulla route `PATCH …/live-tables/[venueTableId]` è implementato: `syncOperationalReservationFromVenueLive` parte solo se il body JSON contiene almeno una chiave operativa elencata in §3.1 (`src/lib/live-patch-sync-gate.ts`). Ulteriori rifiniture (es. no-op se diff vuoto su `table_reservations`) restano opzionali per task successivi.

---

# 2. Context

Il sistema mantiene **due aggregati** per lo stesso tavolo in serata: `event_table_live` (stato in sala, geometria mappa, conteggi operativi) e `table_reservations` (prenotazione operativa con breakdown pagamenti e zona). Oggi, dopo **ogni** `PATCH` live riuscito, la route API invoca **`syncOperationalReservationFromVenueLive`**, che può:

- aggiornare **dettagli** prenotazione da campi live (guest, pax, note, PR);
- cambiare **stato** prenotazione (`FREE` → `CANCELLED`, `ACTIVE`+`RESERVED` → `SEATED` in condizioni definite);
- invocare **`reconcileLiveRowForReservation`**, riallineando di nuovo la live dalla prenotazione.

Le **patch di sola geometria** (`mapCanvas*`) non cambiano `liveStatus`, ma **scatenano comunque** il sync: spesso i valori copiati sono identici, restano però **scritture** su `table_reservations` e un **bump di `updatedAt`**. Questo genera **rumore** per future guard ottimistiche, **finestre di inconsistenza** tra client e **ambiguità di source of truth** (chi è autoritativo su cosa). Senza policy esplicita, Task 5.3–5.4 rischiano di cementare comportamenti casuali o di introdurre 409 ingestibili.

---

# 3. Decision

La funzione **`syncOperationalReservationFromVenueLive`** (o equivalente futuro) **non** è un effetto collaterale universale del `PATCH` live. È un **allineamento controllato** da invocare **solo** quando il client ha mutato la **superficie operativa** del tavolo in sala, non quando ha mutato **solo** la rappresentazione grafica sulla mappa.

Di seguito le regole **obbligatorie** per l’implementazione target.

## 3.1 Trigger consentiti del sync

Il sync **deve** poter essere schedulato **solo** se il `PATCH` live include almeno una modifica su **uno o più** dei seguenti campi logici (intesi come “presenti nel body con valore da applicare”, coerente con la semantica patch attuale di `updateLiveState`):

| Campo / gruppo | Motivazione |
|----------------|-------------|
| `liveStatus` | Cambia il significato operativo del tavolo (libero / riservato / attivo). |
| `peopleCount` | Conteggio ospiti operativo legato alla prenotazione (`pax` lato reservation). |
| `payersCount` | Superficie cassa / incassi legata al tavolo; richiede coerenza con dominio prenotazione in flussi walk-in. |
| `guestName`, `notes`, `prName` | Testo operativo editato da sala/pannello. |
| `paymentSummary` | Riepilogo testuale lato live legato all’operatività di cassa. |

**Nota:** `eventId` da solo **non** basta; serve almeno un campo dell’elenco sopra con effetto di update (non solo risoluzione contesto).

## 3.2 Trigger vietati del sync

Il sync **non deve** essere invocato quando il `PATCH` live tocca **unicamente** (o equivalentemente solo) la **geometria mappa**:

- `mapCanvasX`, `mapCanvasY`, `mapCanvasW`, `mapCanvasH`, `mapCanvasRotation`

senza alcun campo dell’elenco **3.1** presente nel body con semantica di aggiornamento.

**Esplicitamente vietato** usare il sync come effetto di:

- **patch di sola geometria** (drag, rotate, seed posizione);
- **patch “solo visuali”** se in futuro esistono campi puramente presentazionali sulla stessa route, analoghi alla geometria (policy: stesso trattamento della geometria);
- qualsiasi combinazione che **non** includa almeno un trigger **3.1**.

Motivazione: la mappa non esprime **intento di dominio** su breakdown pagamenti, zona o lifecycle prenotazione; il sync solo introduce **write amplification** e **conflitti fantasma** su `updatedAt` senza valore di prodotto.

## 3.3 Campi reservation aggiornabili dal sync

Quando il sync **è** consentito, può aggiornare **solo**:

| Campo `table_reservations` | Origine logica |
|----------------------------|----------------|
| `status` | Solo tramite transizioni già previste dalla macchina stati: verso `CANCELLED` nel ramo `FREE` (vedi **3.5**), verso `SEATED` nel ramo `ACTIVE` con prenotazione `RESERVED` se la transizione è ammessa. |
| `guestName` | Da `event_table_live.guestName`. |
| `pax` | Da `event_table_live.peopleCount` (clamp ≥ 0). |
| `notes` | Da `event_table_live.notes`. |
| `prName` | Da `event_table_live.prName`. |
| `updatedAt` | Aggiornamento tecnico conseguente a una scrittura effettiva sui campi sopra (nessun bump se il sync è **no-op** perché valori già uguali — vedi implementazione 5.5-b). |

`venueTableId` nel `set` resta l’identificatore del tavolo già in contesto; **non** costituisce riassegnazione tramite sync.

## 3.4 Campi reservation vietati al sync

Il sync **non deve mai** modificare direttamente:

- `zone`
- `paxPaymentJson`, `paxPricesJson`, `paxPaidJson`
- `id`, `tenantId`, `eventId`, `createdAt`
- `venueTableId` **per effetto di riassegnazione** (solo eco del tavolo corrente del flusso; nessun “sposta prenotazione” via sync)

Motivazione: zona e breakdown pagamenti sono **contratto lista / cassa / report** ancorato al dominio **prenotazione**; mutarli da una PATCH live sarebbe **implicito** e non auditabile. Restano aggiornabili solo da **`updateReservation`** e percorsi espliciti prenotazione.

## 3.5 Regola su `FREE`

**Decisione:** `liveStatus === "FREE"` **non** implica da solo una regola di prodotto assoluta; implica **`CANCELLED` sulla prenotazione operativa solo se** valgono **tutte** le condizioni seguenti:

1. Il sync è stato **ammesso** perché il `PATCH` rientra nei trigger **3.1** (quindi **non** una patch di sola geometria o puramente visuale).
2. Esiste una prenotazione **operativa** per quel `(tenant, event, venue)` che partecipa alla logica di hold.
3. La macchina stati **`isReservationStatusTransitionAllowed(stato_corrente, "CANCELLED")`** è **vera**.
4. La prenotazione non è già `CANCELLED`.

**Motivazione:** annullare una prenotazione è un **atto di dominio forte**. Deve essere legato a un’**azione operativa esplicita** in sala (impostare il tavolo libero), non a rumore tecnico (mappa, bootstrap, race). Rifiutiamo la regola ingenua “ogni volta che la riga live è FREE in lettura → cancella”, che confonde **stato osservato** e **intento mutazione**.

## 3.6 Source of truth per dominio

| Dominio | Autorità canonica | Contenuto tipico |
|---------|-------------------|------------------|
| **Reservation** | `table_reservations` | `zone`, JSON pagamenti/prezzi/pagato, `eventId`, `venueTableId`, `status` come record contrattuale, `guestName` come audit lista (può coincidere con sala dopo allineamenti). |
| **Live** | `event_table_live` | `liveStatus`, `peopleCount`, `payersCount`, `paymentSummary`, geometria mappa, rappresentazione **operativa in tempo reale** di guest/note/PR **in sala**. |
| **Condivisi / operativi** | **Live in scrittura** durante PATCH operative ammesse; **reservation** dopo sync per i soli campi **3.3** | Guest, pax, note, PR come “cosa vede/imposta l’operatore in sala” devono poter propagare alla prenotazione **solo** quando il sync è triggerato secondo **3.1**–**3.2**. |

Principio guida: **la prenotazione è il record d’impegno e pagamento**; **la live è il cruscotto sala**. Il sync è un **ponte unidirezionale consentito** (live → reservation) su un sottoinsieme ristretto, non l’assimilazione dei due modelli.

---

# 4. Consequences

**Positive**

- `updatedAt` su prenotazione smette di oscillare a ogni drag: **5.4** (guard ottimistiche) diventa **realistico**.
- Chiarezza per **5.3**: merge su reservation non compete con sync “fantasma” su ogni frame salvato.
- Comportamento **prevedibile** per multi-client: meno sovrascritture da operazioni mappa innocue.

**Negative**

- **Task 5.5-b** deve introdurre **classificazione del body** (operativo vs solo geometria) nella route o nello strato sottostante; piccolo rischio di regressione se la classificazione è incompleta.
- Se in futuro si aggiungono campi live “ibridi”, serve aggiornare esplicitamente **3.1** / **3.2** (non auto-ereditare sync).

---

# 5. Rejected alternatives

| Alternativa | Perché scartata |
|-------------|-----------------|
| **Sync dopo ogni `PATCH` live** | Write amplification, `updatedAt` rumoroso, conflitti multi-client senza beneficio quando solo la mappa cambia. |
| **Live come source of truth ampia** anche per dettagli reservation (zona, breakdown, ecc.) | Rompe audit e semantica lista/cassa; rende la PATCH live un **secondo `updateReservation` implicito**, ingovernabile. |
| **`FREE` ⇒ `CANCELLED` sempre, senza eccezioni** | Ignora macchina stati, stati già terminali e distinzione tra FREE “osservato” e FREE “imposto da azione operativa ammessa”. |
| **Nessuna distinzione tra patch geometria e patch operative** | È la causa principale del rumore su `updatedAt` e dell’ambiguità di intent; non accettabile per il roadmap 5.3–5.4. |

---

# 6. Implementation impact (solo roadmap, NO codice)

| Task | Cosa sblocca questa ADR |
|------|-------------------------|
| **5.3** (patch semantics reservation) | Riduce la competizione tra “merge esplicito” e **sync imprevedibile** dopo ogni movimento mappa; il contratto prenotazione può stabilizzarsi senza essere invalidato da drag. |
| **5.4** (optimistic guard) | Consente di usare `updatedAt` (o `version` futura) come segnale **significativo**: non sporcato da geometria. |
| **5.5-b** | Diventa l’implementazione meccanica: **gating** del sync sulla classificazione body; eventuale **no-op** se diff dettagli vuoto per evitare bump inutili; allineamento commenti/API doc alla tabella **3.1**–**3.4**. |

---

# 7. Open questions

Nessuna aperta **bloccante** rispetto al codice attuale: la classificazione operativa vs geometria è derivabile dal **payload** del `PATCH`. Resta **decisione di prodotto** futura (non tecnica): se introdurre un **flag esplicito** client (`intent: operational | layout`) come ulteriore hardening contro client malformati — opzionale e non richiesto da questa ADR.

---

*Documento decisionale. Nessuna modifica runtime effettuata per la stesura di questo ADR.*
