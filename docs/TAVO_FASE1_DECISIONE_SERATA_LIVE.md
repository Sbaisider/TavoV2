# Tavó — Decisione finale Fase 1: Source of Truth e Sync Live

Documento decisionale basato sul codice presente in repository al momento della redazione (`src/db/schema.ts`, `src/services/live-table.service.ts`, `src/services/reservations.service.ts`, `src/components/floor-plan/LiveFloorplanView.tsx`, `src/lib/serata-sync-events.ts`, `src/app/app/club/[clubSlug]/serate/[eventId]/SerataLiveMap.tsx`, `src/services/event-table-live-integrity.service.ts`, API sotto `src/app/api` che invocano i servizi citati).

---

## Verdetto

- **Source of truth operativa durante una serata live** (stato in sala per `(event_id, venue_table_id)`): **`event_table_live`**. Il modulo `live-table.service.ts` la dichiara esplicitamente come single source of truth per lo stato live; include `live_status`, conteggi, `guest_name` operativo in sala, campi PR/note e `map_canvas_*` per la mappa live.
- **Layer di supporto**: **`venue_tables`** (identità e anagrafica tavolo, inclusi `table_kind` / `live_event`), **`table_reservations`** (prenotazioni, hold operativo derivato da policy + enrichment, snapshot audit), **`floorplan_objects`** (geometria piantina strutturale; non è la sorgente della posizione runtime sulla live map descritta in `LiveFloorplanView.tsx`).
- **Cosa NON è source of truth operativa live**: **`table_reservations`** per lo stato “in sala” e il nome ospite mostrato operativamente in serata; **`floorplan_objects`** per la geometria runtime dei blocchi tavolo sulla live map; **`venue_tables`** per `live_status` / occupazione / posizione drag runtime sulla mappa serata.

---

## Tabella layer

### venue_tables

| | |
|--|--|
| **Responsabilità** | Chiave canonica `venue_table_id`: `code`, `name`, `capacity`, `zone`, `location_id`, legame opzionale `floorplan_id` / `floorplan_object_id`, `table_kind` (`structural` \| `live_event`), `created_for_event_id` per tavoli creati in serata. |
| **Chi scrive** | Route e servizi che creano/aggiornano tavoli (es. `src/app/api/tables`, `src/services/live-table.service.ts` per creazione riga `live_event`); materializzazione/assegnazione piantine come da flussi floorplan nel repo. |
| **Chi legge** | Servizi live, prenotazioni, readiness mappa, UI serata/tavoli che risolvono il tavolo. |
| **Cosa non decide** | Stato operativo live (`live_status`, conteggi sala), nome ospite operativo in sala, coordinate runtime `map_canvas_*` della live map. |

### event_table_live

| | |
|--|--|
| **Responsabilità** | Una riga per `(event_id, venue_table_id)`: stato live (`live_status`, `people_count`, `payers_*`, `payment_summary`), testo operativo (`guest_name`, `pr_name`, `notes`), geometria runtime mappa (`map_canvas_*`). Indice unico su `(event_id, venue_table_id)` in schema. |
| **Chi scrive** | `src/services/live-table.service.ts` e `src/repos/event-table-live.repo.ts`; mutazioni da API `live-tables`; percorsi in `src/services/reservations.service.ts` che riconciliano/aggiornano il live dopo prenotazioni o dopo coerenze richieste dal dominio. |
| **Chi legge** | API live, `SerataLiveMap` (fetch + polling), `LiveFloorplanView`, pannelli live; arricchimento con meta prenotazione in `attachReservationMetaToVenueLiveRows` nello stesso servizio live. |
| **Cosa non decide** | Esistenza e validità del hold prenotazioni: policy su `table_reservations` + enrichment; identità anagrafica del tavolo (capacità/codice base su `venue_tables`). |

### table_reservations

| | |
|--|--|
| **Responsabilità** | Prenotazione per `event_id` + `venue_table_id`; status `RESERVED` / `SEATED` / `CANCELLED`; pax e JSON pagamenti; `guest_name` documentato in schema come snapshot/audit rispetto al nome operativo in sala. |
| **Chi scrive** | `src/services/reservations.service.ts` e route API club reservations; transizioni gestite con `reservation-status-machine` e reconcile verso `event_table_live` dove il servizio lo impone. |
| **Chi legge** | Liste prenotazioni, conflitti hold (`findOperationalVenueTableHoldConflict`), enrichment integrità, derivazione contributi verso `payment_summary` live (`buildPaymentSummaryForLiveFromReservation` / uso in live service). |
| **Cosa non decide** | Il testo operativo `event_table_live.guest_name` come fonte continuativa: il servizio prenotazioni dichiara che il nome in sala è su live e non è riletto continuamente dalla riga prenotazione. |

### floorplan_objects

| | |
|--|--|
| **Responsabilità** | Oggetti canvas della piantina club: `x`, `y`, `width`, `height`, `rotation`, `type`, `is_locked` (base template vs operativi). Collegamento TABLE → `venue_tables` tramite `venue_tables.floorplan_object_id`. |
| **Chi scrive** | Flussi editor piantina e assign/materializzazione (repo `floorplan-objects`, servizi materializzazione, route admin/club floorplan nel repo). |
| **Chi legge** | Render piantina strutturale; `LiveFloorplanView` per layer strutturale; utilità link tavolo–oggetto. |
| **Cosa non decide** | Posizione runtime dei blocchi tavolo sulla live map serata: il commento in `LiveFloorplanView.tsx` indica coordinate `event_table_live.map_canvas_*` per quel rendering. |

---

## Regole operative

- Lo stato operativo del tavolo in serata live (campi live, conteggi, testo operativo ospite sulla UI live) è deciso da **`event_table_live`**, aggiornato tramite **`live-table.service`** e dai percorsi di **`reservations.service`** che scrivono sul live per reconcile.
- La geometria runtime della live map (blocchi draggabili per tavoli sede / live_event nella vista documentata) è letta da **`event_table_live.map_canvas_*`**, non da **`floorplan_objects`**, per quanto dichiarato in **`LiveFloorplanView.tsx`**.
- Il **guest_name operativo** in sala è **`event_table_live.guest_name`** (intestazioni `live-table.service.ts` e `reservations.service.ts`).
- Il **guest_name in reservation** è **snapshot/audit** su **`table_reservations.guest_name`** (`schema.ts`).
- **Reservations** guida vincoli di hold operativo e **allinea** il live tramite reconcile nel servizio prenotazioni; **non sostituisce** la SoT dello stato live persistito per la coppia evento–tavolo, che resta **`event_table_live`**.
- Sincronizzazione **tra viste client** sullo stesso browser: eventi window **`tavo:serata-live-sync`** / **`tavo:serata-reservations-sync`** (`src/lib/serata-sync-events.ts`), emessi da `LiveFloorplanView` e ascoltati in **`SerataLiveMap.tsx`** (e altri listener nello stesso file).
- Aggiornamento **periodico** dello snapshot live lato client: **`SerataLiveMap.tsx`** usa **`setInterval`** su fetch a **`/api/club/.../live-tables`** (intervallo **12000 ms** nel sorgente).
- Creazione tavolo solo per serata operativa: righe **`venue_tables`** con **`table_kind = live_event`** e scrittura live associata secondo **`live-table.service.ts`**.

---

## Conflitti residui ammessi

1. **Due depositi per “ospiti / titolo prenotazione”**: `event_table_live.guest_name` (operativo) e `table_reservations.guest_name` (audit). Non è di per sé un bug: è esplicitamente modellato negli commenti schema e servizio.
2. **`event_table_live` vs `table_reservations`**: due tabelle per stato prenotazione vs stato live; allineamento solo dove i servizi eseguono reconcile. Divergenza possibile se dati o percorsi bypassano i servizi; il repo include **`purgeStaleEventTableLiveRowsForTenant`** per orfani e drift di location.
3. **Geometria strutturale vs runtime**: `floorplan_objects` (struttura) coesiste con `map_canvas_*` (runtime live). Non è bug: ruoli separati nel commento `LiveFloorplanView.tsx`.

---

## Invarianti da non rompere

1. Ogni riga **`event_table_live`** ha **`venue_table_id`** NOT NULL con FK a **`venue_tables.id`** (`schema.ts`).
2. Unicità logica **`(event_id, venue_table_id)`** per **`event_table_live`** (indice `event_table_live_event_venue_uidx`).
3. **`venue_tables`** non è autorità per **`live_status`**, conteggi sala, **`map_canvas_*`** live — quelli stanno su **`event_table_live`** secondo il modello del servizio live.
4. **`table_reservations`** non è SoT dello **stato in sala** persistito: tale SoT è **`event_table_live`**; le prenotazioni governano hold e transizioni che **informano** il reconcile.
5. **`floorplan_objects`** **non** decide la posizione runtime dei blocchi sulla live map documentata in **`LiveFloorplanView.tsx`**; quella usa **`event_table_live.map_canvas_*`**.
6. Mutazioni live durante serata operativa: gate **`requireEventOperableForSerata`** (scheduled + open) come usato in **`live-table.service.ts`** — alterare quei guard senza equivalente rompe il contratto.
7. Tavoli **`live_event`** sono **`venue_tables`** con **`created_for_event_id`** valorizzato; ID tavolo canonico ovunque è **`venue_table_id`** (modello unificato post-migrazione; runtime `src` senza dominio `event_extra`).
8. **Una serata aperta per tenant** per transizioni verso `open`: enforcement in **`transitionEventStatus`** (`event.service.ts`).
9. **Hold operativo** su tavolo: non dedotto solo da `status` grezzo; policy **`venueTableIdHeldByOperationalReservation`** con **`operationalMatter`** derivato (`reservations.service.ts`).
10. **Integrità live orfana / drift sede**: cleanup previsto in **`event-table-live-integrity.service.ts`**; assenza di purge lascia righe che i read filtrano ma restano inconsistenze fisiche.

---

## Chiusura finale

**Fase 1 sul dominio Serata Live si considera chiusa con riserva.**

La SoT operativa live (**`event_table_live`**) e la separazione dei layer sono formalizzabili e coerenti col codice. Restano riserve oggettive: (1) allineamento **event_table_live ↔ table_reservations** solo dove i servizi riconciliano; (2) sync UI basata su **CustomEvent** nello stesso browser e **polling HTTP** (`SerataLiveMap`), senza canale server push nel sorgente; (3) necessità di **purge** esplicito per orfani/drift documentato in **`event-table-live-integrity.service.ts`**. Queste condizioni non invalidano la decisione su SoT ma impediscono di dichiarare chiusura assoluta senza accettazione operativa di quel profilo.
