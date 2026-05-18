# Ordini — Specifica funzionale

**Versione documento:** 1.0  
**Prodotto:** Tavó (gestionale multitenant per discoteche)  
**Ambito:** modulo Ordini — ordini di serata  

Questo documento descrive il comportamento atteso del sistema in modo **completo**, **non ambiguo** e **implementabile**. Non contiene codice né vincoli di stack tecnologico oltre a quanto necessario per chiarire requisiti non funzionali.

### Principio di dominio (Ordini — Ordini)

**Nel modulo Ordini, l’unità operativa canonica è la prenotazione della serata.** Ogni ordine è associato a una **prenotazione** (`reservationId`). Il **tavolo standard** (identificativo fisico / `venueTableId` o equivalente nel modello Tavó) è **solo** un riferimento strutturale **derivato** dalla prenotazione (nome, numero, posizione in planimetria) e **non** è il soggetto logico di ordini, lock, budget, audit primario, storico operativo o canali realtime: su questi aspetti il pivot è sempre la prenotazione (e l’`eventId` della serata).

---

## Amendment 2026-05-18 — Walk-in (ordini volatili) + bozza vuota = DELETE

**Decisioni operative aggiunte il 2026-05-18, con precedenza** sull'Amendment 2026-05-17 dove in conflitto.

### W1. Ordini volatili (WALKIN) — tipologia distinta da TABLE

Esiste una **seconda tipologia di ordine**, oltre a quello collegato a prenotazione di tavolo: l'ordine **WALKIN** (volatile). Use case: cliente al bancone senza tavolo, cocktail offerto dalla casa, staff drink, consumo a margine. L'ordine è comunque tracciato per audit e scala stock correttamente, ma NON è collegato a una `tableReservation`.

**Schema (migration `0047_event_orders_walkin_support.sql`):**
- `event_orders.reservation_id` da NOT NULL → **nullable**.
- Nuova colonna `event_orders.order_type` text NOT NULL DEFAULT 'TABLE', enum `'TABLE' | 'WALKIN'`.
- CHECK constraint invariante: `(order_type='TABLE' AND reservation_id IS NOT NULL) OR (order_type='WALKIN' AND reservation_id IS NULL)`. Impossibile inserire stato inconsistente anche via SQL diretto.
- Index `event_orders_order_type_idx(event_id, order_type)`.
- Backfill automatico: tutti gli ordini esistenti pre-0047 → `order_type='TABLE'`.

**Creazione bozza:**
- TABLE → endpoint preesistente `POST /api/club/[slug]/event-orders/from-{cambusa,serata}` con `reservationId` obbligatorio. **Idempotente per reservation** (se esiste già una BOZZA per quella prenotazione, riusa la stessa).
- WALKIN → nuovo endpoint `POST /api/club/[slug]/event-orders/walkin` con solo `eventId`. **Non idempotente**: ogni chiamata crea una nuova bozza. La pulizia delle bozze walk-in non inviate avviene a chiusura serata (vedi punto C dell'Amendment 2026-05-17, esteso anche al walkin).

**UI:** click "+ Nuovo ordine" in Ordini Serata apre un picker con due scelte: Walk-in (card grande amber con omino che cammina) e elenco prenotazioni operative della serata (filtrate ACTIVE).

**Listing:** `event_orders.listByTenantAndEventId` switched from INNER JOIN → LEFT JOIN su `table_reservations` e `venue_tables` (i walk-in non hanno join target). Type `EventOrderListRow.venueTableCode` ora `string | null`. UI lista mostra "Walk-in" come tableCode per `order_type='WALKIN'`.

### W2. Bozza vuota = DELETE definitivo (non ANNULLATO)

Quando un utente annulla una bozza che **non ha alcuna riga** (`status='BOZZA' && items.length === 0`), l'ordine viene **eliminato definitivamente dal DB** invece di essere segnato come `ANNULLATO`.

**Motivazione:** una bozza senza nemmeno una riga non ha audit trail utile né rilevanza storica. Lasciarla come `ANNULLATO` sporcerebbe solo lo storico (es. l'utente apre per errore "+ Nuovo ordine" e chiude subito).

**Implementazione service-side (`cancelOrder`):**
- Pre-fetch items: se `status='BOZZA' && items.length === 0` → `isEmptyDraft = true`.
- Reason obbligatoria **solo se NON isEmptyDraft** (per bozze vuote la reason è inutile, viene scartata).
- In transazione SYNC: se `isEmptyDraft` → `DELETE FROM event_orders WHERE id=? AND version=?` (optimistic concurrency); altrimenti UPDATE status='ANNULLATO' come prima.
- Response: `{ ok: true, newVersion, deleted: boolean }`.

**UI composer:** click "Annulla bozza" su bozza vuota → cancel diretto, niente submodale motivo, modale chiude. Click su bozza con righe → submodale motivo come prima.

**FK CASCADE garantito:** `event_order_items.order_id` ha `ON DELETE CASCADE`. Per definizione `isEmptyDraft` ha 0 righe, ma la cascade copre eventuali edge case.

### W3. Composer modale unico — flow da Serate e da Ordini convergono

L'editor operativo dell'ordine (selezione zona, picker prodotti con stock real-time, righe ordine con +/−, totale, transizioni stato) è **`OrderComposerModal`**, accessibile sia da:
- **Ordini Serata** → "+ Nuovo ordine" (picker Walk-in/Prenotazione) o click su una riga della lista ordini esistenti.
- **Serate** → "Crea ordine" su una prenotazione (dalla sezione Tavoli o dalla piantina live).

Da Serate, l'apertura è **diretta senza step di conferma**: `SerataOrderComposerModal` fa POST bozza al mount via `useEffect`, niente modale intermedio "Crea bozza ordine". L'utente clicca "Crea ordine" e vede direttamente il composer.

Differenza tracciata: `event_orders.source_ui` enum `'CAMBUSA_ORDINI_SERATA' | 'SERATA_PRENOTAZIONE'` impostato dal server in base al path API (`/from-cambusa` vs `/from-serata` vs `/walkin`). Usato solo per analytics e audit, NON per logica operativa.

### W4. Click stesso prodotto = somma quantità sulla riga esistente

Nel picker prodotti del composer, se l'utente clicca lo stesso prodotto due volte, NON viene creata una seconda riga. La riga esistente con quel `product_id` viene incrementata di +1 in quantity. Niente duplicati sotto.

Server-side: la logica `handleAddItem` lato client cerca riga esistente via `productId` e, se trovata, chiama `updateOrderItem` con `quantity + 1` invece di `addOrderItem`. Lo snapshot prezzo originario resta congelato (decisione spec 2026-05-17 — il prezzo NON si ricalcola al "+1").

### W5. Optimistic UI + coda FIFO per serializzare mutazioni server

**Optimistic locale:** ogni mutazione del composer (add/update/remove riga, set zona, 4 transizioni stato, cancel) applica lo stato locale al frame successivo. La POST/PATCH/DELETE parte in background. Su errore: rollback completo + toast/messaggio. UX: 0ms percepiti.

**Race condition mitigata:** click rapidi consecutivi (es. 5 prodotti diversi in 200ms) facevano partire POST in parallelo che il network/server poteva servire fuori ordine → `VERSION_CONFLICT` su quelle ricevute dopo (`UPDATE … WHERE id=? AND version=?` con expectedVersion non più valida sul server) → toast "Versione obsoleta — ricarica la pagina" anche se l'utente non aveva fatto niente di sbagliato.

**Fix:** coda **FIFO `enqueueMutation(fn)`** con `pendingChainRef = useRef<Promise<unknown>>(Promise.resolve())`. Le 9 mutazioni server-side del composer ora passano per la stessa coda. L'optimistic UI resta non-bloccante (l'utente vede tutto subito); le POST si serializzano dietro le scene. `next.catch(() => {})` sulla reference garantisce che un errore non blocchi le successive.

**409 residuo:** atteso solo per drift multi-client (altro utente che modifica lo stesso ordine in parallelo). Caso raro e gestito con refetch trasparente.

---

## Amendment 2026-05-17 — Decisioni operative vincolanti

**Le decisioni di questa sezione hanno precedenza** sui blocchi precedenti della spec datati 1.0. Quando entra in conflitto con un capitolo successivo (in particolare *Lock prenotazione*, *Gestione BOZZA (scadenza, lock, cleanup)*, *Versioning / concorrenza reale*), prevale questa sezione. Le sezioni superate vanno considerate **storiche**; saranno riscritte al prossimo batch documentale.

### A. Stati ordine — confermati a 4 + ANNULLATO

`BOZZA → INVIATO → LETTO → TERMINATO`, più `ANNULLATO` da qualunque stato pre-`TERMINATO`. Nessuno stato intermedio aggiuntivo (`IN_PREPARAZIONE`, `PRONTO` citati nel §Budget enforcement sono **non applicabili**: tutte le fasi tra `INVIATO` e `TERMINATO` ricadono su `LETTO`).

### B. Concorrenza — optimistic concurrency, NIENTE lock pessimistico TTL

**Il capitolo *Lock prenotazione* è superato.** Niente lock 120s, niente sessione di editing, niente riacquisizione, niente owner operativo basato sul lock.

Modello adottato:
- Campo `version int default 1` su `event_orders`.
- Ogni mutazione (sull’ordine o su una sua riga) esegue `UPDATE … WHERE id = ? AND version = ? SET version = version + 1` nello stesso perimetro atomico.
- Zero righe aggiornate → risposta **409 Conflict**, client ricarica.
- Mutazioni delle righe (`event_order_items`) incrementano la `version` dell’ordine padre.

Conseguenza sui permessi BOZZA: la BOZZA è modificabile da qualunque utente autorizzato (cameriere autore o altri ruoli abilitati) finché `status = BOZZA` e la `version` attesa è valida. Non esiste “owner operativo del lock”.

### C. BOZZA — niente scadenza per inattività

**Il capitolo *Gestione BOZZA (scadenza, lock, cleanup)* è superato.** Niente TTL di inattività, niente `ultimaAttivitàSignificativa`, niente cleanup opportunistico, niente “BOZZA scaduta” come stato derivato.

Una BOZZA resta valida finché:
- la serata è aperta;
- l’ordine non è stato `INVIATO` né `ANNULLATO`.

Pulizia delle BOZZA residue: solo a **chiusura serata** (operazione esplicita dell’owner/admin), cascade o flag.

### D. Modifica post-INVIATO — non ammessa, mai

Una volta che un ordine passa da `BOZZA` a `INVIATO`, il contenuto è **immutabile**, anche per il cambusiere. Le aggiunte successive del cliente generano un **nuovo ordine** sulla stessa `reservationId`. La UI raggruppa visivamente per prenotazione così il totale tavolo resta leggibile anche con N ordini.

Conseguenza: l’“eccezione cambusiere” citata in §4.5 e §6.2 della spec storica **non si applica**.

### E. Catalogo prodotti — nuova tabella `products` per tenant

Il riferimento al “Menu esistente” in §3.3 è **storico**: nel modello dati Tavó questa tabella **non esiste**. Viene introdotta `products` per tenant:

| Campo | Tipo | Note |
|---|---|---|
| `id` | text PK | |
| `tenant_id` | text FK → `tenants` | partizionamento multitenant |
| `name` | text | |
| `category` | text | categoria libera (“bottiglie”, “shot”, “ingressi”, “extra”) |
| `default_price_cents` | integer | prezzi in centesimi, no float |
| `active` | integer (0/1) | soft archive (mai DELETE, per preservare gli ordini storici) |
| `sort_order` | integer | ordinamento UI |
| `created_at`, `updated_at` | text | |

Nessuna giacenza/stock qui (sarà roba di Magazzino). IVA inclusa nel `default_price_cents`, **non modellata separatamente** (scorpori eventuali per fatture/report si fanno a runtime).

### F. `event_order_items` — nuova tabella righe ordine

| Campo | Tipo | Note |
|---|---|---|
| `id` | text PK | |
| `order_id` | text FK → `event_orders` | |
| `product_id` | text FK → `products` | per analytics; non usato per prezzo dopo l’inserimento |
| `name_snapshot` | text | **congelato all’aggiunta della riga** |
| `unit_price_cents_snapshot` | integer | **congelato all’aggiunta della riga** |
| `quantity` | integer | ≥ 1 |
| `notes` | text NULL | opzionale (es. “no ghiaccio”) |
| `created_at` | text | |

**Snapshot all’aggiunta, non all’invio.** Se l’owner cambia il prezzo prodotto a serata in corso, le righe in bozza già inserite **non** si ricalcolano. Il cameriere, se vuole il nuovo prezzo, rimuove e ri-aggiunge la riga.

Nessuno `status` per riga (la decisione D rende le righe immutabili dopo `INVIATO`); nessun `cancelled_at` per riga (in BOZZA si cancella e basta).

### G. Modifiche a `event_orders` (tabella esistente)

| Campo aggiunto | Tipo | Note |
|---|---|---|
| `version` | int NOT NULL DEFAULT 1 | optimistic concurrency (B) |
| `total_cents` | int NOT NULL DEFAULT 0 | denormalizzato, ricalcolato in transazione a ogni mutazione riga; ogni mutazione riga incrementa anche `version` |
| `status_changed_at` | text | audit: timestamp ultima transizione |
| `status_changed_by_user_id` | text FK → `users` | audit: autore della transizione |
| `cancelled_reason` | text NULL | obbligatorio quando `status = ANNULLATO` |

CHECK su `status` esteso a `('BOZZA','INVIATO','LETTO','TERMINATO','ANNULLATO')`.

### H. Integrazione con Magazzino (zone + stock per zona)

**I prodotti di un ordine sono erogati da una zona di magazzino**, non da un catalogo astratto. Magazzino diventa dipendenza diretta di Ordini.

Flusso ordine:

> prenotazione → **scelta zona** tra quelle abilitate → vista prodotti con stock real-time della zona → quantità → conferma → stock della zona scala.

L'owner gestisce le zone della propria sede (es. *Cambusa*, *BarMusa*, *BarMain*); decide quali zone sono **abilitate per gli ordini di serata** tramite flag globale `active_for_orders`; carica i prodotti a magazzino e li smista nelle zone con quantità (e quantità di default opzionale al primo inserimento prodotto-in-zona).

### I. Nuova tabella `magazzino_zones`

| Campo | Tipo | Note |
|---|---|---|
| `id` | text PK | |
| `tenant_id` | text FK → `tenants` | partizionamento multitenant |
| `location_id` | text FK → `locations` | la zona vive in una sede specifica |
| `name` | text | es. "Cambusa", "BarMusa", "BarMain" |
| `active_for_orders` | integer (0/1) | toggle owner; solo zone con `=1` compaiono al cameriere in creazione ordine |
| `sort_order` | integer | ordinamento UI |
| `created_at`, `updated_at` | text | |

UNIQUE(tenant_id, location_id, name) per evitare duplicati di nome zona dentro la stessa sede.

### J. Nuova tabella `magazzino_stock`

| Campo | Tipo | Note |
|---|---|---|
| `id` | text PK | |
| `tenant_id` | text FK → `tenants` | |
| `zone_id` | text FK → `magazzino_zones` | |
| `product_id` | text FK → `products` | |
| `quantity` | integer | stock fisico reale in zona (non scende mai sotto 0 se la regola K regge) |
| `qty_reserved` | integer DEFAULT 0 | quantità impegnata in ordini `INVIATO`/`LETTO` (modello doppio committed/available) |
| `default_quantity` | integer NULL | valore di default applicato al primo smistamento del prodotto in questa zona |
| `updated_at` | text | |

UNIQUE(zone_id, product_id). **Disponibile per nuovo ordine = `quantity − qty_reserved`**.

### K. Modifiche `event_orders` per integrazione zona

Aggiungere:

| Campo | Tipo | Note |
|---|---|---|
| `zone_id` | text FK → `magazzino_zones` | scelta dal cameriere all'apertura BOZZA; **immutabile** dopo creazione |

L'ordine eroga da **una sola zona** (decisione vincolante). Per servire un cliente da zone diverse si creano due ordini distinti sulla stessa `reservation_id`.

### L. Scalo stock — semantica vincolante

Tutte le operazioni di scalo stock avvengono in **transazione atomica**, nello stesso perimetro dell'incremento `version` dell'ordine.

| Transizione | Effetto su `magazzino_stock` (per ogni riga ordine, N = quantity riga) |
|---|---|
| `BOZZA → INVIATO` (`sendOrder`) | `UPDATE … SET qty_reserved = qty_reserved + N WHERE zone_id = ordine.zone_id AND product_id = item.product_id AND (quantity - qty_reserved) >= N`. Se zero righe aggiornate per una qualunque riga ordine → **blocco hard**: errore `STOCK_INSUFFICIENT` (con dettaglio zona/prodotto/disponibile), rollback completo dell'invio. |
| `INVIATO/LETTO → TERMINATO` (`markDone`) | `UPDATE … SET quantity = quantity - N, qty_reserved = qty_reserved - N`. Il consumo fisico avviene qui. |
| `INVIATO/LETTO → ANNULLATO` (`cancelOrder`) | `UPDATE … SET qty_reserved = qty_reserved - N`. Le bottiglie non sono mai uscite dalla zona. |
| `BOZZA → ANNULLATO` o cancellazione BOZZA | **Nessun effetto stock** (la BOZZA non riserva). |
| `LETTO`, transizioni `INVIATO → LETTO` | **Nessun effetto stock** (il prodotto è già impegnato). |

Il modello "doppio" (`quantity` + `qty_reserved`) coesiste senza ambiguità: `quantity` rappresenta lo stock fisico in zona, `qty_reserved` quanto è già "promesso" a clienti. Nessun overselling possibile finché la `sendOrder` è atomica.

### M. Reportistica magazzino — fuori scope MVP

Restano **fuori** dallo Step 15: bolla **OCR automatica** (parser AI/text recognition), trasferimenti arbitrari tra zone (oltre al flow centrale→zona già coperto), storico movimenti dettagliato (`stock_movements` come tabella audit log), alert su soglia minima, reportistica avanzata. Verranno introdotti nei prossimi sprint del modulo Magazzino.

### N. Carico bolla manuale (sub-step 4, implementato 2026-05-17)

Modello concreto del carico merce verso il magazzino centrale.

**Tabelle (migration `0045_stock_loads.sql`):**

| `stock_loads` (testata) |
|---|
| `id` text PK, `tenant_id` FK, `created_by_user_id` FK → `users` |
| `supplier_name` text NULL (fornitore, libero) |
| `document_ref` text NULL (numero bolla/DDT, libero) |
| `notes` text NULL |
| `total_items` int (denormalizzato, numero righe) |
| `total_quantity` int (denormalizzato, somma quantità righe) |
| `created_at` text — niente `updated_at` in MVP |

| `stock_load_items` (righe) |
|---|
| `id` text PK, `load_id` FK → `stock_loads` **ON DELETE CASCADE** |
| `product_id` FK → `products` **ON DELETE RESTRICT** |
| `product_name_snapshot` text (audit: nome originale anche dopo rename catalogo) |
| `quantity` int CHECK ≥ 1, `created_at` text |

**Flow creazione carico (atomico, SYNC):**
1. Pre-check `ensureMainWarehouse(tenantId)` — se manca location, errore `NO_LOCATION_AVAILABLE`.
2. `sqliteDb.transaction(() => {...})`:
   - INSERT testata `stock_loads` con totali 0
   - Per ogni riga: se "new" → INSERT `products` (duplicate check case-insensitive su nome attivo, 409 `PRODUCT_DUPLICATE_NAME`) + INSERT `stock_load_items` + UPSERT `warehouse_stock` zona main_warehouse (incremento quantity)
   - UPDATE totali sulla testata
3. Errori catchati e mappati a codes specifici.

### O. Crea prodotto inline durante carico (sub-step 4)

Nel modale "Nuovo carico", il dropdown prodotto include opzione **"+ Crea nuovo prodotto…"** (sentinel `__NEW__`). Quando selezionata, appare sub-card con Nome / Categoria / Litraggio / Prezzo (no foto in questo step — la foto si aggiunge dopo dal Catalogo). La creazione del prodotto avviene **nella stessa transazione** del carico → atomicità garantita. Empty state Catalogo riflette esplicitamente questo flusso: "I prodotti nascono caricando una bolla in Stock" — il Catalogo è R/U/D, niente Create diretta.

### P. Modifica/Elimina carico (sub-step 4-quater)

**Modifica carico:** SOLO metadati (`supplier_name`, `document_ref`, `notes`). Righe immutabili dopo creazione. Per correggere quantità o aggiungere/togliere righe, creare un nuovo carico (positivo o negativo). API: `PATCH /api/club/[clubSlug]/stock-loads/[loadId]`.

**Elimina carico:** API `DELETE /api/club/[clubSlug]/stock-loads/[loadId]`. Pre-check per ogni prodotto del carico (aggregato per `product_id` se più righe sullo stesso prodotto):

- `warehouse_stock` zona main_warehouse deve avere `quantity >= riga.quantity` (le unità caricate sono ancora intatte)
- `qty_reserved` deve essere `0` (nessun ordine impegnato)

Se anche una condizione fallisce → **409 `LOAD_NOT_REVERSIBLE`** con messaggio specifico (es. *"Impossibile eliminare: di 'Greygoose 0.7L' sono già stati consumati 4 unità."*). Altrimenti: transazione SYNC che decrementa `quantity` centrale per ogni prodotto + DELETE testata (cascade su `stock_load_items`).

### Q. Vincolo architetturale — transazioni SQLite SYNC

`db.transaction(async (tx) => ...)` di Drizzle (firma async) **NON funziona** con better-sqlite3 (driver SQLite usato da Tavò) — runtime error: *"Transaction function cannot return a promise"*. Pattern corretto in tutto il codebase (vedi `admin-floorplan-assignment.service.ts`):

```typescript
import { sqliteDb } from "@/db";

const runTx = sqliteDb.transaction(() => {
  const row = sqliteDb.prepare("SELECT … WHERE id = ?").get(id);
  sqliteDb.prepare("UPDATE … SET … WHERE id = ?").run(value, id);
});
runTx();
```

Pre-check fuori transazione possono usare Drizzle async; mutazioni dentro = raw SQL sync. Applicato in: `stock-loads.service.createLoad` / `deleteLoad`, `warehouse-stock.repo.transferStock` / `addStockToZone`.

### R. Tassonomie da DB — categorie e litraggi prodotto (migration 0046, 2026-05-17)

Le categorie e i litraggi prodotto **NON sono più hard-coded** nel codice (vecchia `PRODUCT_CATEGORIES` enum). Sono ora due tabelle per tenant:

| `product_categories` | id text PK, tenant_id FK, name text, sort_order int, active 0/1, timestamps; UNIQUE (tenant_id, name) |
| `product_volumes`    | id text PK, tenant_id FK, label text, sort_order int, active 0/1, timestamps; UNIQUE (tenant_id, label) |

**FK "soft" su `products`:** `products.category` e `products.volume_label` restano `text` (no SQL FK) per non bloccare l'archiviazione di una tassonomia che ha prodotti storici. Il service valida sempre contro `findByNameAndTenantId` / `findByLabelAndTenantId`.

**UI:** 5 tab in Magazzino (Catalogo / Zone / Stock / Categorie / Litraggi). Dropdown filtro/modali popolati da DB. Pattern safety: se un prodotto ha una tassonomia archiviata, mostro `"X (rimossa)"` nel select.

**Backfill al migrate:** 7 categorie hard-coded preesistenti create per ogni tenant; tutti i `volume_label` distinti dai prodotti esistenti creati come righe `product_volumes`.

### S. Prezzo prodotto — gestito dalla pagina Menù futura (2026-05-17)

Decisione architetturale: i prezzi sono concetto di **vendita** (Menù), non di **inventario** (Magazzino). Conseguenza:

- Campo `products.default_price_cents` resta nel DB.
- **UI Magazzino:** rimosso tutto ciò che riguarda il prezzo (colonna tabella Catalogo, filtro sort, campi modali).
- **Service:** `defaultPriceCents` è ora opzionale (default 0 per nuovi prodotti). Validazione applicata solo se passato esplicitamente. Retro-compatibile.
- **Pagina Menù futura** (`/app/club/[clubSlug]/menu`): voce sidebar separata, sarà l'unico posto dove editare i prezzi. Modello A semplice: un prodotto = una voce di menù = un prezzo solo.

### T. Elimina prodotto vs Archivia (2026-05-17)

Distinzione semantica esplicita:

- **Archivia (`active=0`):** soft delete, reversibile, nasconde dalla vendita ma preserva tutto lo storico ordini/carichi. Disponibile sempre.
- **Elimina (`DELETE` hard):** rimuove fisicamente il prodotto. Bloccato dal service se ci sono righe in `event_order_items` o `stock_load_items` (409 `PRODUCT_IN_USE` con messaggio specifico). Se passa, cascade su `warehouse_stock` (derivato).

API: `DELETE /api/club/[clubSlug]/products/[productId]` (owner/admin/manager).

UI Catalogo: bottone "Elimina" rosso (`btnGhostDanger`) accanto a Modifica + Archivia/Ripristina. Modale conferma con messaggio chiaro se il backend rifiuta.

---

## 1. Contesto generale

### 1.1 Ruolo del modulo

La **Ordini** è il modulo che gestisce gli **ordini effettuati durante una serata** (evento operativo del club). Gli ordini alimentano il flusso operativo tra sala (camerieri) e retrostanza/cambusa (cambusiere).

### 1.2 Concetti fondamentali

| Concetto | Definizione |
|----------|-------------|
| **Club (tenant)** | Entità che possiede sedi, serate, menu, utenti e configurazioni. |
| **Serata (evento)** | Evento legato al club con ciclo di vita (es. programmata, aperta, chiusa). Identificata da `eventId`. |
| **Serata aperta** | Unica serata del club in stato che consente operatività Ordini per quel club. **Regola di business:** per ogni club può esistere **al massimo una** serata aperta alla volta. |
| **Prenotazione (serata)** | Prenotazione legata alla serata aperta o a una serata storica; identificata da `reservationId`. È il **soggetto logico** per ordini, lock di editing, budget, permessi sulle bozze, audit e notifiche operative. |
| **Tavolo (standard)** | Riferimento **fisico** alla postazione (nel dominio Tavó: tipicamente `venueTableId` / `venue_table_id`). Compare in UI e negli snapshot **come dato derivato** dalla prenotazione; **non** è il pivot degli ordini. |
| **Ordine** | Insieme di righe prodotto, creato in un istante, con stato, fonte e totali; **sempre** ancorato a una prenotazione della serata. |
| **Fonte ordine** | Chi ha creato l’ordine: distinzione **cameriere** vs **cambusiere** (`sourceType`), più riferimento utente. |

### 1.3 Vincoli globali sugli ordini

Ogni ordine è **sempre** associato a:

- `eventId` — serata di appartenenza (immutabile dopo creazione);
- `reservationId` — prenotazione della serata a cui l’ordine appartiene (immutabile dopo creazione; **pivot logico**);
- un **autore** rappresentato da `sourceUserId` + snapshot nome + `sourceType`.

Sempre valorizzati e **derivati** dalla prenotazione (per UI, query e consultazione): `venueTableId` e snapshot di etichetta tavolo (es. `tableNameSnapshot` / numero display), coerenti con la prenotazione al momento della creazione; eventuali aggiornamenti successivi solo se la specifica prodotto lo prevede esplicitamente (default: snapshot immutabile come oggi per nome tavolo).

### 1.4 Comportamento in assenza di serata aperta

- La sezione **OrdiniSerata** deve risultare **completamente vuota** (nessun ordine elencato, nessuna azione di creazione che persista ordini; vedi §5 per messaggistica UI).
- Non si assume la possibilità di “lavorare su bozze” senza serata aperta: **nessun ordine valido** senza `eventId` di serata aperta e senza `reservationId` di prenotazione valida per quella serata.

### 1.5 Chiusura serata e persistenza

- Gli ordini **non** vengono **spostati** su un’altra serata o su un’altra prenotazione alla chiusura.
- Restano **sempre** legati alla serata (`eventId`) e alla **prenotazione** (`reservationId`) di creazione; il riferimento al tavolo resta **dato derivato** conservato negli snapshot.
- Cambia solo **dove** e **come** sono visibili e modificabili (operativo vs storico / read-only).

---

## 2. Struttura del modulo Ordini

### 2.1 OrdiniSerata (vista operativa)

**Scopo:** area di lavoro per la serata **attualmente aperta** del club corrente.

**Regole di visibilità dati:**

- Mostra **solo** ordini con:
  - `eventId` = serata aperta del club corrente, e
  - `status` ∈ {**`INVIATO`**, **`LETTO`**, **`TERMINATO`**} — **escludere** di default le **`BOZZA`** (non sono ordini operativi Ordini; cfr. **Gestione BOZZA (scadenza, lock, cleanup)**) e **`ANNULLATO`** (ordini operativi chiusi; gli annullati restano in DB e in audit — §7, **Audit**).
- **Eccezione controllata:** inclusione di **BOZZA attive** in questa lista **solo** per ruoli / policy esplicita e **mai** per **BOZZA scadute** come voci operative.
- Se **non** esiste serata aperta per il club: **lista vuota** e UI coerente (nessun ordine, creazione bloccata o disabilitata con messaggio esplicito).

**Funzionalità supportate:**

| Funzione | Descrizione |
|----------|-------------|
| Visualizzazione | Lista ordini con dettaglio (§2.1.1). |
| Creazione | Da cameriere (contesto **prenotazione**; il tavolo è solo etichetta UI) o da cambusiere (selezione **prenotazione** obbligatoria; tavolo mostrato come dato derivato). |
| Gestione stato | Transizioni BOZZA → INVIATO → LETTO → TERMINATO; `ANNULLATO` (§4), con permessi (§6). |
| Annullamento | Stato `ANNULLATO` con vincoli e audit (§7, **Audit**). |

#### 2.1.1 Visualizzazione per ogni ordine

Per ogni ordine in lista devono essere mostrati:

| Elemento | Dettaglio |
|----------|-----------|
| **Tavolo (etichetta)** | Derivato dalla prenotazione: **nome** + **numero** (o codice display concordato con il resto del gestionale; se il modello tavolo espone solo un codice, mostrare codice + eventuale alias “nome” se presente in anagrafica). **Non** è la chiave logica dell’ordine. |
| **Fonte** | Nome utente (`sourceUserNameSnapshot`) e, in UI, etichetta del ruolo/fonte (`sourceType`: cameriere / cambusiere). |
| **Orario creazione** | `createdAt` nel fuso orario di visualizzazione del client (formato coerente con il resto di Tavó). |
| **Stato** | Per la lista **operativa default:** INVIATO, LETTO, TERMINATO. BOZZA / `ANNULLATO` solo ove filtro o vista lo consentono esplicitamente; BOZZA scaduta **mai** come ordine operativo (cfr. **Gestione BOZZA**). |
| **Lista prodotti (righe)** | Per ogni `OrderItem`: nome (`productNameSnapshot`), quantità, note (testo libero per riga), **prezzo unitario snapshot** × quantità (o prezzo riga derivato). |
| **Totale ordine** | Somma delle righe: `Σ (unitPriceSnapshot × quantity)` arrotondata secondo regole monetarie del prodotto (specificare in implementazione: stessa regola usata per conti e menu). |

**Ordinamento lista:** per `createdAt` **decrescente** (più recenti **in cima**).

**Aggiornamento:** la lista deve aggiornarsi in **tempo reale** (§8) senza richiedere refresh manuale obbligatorio.

#### 2.1.2 Filtri obbligatori

Tutti i filtri seguenti devono essere presenti nell’UI OrdiniSerata e applicarsi **in AND** (intersezione):

1. **Stato:** multi-selezione o tab; **default consigliato per vista operativa Ordini:** INVIATO, LETTO, TERMINATO (esclusi **BOZZA** e **`ANNULLATO`**). **BOZZA** e **`ANNULLATO`** ammessi **solo** come opzioni esplicite per ruoli/diagnostica; **BOZZA scadute** **non** devono comparire come selezionabili per simulare ordini attivi (**Gestione BOZZA**).
2. **Tavolo (filtro UI):** filtra gli ordini le cui prenotazioni risultano associate a quel tavolo fisico; opzione “Tutti i tavoli”. È un criterio **derivato**, non il pivot dei dati.
3. **Fonte (utente):** selezione di un utente che ha creato almeno un ordine nella serata corrente, opzione “Tutti gli utenti”.

**Nota implementativa:** i filtri operano su dataset già ristretto a serata aperta e, per la vista operativa default, a `status` ∈ {`INVIATO`, `LETTO`, `TERMINATO`} (salvo inclusione esplicita di **BOZZA** / `ANNULLATO` dove previsto — **Gestione BOZZA**).

### 2.2 Storico ordini

**Scopo:** consultazione ordini di **serate chiuse** (non operativi).

**Contenuto:**

- **Tutti** gli ordini della serata inclusi quelli in stato **`ANNULLATO`**, con **etichetta/stato** chiaro in lista (non si eliminano record; vedi §7). **Sola lettura:** nessuna mutazione su ordini di serata chiusa.
- Raggruppamento **per serata** (`eventId`).

**Per ogni gruppo serata:**

- **Nome serata** (titolo o etichetta evento).
- **Data** (data serata o inizio evento — campo canonico da definire con il modello Event esistente).
- **Lista ordini** della serata con stesso livello di dettaglio leggibile della lista operativa (prenotazione / etichetta tavolo derivata, fonte, orario, stato al momento della chiusura, righe, totale), **senza** azioni di modifica. **Pivot di consultazione:** ordini per **prenotazione** (e serata); eventuali viste “per tavolo” sono **derivate** (aggregazione per `venueTableId` o snapshot).

**Permessi (§6):** visibile a **manager** e **owner**; **sola lettura** (nessuna creazione, cambio stato, annullamento).

---

## 3. Modello dati logico

### 3.1 Entità Order

| Campo | Tipo logico | Obbligatorietà | Note |
|-------|-------------|----------------|------|
| `id` | UUID / stringa univoca | Sì | Chiave primaria. |
| `tenantId` | riferimento club | Sì | Per partizionamento multitenant (implicito in Tavó). |
| `eventId` | riferimento serata | Sì | Immutabile. |
| `reservationId` | riferimento prenotazione serata | Sì | **Pivot logico** dell’ordine; immutabile dopo creazione. |
| `venueTableId` | riferimento tavolo fisico | Sì | **Derivato** dalla prenotazione ed **sempre valorizzato** nel modello `Order` per semplicità operativa e query (filtri UI, report “per postazione”). Non sostituisce `reservationId` come soggetto logico degli ordini. |
| `tableNameSnapshot` | stringa | Sì | Denormalizzazione per UI e storico (etichetta tavolo legata alla prenotazione al submit). |
| `sourceType` | enum | Sì | Valori ammessi: `"cameriere"` \| `"cambusiere"`. |
| `sourceUserId` | riferimento utente | Sì | Chi ha creato l’ordine. |
| `sourceUserNameSnapshot` | stringa | Sì | Nome visualizzato al momento della creazione. |
| `status` | enum | Sì | Valori ammessi: `"BOZZA"` \| `"INVIATO"` \| `"LETTO"` \| `"TERMINATO"` \| `"ANNULLATO"` (allineamento UI §4). |
| `createdAt` | timestamp UTC | Sì | Impostato dal server alla creazione. |
| `updatedAt` | timestamp UTC | Sì | Ultimo aggiornamento record (server). |
| `lastModifiedBy` | riferimento utente | Sì | Ultimo utente che ha mutato ordine o metadati rilevanti. |
| `totale` | decimale monetario | Sì | Totale ordine coerente con somma righe al calcolo (derivato o memorizzato). |
| `cancelledBy` | riferimento utente | No | Opzionale; valorizzato in annullamento se utile a distinzione da `lastModifiedBy` (sinonimo logico possibile con `cancelledByUserId` in implementazione — un solo campo effettivo in DB). |
| `cancelReason` | stringa | No | Obbligatorio quando §6 / §7 richiedono **motivazione**; opzionale altrimenti. |

**Vincoli:**

- Se `status` = `ANNULLATO`, devono essere valorizzati tracciamenti e motivo dove obbligatori (§7, **Audit**).
- `status` = `TERMINATO` implica ordine **non** annullabile e **non** modificabile nel contenuto (§4, §7, **Regole di modifica ordine**).

### 3.2 Entità OrderItem

| Campo | Tipo logico | Obbligatorietà | Note |
|-------|-------------|----------------|------|
| `id` | UUID / stringa univoca | Sì | |
| `orderId` | riferimento Order | Sì | |
| `productId` | riferimento prodotto menu | Sì | Per report e collegamenti; non usato per prezzo dopo creazione. |
| `productNameSnapshot` | stringa | Sì | Nome prodotto al momento ordine. |
| `unitPriceSnapshot` | decimale monetario | Sì | Prezzo unitario congelato alla creazione. |
| `quantity` | intero positivo | Sì | Minimo 1. |
| `notes` | stringa | No | Note per riga; stringa vuota equivalente a assenza. |

**Regola critica:** `unitPriceSnapshot` e `productNameSnapshot` sono **immutabili** dopo inserimento riga. **Non** si ricalcola il prezzo leggendo il Menu a runtime per ordini già creati.

### 3.3 Relazione con il Menu

- In **creazione** ordine, il client presenta prodotti attivi del menu del club (o scope definito dal prodotto — allineato al modulo Menu esistente).
- Dopo salvataggio, modifiche a prezzo o nome sul Menu **non** propagano agli ordini esistenti.

## Modello Ordini (definitivo)

- Una **prenotazione** può avere **più ordini** nella stessa serata.
- La prenotazione **non** assegna un cameriere “titolare” del tavolo: nessun cameriere è esclusivo sulla postazione fisica; i permessi operativi sulle BOZZA sono legati al **lock** e al ruolo (§6, **Lock prenotazione**).
- **Regola di parallelismo (non ambigua):** per una stessa prenotazione può esistere **al massimo una BOZZA attiva** alla volta. Più camerieri possono creare ordini sulla stessa prenotazione **nel tempo** (**sequenzialmente**: dopo chiusura/invio/annullo della BOZZA precedente o secondo le regole di **lock**), ma **non in parallelo** (mai due BOZZA attive contemporaneamente sulla stessa prenotazione).
- Durante la creazione (**BOZZA**), la **prenotazione** è soggetta a **LOCK** per impedire **nuove** BOZZA concorrenti da altri camerieri (sezione **Lock prenotazione**). Il tavolo standard **non** viene bloccato come entità.

Campi obbligatori logici sull’ordine (oltre a `id`, `tenantId`, `eventId`, `reservationId`, snapshot tavolo/fonte dove già definiti in §3.1):

| Campo | Note |
|-------|------|
| `reservationId` | Prenotazione dell’ordine; immutabile; chiave operativa con `eventId`. |
| `venueTableId` | Sempre valorizzato: riferimento fisico **derivato** dalla prenotazione; informativo / UI / filtri / query. |
| `createdBy` | Utente che ha creato l’ordine (equivale a `sourceUserId` / autore in §1.3). |
| `createdAt` | Prima persistenza ordine (server). |
| `updatedAt` | Ultimo aggiornamento record (server). |
| `lastModifiedBy` | Ultimo utente che ha mutato l’ordine o metadati rilevanti (server). |
| `status` | Macchina a stati §4 (BOZZA, INVIATO, LETTO, TERMINATO, ANNULLATO). |
| `totale` | Totale monetario ordine (derivato o memorizzato; coerente con somma righe al momento calcolo). |
| `cancelledBy` | Opzionale; valorizzato in caso di annullamento logico se distinto da `lastModifiedBy` (allineare a tracciamento §7). |
| `cancelReason` | Opzionale; obbligatorio quando la regola §6 / §7 impone **motivazione**. |

---

## 4. Stati ordine e transizioni

### 4.1 Diagramma di flusso

```
BOZZA → INVIATO → LETTO → TERMINATO
  ↘
ANNULLATO
```

### 4.2 Definizioni

| Stato | Definizione |
|-------|-------------|
| **BOZZA** | Ordine in creazione; **modificabile** solo da chi **detiene il lock** valido sulla prenotazione per quell’ordine (righe, quantità, note) nei limiti §6 e **Lock prenotazione**, e con **versione attesa** valida a ogni mutazione (**Versioning / concorrenza reale**); non ancora inviato alla Ordini. |
| **INVIATO** | Ordine confermato e inviato alla Ordini; **non** modificabile da cameriere; contenuto immutabile salvo **eccezione cambusiere** (§6.2, **Regole di modifica ordine**). |
| **LETTO** | Ordine **visualizzato** dal cambusiere in Ordini (presa visione operativa). |
| **TERMINATO** | Ordine **completato** dalla Ordini; **stato finale operativo** (nessuna ulteriore lavorazione ordine). |
| **ANNULLATO** | Ordine **annullato logicamente**; **stato finale**; record **non** eliminato (§7). |

### 4.3 Stato iniziale

Alla **prima persistenza** dell’ordine (creazione lato server): **sempre** `BOZZA`.

### 4.4 Grafo transizioni ammesse

| Da | A | Chi / nota |
|----|---|------------|
| BOZZA | INVIATO | Cameriere **con lock valido** (**invio**), o cambusiere se crea e invia direttamente (flusso da definire in UI: invio immediato o bozza; stessi vincoli di lock ove applicabili). |
| BOZZA | ANNULLATO | Cameriere creatore, cambusiere, owner (permessi §6, §7). |
| INVIATO | LETTO | Cambusiere / owner. |
| INVIATO | ANNULLATO | Soggetti e motivazione §7. |
| LETTO | TERMINATO | Cambusiere / owner. |
| LETTO | ANNULLATO | Con **motivazione obbligatoria** (§7). |
| INVIATO | TERMINATO | **Consentito** salto (flusso veloce) se il cambusiere marca completamento senza passaggio esplicito da LETTO — **decisione di specifica:** ammesso. |
| TERMINATO | *qualsiasi* | **No** |
| ANNULLATO | *qualsiasi* | **No** |
| *qualsiasi* | BOZZA (retrocessione) | **No** |

### 4.5 Regole su modificabilità contenuto (sintesi)

- **BOZZA attiva:** modificabile (cameriere **con lock valido**; cambusiere se previsto creazione e vincoli lock ove applicabili). **BOZZA scaduta:** **non** modificabile (**Gestione BOZZA**).
- **Dopo INVIATO:** immutabile per **cameriere**; cambusiere può modificare contenuto solo se **non TERMINATO** e con **motivo obbligatorio** + **audit** completo (§6.2, **Regole di modifica ordine**, **Audit**).
- **TERMINATO / ANNULLATO:** nessuna modifica contenuto.

### 4.6 Coerenza con annullamento

- Vedi §7 per stati da cui è ammesso `ANNULLATO`; tracciamento in **Audit**.

---

## Lock prenotazione (gestione conflitti)

- Quando un **cameriere** avvia la creazione di un ordine (**BOZZA**) **su una prenotazione**, la **prenotazione entra in stato LOCK** (sessione di editing attiva) per la creazione di **nuove** BOZZA da parte di **altri camerieri** sulla **stessa** prenotazione.
- **Nessun altro cameriere** può creare un nuovo ordine (nuova BOZZA) **su quella prenotazione** finché il lock è attivo. *Una sola sessione di editing attiva per prenotazione* (lato cameriere, per nuove BOZZA) — in altre parole: **nessun parallelismo** di BOZZA sulla stessa prenotazione; altri ordini sulla stessa prenotazione sono possibili **solo in sequenza** nel tempo (vedi anche **Modello Ordini (definitivo)**).
- Il lock **termina** quando:
  - l’ordine passa da BOZZA a **INVIATO**;
  - l’ordine passa da BOZZA a **ANNULLATO**;
  - **timeout di inattività** sulla sessione di lock (**~120 s**): assenza di interazione utente definita (es. salvataggio bozza, invio, annullo) — allo scadere del TTL il **lock viene rilasciato**; la **BOZZA non viene eliminata** con **hard delete** e **resta persistita** nel sistema; la BOZZA **non** è più «in possesso» dell’utente precedente ai fini del lock. **Riacquisizione** della stessa BOZZA da un altro utente autorizzato è ammessa **solo** se la BOZZA è ancora **attiva** ai sensi di **Gestione BOZZA (scadenza, lock, cleanup)** (finestra di validità funzionale legata all’**ultima attività significativa**); se la BOZZA è già **scaduta** o lo diventa al momento del rilascio lock per superamento finestra, **non** è riacquisibile — vedi stessa sezione. **Non** si applica l’annullamento automatico della BOZZA allo scadere del **solo** TTL lock.
- **Lock scaduto — modifiche e invio:** se un utente tenta di **modificare** o **inviare** (`BOZZA` → `INVIATO`) una BOZZA **senza** detenere un **lock valido** sulla prenotazione per quell’ordine, il sistema **rifiuta** l’operazione e richiede la **riacquisizione del lock** (flusso UI/esito errore da allineare a §12 / codici API). Ogni mutazione dopo riacquisizione rientra nell’**atomicità della validazione BOZZA** (**Gestione BOZZA**, **Contratto server-side della BOZZA** — **Fonte di verità, modello di validità e atomicità della BOZZA**).
- **Ownership operativa (BOZZA senza lock):** la BOZZA **senza lock attivo** non ha un **owner operativo**. L’utente che **detiene il lock** è l’unico considerato «owner operativo» della BOZZA. In **assenza di lock**, la BOZZA è considerata **aperta** e **riacquisibile** da qualsiasi utente **autorizzato** (nei limiti di ruolo già definiti in §6 e sezioni collegate). L’eventuale campo **autore/creatore** della BOZZA resta **informazione storica** (audit) ma **non** conferisce **diritti operativi** in assenza di lock.
- **Riacquisizione lock — concorrenza:** in caso di tentativi **concorrenti** di acquisizione del lock sulla stessa prenotazione (es. subito dopo scadenza del lock precedente), il sistema **assegna il lock** al **primo** utente la cui richiesta viene **accettata dal backend**. Le richieste **successive** devono essere **rifiutate** con **errore di lock non disponibile**. L’**assegnazione del lock** è determinata **esclusivamente dal backend** e deve essere gestita in modo **atomico**.
- Il lock è **solo** per fase **BOZZA** / editing cameriere; **non** si applica al tavolo standard come entità né a ordini già **INVIATO** e successivi.
- Il lock **non** sostituisce il **versioning**: **detenere lock valido** **non** rende ammissibile una write su **versione non attuale** (**Versioning / concorrenza reale**).
- Il lock **non** blocca:
  - **visualizzazione** della prenotazione / contesto UI (con etichetta tavolo derivata);
  - **Ordini** (gestione ordini **INVIATO** e successivi);
  - **budget** (calcolo e controlli non dipendono dal lock);
  - flussi **cambusiere** che non competono con la “nuova BOZZA cameriere” sullo stesso lock prenotazione.
- **Owner** può **forzare lo sblocco** della **prenotazione** (rilascio lock; disposizione della BOZZA: annullamento o altro esito documentato) con **audit** completo (**Audit**).

---

## Budget enforcement atomico (hard constraint)

### Obiettivo

- Per ogni **prenotazione** (`reservationId`) nella **stessa serata** (`eventId`), la somma economica degli ordini che **consumano budget** **non può mai superare** il **budget prenotazione** configurato (salvo “illimitato” esplicito come in §5.4). È un **vincolo hard**: nessuno sforamento transitorio ammesso.
- Il vincolo deve reggere con **richieste simultanee**, **retry** client/rete, **doppio click**, **due operatori** sulla stessa prenotazione, **modifica del totale** di un ordine (cambusiere) mentre **un altro** ordine passa a stato che consuma o viene creato/inviato.
- Il sistema **non può** basarsi su un modello “leggo il residuo, poi decido, poi scrivo” **senza** che controllo e scrittura rilevante cadano nello **stesso perimetro atomico** (vedi sotto). Un controllo applicativo **separato** dalla persistenza che muta il consumato è **non conforme** a questa specifica.

### Source of truth

- Il **budget residuo mostrato in UI** (o un campo tipo `budgetRemaining` persistito come valore autonomo “di business”) **non** è la fonte di verità primaria e **non** deve essere il fulcro dell’enforcement.
- Fonte di verità concettuale:
  - **budget totale** della prenotazione per la serata (`budget_prenotazione`);
  - **somma dei `totale` degli ordini** della stessa prenotazione/serata il cui stato **consuma budget** (insieme definito sotto).
- Il residuo è **sempre un derivato**:

```text
budgetResiduo = budget_prenotazione - sommaOrdiniCheConsumanoBudget
```

(Con budget “illimitato”, nessuna soglia; la formula resta concettuale.)

### Stati che consumano budget

- **Consumano budget** (entrano nella `sommaOrdiniCheConsumanoBudget`): stati **`INVIATO`**, **`IN_PREPARAZIONE`**, **`PRONTO`**, **`TERMINATO`**.
- **Non consumano:** **`BOZZA`**, **`ANNULLATO`**.
- **`BOZZA`:** non consuma, così il **lock** prenotazione resta un vincolo di **editing**, non un blocco economico prematuro sull’intero budget. Una **BOZZA scaduta** **non** lascia **alcun** residuo nel consumato: resta **fuori** dalla `sommaOrdiniCheConsumanoBudget` come la BOZZA attiva; solo gli stati **consumanti** già elencati contano.
- **`ANNULLATO`:** escluso dal consumato; l’annullamento **rimuove** l’ordine dal cumulo che conta per il budget.
- **`TERMINATO`:** **continua** a consumare budget (consumo **consolidato** della serata per quella prenotazione, non “restituzione” di capienza).
- **Allineamento con §4:** la macchina a stati documentata in §4 usa oggi **`LETTO`** tra `INVIATO` e `TERMINATO` e **non** nominalizza ancora `IN_PREPARAZIONE` e `PRONTO`. **Fino a estensione dell’enum**, ai fini **solo** del calcolo del consumato si applica: **`LETTO` è incluso nella somma** e **ricopre** concettualmente le fasi che in questa sezione sono distinte come `IN_PREPARAZIONE` e `PRONTO`; quando l’implementazione introdurrà stati espliciti `IN_PREPARAZIONE` / `PRONTO`, la somma userà l’elenco canonico sopra senza cambiare la logica di esclusione BOZZA/ANNULLATO. Questa mappatura è temporanea e rappresenta un **debito tecnico esplicito**: l’enum stati dovrà essere esteso per riflettere le fasi reali (`IN_PREPARAZIONE`, `PRONTO`) **senza** cambiare la logica di consumo.

### Atomicità obbligatoria

- Il **controllo** del vincolo budget e la **scrittura** che crea o aggiorna l’ordine (o che ne cambia lo stato verso / all’interno dell’insieme che consuma, o che ne modifica il `totale` mentre consuma) devono avvenire nello **stesso perimetro atomico**.
- Garanzie ammissibili (equivalenti dal punto di vista della proprietà richiesta), a scelta implementativa:
  - **transazione** con **lock** coerente sull’aggregato rilevante (es. riga prenotazione-serata o documento equivalente), oppure
  - **update condizionale atomico** (es. confronto su totale consumato o su versione budget con un solo round-trip che fallisce se la condizione non regge), oppure
  - altra strategia che dimostri la **stessa assenza di race** tra lettura del consumato e scrittura dell’ordine.
- **Non valido:** `SELECT` del totale consumato (o del residuo) seguito da `INSERT` / `UPDATE` **senza** meccanismo che renda la coppia **atomicamente sicura** rispetto ad altre richieste concorrenti. Tale pattern è **esplicitamente escluso** dalla conformità a questa specifica.
- **Proprietà richiesta:** nessuna interleaving di richieste valide può far sì che lo stato persistente violi `sommaOrdiniCheConsumanoBudget ≤ budget_prenotazione`.

### Creazione / ingresso nello stato che consuma

- Un’operazione che crea un nuovo ordine già in stato che consuma, oppure che fa passare un ordine a uno stato che consuma (es. `BOZZA` → `INVIATO`), è ammessa **solo se**, nel perimetro atomico, vale:

```text
totaleConsumatoAttuale + totaleNuovoOrdine ≤ budget_prenotazione
```

dove `totaleNuovoOrdine` è il `totale` dell’ordine che **entra** nel consumato (o il totale al momento dell’ingresso nello stato che consuma).

- Se la condizione **non** è vera: l’operazione **fallisce**, l’ordine **non** deve risultare creato/transizionato in modo che violi il vincolo, e il backend risponde con errore di dominio coerente (es. **`BUDGET_EXCEEDED`**).

### Modifica ordine (delta)

- In **modifica** del totale di un ordine che **già consuma** budget non si rivaluta “come ordine nuovo isolato”: si applica il **delta** rispetto al totale già conteggiato nel consumato:

```text
delta = nuovoTotaleOrdine - vecchioTotaleOrdine
```

Vincolo nel perimetro atomico:

```text
totaleConsumatoAttuale + delta ≤ budget_prenotazione
```

- Se il totale **diminuisce**, il delta **libera** capienza; se **aumenta**, richiede capienza aggiuntiva. Il controllo resta **atomico** come sopra.

### Caso combinato: modifica + ingresso nello stato che consuma

- Se un ordine:
  - **non consuma ancora budget** (es. `BOZZA`);
  - viene **modificato nel totale**;
  - e nella **stessa operazione** **entra** in uno stato che consuma (es. `INVIATO`),

  allora **non** si applica la logica del **delta**.

- Il controllo deve usare il **nuovo totale completo** dell’ordine, come ingresso **ex novo** nel consumato:

```text
totaleConsumatoAttuale + nuovoTotaleOrdine ≤ budget_prenotazione
```

- Questo caso va trattato **esplicitamente** per evitare:
  - **sottostima** del consumo (bug);
  - **blocchi** non necessari (over-restrictive).

### Annullamento

- Passare un ordine a **`ANNULLATO`** lo **esclude** dal consumato: il budget **non** continua a contare quel `totale`.
- **`TERMINATO`:** **non** libera budget (resta nel consumo consolidato della serata).
- Il budget misura il **consumo economico della serata** per la prenotazione, non il solo numero di ordini “ancora aperti”.

### Retry, doppie richieste, idempotenza

- Tutte le operazioni che possono **consumare budget** (creazione ordine, ingresso in stato che consuma, modifica del `totale` di un ordine che **entra** o **resta** nel consumato) **devono includere** un **identificatore idempotente obbligatorio** (o meccanismo **equivalente** garantito lato backend, unico per richiesta logica nel perimetro definito da §11 / API).
- **In assenza** di tale identificatore (o meccanismo equivalente), l’operazione è da considerarsi **non conforme** a questa specifica.
- L’enforcement budget deve restare **compatibile** con l’**idempotenza** (cfr. §11, §13.4): una stessa richiesta logica **non** deve produrre **doppio** addebito sul budget né **doppio** ordine.
- Retry di rete o doppio submit **non** devono, in caso di replay gestito, incrementare due volte il consumato.

### UI vs server

- La UI può mostrare **budget totale**, **consumato**, **residuo** (derivati): sono **informativi** e possono essere **stale** rispetto al server.
- La **decisione** di ammettere o rifiutare create/modifica/stato è **solo server-side**; il frontend **non** è meccanismo di enforcement del budget.
- Il server **può rifiutare** anche se la UI mostrava ancora capienza, se nel frattempo un’altra operazione valida ha occupato budget.

### Errori di dominio (riferimento)

- **`BUDGET_EXCEEDED`** — superamento del vincolo nel perimetro atomico.
- **`IDEMPOTENCY_REPLAY`** — replay di una richiesta già applicata (nessun effetto aggiuntivo sul budget; cfr. §13.5).
- **`ORDER_ALREADY_PROCESSED`** (o equivalente semantico) — richiesta duplicata riconosciuta oltre l’idempotenza, senza doppio consumo.
- **`ORDER_VERSION_CONFLICT`** / **`SCRITTURA_STANTIA`** (o equivalente) — scrittura rifiutata per **versione/stale** rispetto allo stato corrente dell’ordine (**Versioning / concorrenza reale**); utile quando la modifica budget-atoms interagisce con mutazioni ordine versionate.

### Anti-ambiguità

- Il budget è definito **a livello di prenotazione** (`reservationId`), **non** a livello di tavolo fisico.
- Tutte le regole di enforcement di questa sezione si applicano a questo **perimetro** (stessa prenotazione / stessa serata ove pertinente).
- Estensioni future (es. budget per tavolo fisico o condiviso tra più prenotazioni) sono **fuori scope** di questa versione e **non** devono condizionare l’implementazione corrente.
- Il budget prenotazione è un **hard limit**.
- **Non** sono ammessi sforamenti “temporanei” o correzioni successive fuori da transazioni di compensazione esplicitamente fuori scope ordine normale.
- **Non** è valido un enforcement **solo** lato frontend.
- **Non** è valido un controllo applicativo **non atomico** rispetto alla scrittura che muta ordine o consumato.
- Il sistema **deve** garantire coerenza **anche sotto concorrenza** reale.

---

## Gestione BOZZA (scadenza, lock, cleanup)

### Natura della BOZZA

- La **BOZZA** è uno **stato transitorio** di **editing**, non un ordine operativo per la Ordini.
- Esiste per consentire a un utente **autorizzato** di comporre o modificare un ordine **prima** dell’invio (`BOZZA` → `INVIATO` o equivalente).
- Fino a tale transizione la BOZZA **non** è un ordine **operativo** per la coda Ordini (nessuna presa in carico come ordine inviato, nessun flusso `INVIATO` / `LETTO` / `TERMINATO` sulla bozza).
- La BOZZA **non consuma budget** (cfr. **Budget enforcement atomico**); anche se i contenuti sono “completi”, resta **fuori** dalla `sommaOrdiniCheConsumanoBudget`.
- La BOZZA **non** deve comparire nelle **viste operative standard** dove si elencano **solo** ordini inviati / in lavorazione / terminati (**OrdiniSerata** default §2.1); può comparire **solo** in viste coerenti con **editing** e **permessi** (es. contesto prenotazione cameriere, flussi di creazione).
- Il punto di massima fragilità del dominio: abbandono schermata, refresh, chiusura browser, perdita connessione, **lock orfani**, dati incompleti, retry tardivi. Richiede **regole di scadenza e cleanup esplicite** sotto.

### Stati e distinzione concettuale

#### BOZZA attiva

BOZZA ancora **valida** per editing o invio secondo la **valutazione canonica lato server** (cfr. **Fonte di verità, modello di validità e atomicità della BOZZA**): entro la **finestra di validità** definita sotto; per **modifica/invio** vale anche la detenzione di **lock valido** ove richiesto da **Lock prenotazione**. La UI e il client **non** determinano la **validità**.

#### BOZZA scaduta

BOZZA **non** più valida per proseguire il lavoro secondo la **stessa valutazione canonica lato server** (regole di tempo e lock di questa sezione). **Non** è modificabile, **non** è inviabile, **non** consuma budget, **non** partecipa ai conteggi operativi. La persistenza del record con `status` ancora `BOZZA` è ammessa **solo** con **semantica** di bozza **scaduta** (metadato esplicito **`bozzaScaduta`** / **`draftExpired`** o equivalente **oppure** stato dedicato **`BOZZA_SCADUTA`** se introdotto in implementazione): l’importante è che il **comportamento dominio** sia identico a “bozza chiusa”. La **marcatura persistita** di scadenza, se presente, è **derivata** dalla valutazione canonica, **non** condizione necessaria per considerare la BOZZA scaduta (cfr. stessa sottosezione **Fonte di verità**).

- Una BOZZA valutata come **scaduta** dal server deve essere **sempre esposta in modo coerente** con tale stato, **indipendentemente** dalla presenza o meno di una marcatura persistita (flag, metadato o stato dedicato).
- **Non ammesso** esporre una BOZZA come **apparentemente attiva** quando, secondo la valutazione canonica lato server, risulta già **scaduta**.
- Ogni **risposta server** che include una BOZZA deve riflettere la **valutazione canonica** della sua validità, evitando **rappresentazioni fuorvianti** per il client.

#### Ordine annullato

Record in stato **`ANNULLATO`** per **azione autorizzata** di annullamento (§7). **Non** coincide con **BOZZA scaduta** (nessun atto di annullamento; evento di dominio diverso, audit diverso).

#### Ordine inviato / operativo

Ordine uscito da BOZZA **attiva** ed entrato in **`INVIATO`** (e seguenti). È il soggetto del flusso operativo Ordini.

**Divieti di confusione:**

- **Scadenza BOZZA ≠ annullamento.**
- **BOZZA scaduta ≠ ordine inviato** e **non** entra nello **storico operativo** come ordine lavorato dalla Ordini.
- BOZZA scaduta: ammessa **tracciabilità** audit/debug; **vietato** trattarla come ordine operativo aperto o come `ANNULLATO` senza transizione esplicita a `ANNULLATO` ove prevista da policy.

### Timeout e finestra di validità della BOZZA

- Ogni BOZZA ha una **finestra massima di validità** misurata sull’**ultima attività significativa** (non sul solo `createdAt` salvo prima attività).
- Superata la finestra, la BOZZA è **scaduta**: **non** riutilizzabile come bozza ancora valida; **non** modificabile né inviabile in quel ruolo.
- La durata **`T_bozza`** (secondi/minuti) è **configurabile** a livello applicativo / tenant; deve essere **documentata** in implementazione ed essere **≥** il TTL del lock (**~120 s**) o coerente con esso in modo che la scadenza lock **non** prolunga indefinitamente una BOZZA oltre la logica di validità.
- Riferimento temporale obbligatorio: **`ultimaAttivitàSignificativa`** (timestamp server), aggiornato solo come da sotto.

### Relazione lock ↔ ciclo vita BOZZA

- Il **lock** protegge l’**editing esclusivo** della BOZZA su prenotazione; ha **TTL tecnico** propri (**~120 s** inattività sessione lock).
- La BOZZA ha **validità funzionale** propria (**`T_bozza`** dall’ultima attività significativa). **Lock e validità bozza non sono identici.**
- **Scadenza lock:** l’utente perde **ownership operativa esclusiva** (cfr. **Lock prenotazione**). La BOZZA **non** resta “aperta all’infinito”: se `now > ultimaAttivitàSignificativa + T_bozza`, alla scadenza del lock (o alla prima valutazione successiva) la BOZZA diventa **scaduta**; **nessuna** zona grigia “modificabile senza owner”.
- Se al rilascio lock la BOZZA è **ancora entro** `T_bozza`, un altro utente autorizzato può **riacquisire** il lock e continuare (**Lock prenotazione** + questa sezione). Se **fuori** da `T_bozza`, **nessuna** riacquisizione: solo **nuova BOZZA** o altro flusso esplicito.
- **Vietato:** due utenti che operano come se avessero entrambi editing valido sulla stessa BOZZA; BOZZA eterna per assenza di chiusura; lock scaduto presentato come ancora **attivo**.

### Ultima attività significativa

Aggiornano **`ultimaAttivitàSignificativa`** **solo** azioni che mutano il contenuto o l’impegno reale sulla bozza:

- aggiunta / rimozione riga (`OrderItem`);
- modifica quantità o note di riga;
- modifica di campi dell’ordine rilevanti per il totale o per il business (ove presenti);
- **salvataggio esplicito** della BOZZA (submit “salva bozza”);
- **rinnovo lock** solo se è un’operazione **esplicita** e **tracciata** lato server prevista dal prodotto (altrimenti il lock segue solo le regole TTL esistenti).

**Non** aggiornano la validità (e **non** “resuscitano” una BOZZA scaduta): refresh pagina senza mutazione, polling, lettura passiva, sola riapertura schermata senza write, traffico tecnico o UI rumorosa.

### Effetti della scadenza

- BOZZA **scaduta**: **non** modificabile; **non** inviabile; **non** in consumo budget; **non** in liste operative standard Ordini; **nessuna** notifica operativa come per ordine inviato.
- Ogni **lock** associato è **decaduto** / assente per effetto dominio; tentativi di scrittura successivi: **falliscono** con errore di dominio **stabile** (es. **`BOZZA_SCADUTA`**, **`BOZZA_NON_EDITABILE`**, **`INVIO_NON_CONSENTITO_SU_BOZZA_SCADUTA`** — cfr. §13.5).
- **Vietato** “resuscitare” la BOZZA scaduta per: retry HTTP tardivo, doppio click, refresh, richieste duplicate, replay idempotente che implicherebbe mutazione oltre lo stato già valutato scaduto (il replay restituisce esito coerente **senza** riattivazione).
- Per ripartire: **nuova BOZZA** o percorso esplicito documentato; **non** transizione implicita a stato operativo.

### Cleanup logico vs hard delete

- **Cleanup logico (obbligatorio per correttezza):** marcatura / riconoscimento server-side che la BOZZA è **scaduta** ed **esclusione** da flussi operativi, conteggi, notifiche. La correttezza del dominio **non** dipende da **hard delete**.
- **Hard delete / purge:** opzionale, housekeeping tecnico **successivo**; **non** condizione della verità operativa immediata.
- Allineamento al modello **soft** / tracciamento già usato per `ANNULLATO`: niente cancellazione fisica come comportamento **principale** del dominio.

### Cleanup opportunistico e pianificato

- **Opportunistico:** su ogni richiesta che legge o muta una BOZZA o una lista ordini, il server **valuta** se la BOZZA risulta scaduta secondo timestamp e regole; se sì, applica **subito** la semantica di scadenza (senza attendere job). Questa valutazione è parte della **lazy evaluation canonica** (cfr. **Fonte di verità, modello di validità e atomicità della BOZZA**).
- **Pianificato (job / scheduler):** riduce record “sporchi” o ritardi di marcatura; **non** definisce la validità: una BOZZA scaduta è scaduta **al momento della valutazione corretta dei tempi**, anche **prima** che passi il job.
- **Vietato** dipendere **solo** dal job per considerare scaduta una BOZZA.

### Idempotenza e richieste tardive (BOZZA)

- I **criteri deterministici** per richieste tardive, duplicate e fuori finestra, e il divieto di riattivazione, sono definiti in **Regola deterministica per richieste tardive, duplicate o fuori finestra** (sottosezione **Fonte di verità, modello di validità e atomicità della BOZZA**).
- Idempotenza e chiave idempotente: **non** convertono una BOZZA già valutata **scaduta** in successo di invio né **sanano** lock decaduti; replay restituisce esito coerente **senza** mutazione implicita (cfr. §13.4, §13.5).

### Casi limite (regole)

1. **Browser chiuso dopo item aggiunti, utente assente:** al superamento `T_bozza` dall’**ultima attività significativa**, BOZZA → **scaduta** al primo touch server o job; nessun ordine operativo creato implicitamente.
2. **Lock perso, salvataggio dopo minuti:** se lock assente e operazione richiede lock → rifiuto **`LOCK_NON_VALIDO`** / richiesta riacquisizione; se nel frattempo `T_bozza` superato → **`BOZZA_SCADUTA`**, nessun salvataggio come BOZZA attiva.
3. **Due utenti dopo decadenza lock:** **una** sola riacquisizione lock vincente (atomico, § Lock); l’altra rifiutata; se bozza già scaduta, **entrambe** rifiutate per scadenza.
4. **Retry invio dopo scadenza:** **nessun** `INVIATO`; **`BOZZA_SCADUTA`** / **`INVIO_NON_CONSENTITO_SU_BOZZA_SCADUTA`**.
5. **UI cache vs server:** la UI **deve** allinearsi alla risposta server; se server dichiara scaduta, la schermata **non** può trattare la BOZZA come attiva senza nuova creazione/acquisizione valida (**Punto canonico di verità**, **Regola deterministica per richieste tardive**).
6. **Job non ancora passato:** alla lettura o write, il server **valuta** canonicamente (lazy) e applica semantica scaduta; il job **non** è condizione della verità (**Modello di validità: lazy canonico**).
7. **Item su BOZZA scaduta:** restano **allegati al record** bozza scaduta; **non** compaiono come ordine attivo né nel consumo budget; nessun merge implicito verso nuovo ordine.
8. **Scadenza mentre l’utente è sulla schermata editing:** al tentativo di azione successiva, il server **rifiuta** con codice stabile; la UI mostra stato **scaduto** e richiede **nuova BOZZA** o uscita — nessun submit silenzioso.

### Storico, audit, visibilità

- BOZZA scaduta: ammessa in **audit** / tracciamento tecnico / viste diagnostiche **distinte** dalla operatività.
- **Viste operative standard** Ordini: **non** devono confondere BOZZA scaduta con ordine **operativo**, **aperto** o **`ANNULLATO`**.
- Storico utente/manager: deve **distinguere** tra ordine **annullato**, ordine **operativo**, **BOZZA scaduta** (etichetta esplicita, non generica “ordine”).

### Principio anti-zombie

Il sistema **non** deve lasciare in circolazione:

- BOZZE **senza** owner chiaro ma **ancora** trattate come editabili;
- lock **scaduti** presentati come **attivi**;
- righe di BOZZA **scaduta** nei **conteggi** operativi o nel **budget**;
- BOZZE **scadute** come ordini “**aperti**” in coda Ordini;
- transizioni **implicite** da BOZZA scaduta a **`INVIATO`** o stati consumanti;
- stato **stale** client che **contraddice** la scadenza già valutata dal server.

### Fonte di verità, modello di validità e atomicità della BOZZA

#### Punto canonico di verità

- La **validità** della BOZZA (**attiva** vs **scaduta**) è determinata **esclusivamente lato server**, alla ricezione di ogni operazione **rilevante** (lettura che alimenta decisioni operative, ogni **scrittura**, invio, acquisizione lock ove applicabile).
- **Non** sono fonte di verità sulla validità: client, UI, canale **realtime**, cache locale, polling, refresh pagina, stato del browser.
- In caso di divergenza tra ciò che mostra il client e ciò che determina il server, **prevale sempre il server**. Il client **deve** riallinearsi al responso (inclusi errori di dominio stabili).
- **Vietato** presumere, prolungare, riattivare o confermare autonomamente la validità di una BOZZA **solo** lato client.
- **BOZZA attiva** e **BOZZA scaduta** sono sempre il risultato della **valutazione canonica server**, **mai** di inferenze UI.
- Ogni **risposta server** che può influenzare **decisioni operative** (abilitazione azioni, stato visualizzato, possibilità di modifica o invio) deve **già** riflettere la valutazione canonica della validità della BOZZA. **Non ammesso** esporre dati che richiedano al client di **inferire autonomamente** se una BOZZA è ancora valida.

#### Modello di validità: lazy canonico; materializzazione derivata

- La validità segue un modello di **valutazione lazy canonica lato server**: su ogni operazione rilevante il server applica le regole di tempo, lock e stato e decide se la BOZZA è **attiva** o **scaduta**.
- Una BOZZA **non** diventa valida o invalida **perché** è passato un job schedulato. Il job **non** costituisce la verità del dominio.
- Una BOZZA si considera **scaduta** nel **istante** in cui, alla valutazione canonica, risulta oltre la finestra di validità (`ultimaAttivitàSignificativa`, `T_bozza`, regole lock di questa sezione): **indipendentemente** dall’esecuzione o meno del job di cleanup.
- Il job di cleanup può **marcare**, **consolidare**, **ridurre sporcizia tecnica**; **non** definisce retroattivamente se la BOZZA era già scaduta al momento di una richiesta precedente.
- Un eventuale flag o record persistito “scaduta” è **materializzazione tecnica derivata** dalla valutazione canonica, **non** prerequisito perché il server tratti la BOZZA come scaduta in una nuova richiesta.
- **Vietato** il ragionamento: “finché il job non passa, la BOZZA è ancora viva” o “finché non è marcata fisicamente, è ancora utilizzabile”.

#### Atomicità della validazione BOZZA nelle operazioni di scrittura

- Ogni operazione che **modifica** una BOZZA o **tenta l’invio** deve, nello **stesso passaggio decisionale e di persistenza** lato server (unica unità logica di commit), in quest’ordine concettuale: verifica dello **stato** record; verifica **validità temporale** (valutazione canonica); verifica **lock** ove obbligatorio per quell’operazione; verifica **versione attesa** ove obbligatoria (**Versioning / concorrenza reale**); **applicazione della mutazione** solo se **tutte** le condizioni risultano vere **in quel momento**.
- **Non ammesso:** leggere la BOZZA come valida, **poi** scrivere in un secondo momento **assumendo** ancora valida la lettura precedente, salvo garanzia **formalmente equivalente** a un’unica decisione atomica (stessa proprietà: nessuna finestra tra check e write).
- **Vietate** finestre grigie: check e mutazione **non** sono due momenti indipendenti riutilizzabili; **vietata** la fiducia su validazione effettuata lato client o su stato letto dal client come base della write.
- Due richieste **concorrenti** o quasi concorrenti **non** devono produrre esiti **incoerenti** rispetto allo stato effettivo della BOZZA (una sola evoluzione coerente; rifiuti stabili altrimenti).
- Il controllo di validità della BOZZA e la write costituiscono **un’unica decisione coerente** lato server.
- La validità della BOZZA deve essere verificata rispetto allo **stato corrente al momento della scrittura**, e **non** rispetto a una **lettura precedente** riutilizzata. Qualsiasi modello che basi la write su una validazione effettuata in un **momento precedente** è da considerarsi **non conforme**.

#### Regola deterministica per richieste tardive, duplicate o fuori finestra

- Una richiesta pervenuta **dopo** che la BOZZA risulta **scaduta** alla valutazione canonica è sempre trattata come operazione su BOZZA **non più valida**.
- Una richiesta **tardiva** **non** può: riattivare la BOZZA; prorogarne implicitamente la validità; convertirla in ordine **operativo**; sanare un lock decaduto; produrre **auto-recupero** implicito; creare implicitamente una **nuova** BOZZA; riaprire automaticamente la stessa; applicare **fallback silenzioso**; eseguire transizione **automatica** verso stato operativo.
- Richiesta **duplicata** di invio dopo scadenza: **fallisce** in modo **stabile** e **deterministico** (stesso codice / stessa semantica per la stessa condizione), **senza** `INVIATO`.
- Richiesta di **modifica** con lock **non** valido o con BOZZA già **scaduta**: **fallisce** in modo **stabile** e **deterministico**; **nessun** effetto parziale sulle righe.
- Se il client mantiene una vista **cache/stantia** di BOZZA **attiva** mentre il server la considera **scaduta**, ogni **write** del client **deve** essere **rifiutata** con esito semanticamente coerente (**`BOZZA_SCADUTA`**, **`BOZZA_NON_EDITABILE`**, **`INVIO_NON_CONSENTITO_SU_BOZZA_SCADUTA`**, **`LOCK_NON_VALIDO`** / equivalenti §13.5); la UI **deve** riallinearsi, **senza** submit silenzioso.
- Se il client invia mutazione su **versione non più attuale** (contenuto o stato diverso da quello letto), la write **deve** fallire con errore di **concorrenza / versione** distinto (**`SCRITTURA_STANTIA`** / **`ORDER_VERSION_CONFLICT`**, **`VERSIONE_ATTESA_MANCANTE`** ove applicabile — **Versioning / concorrenza reale**), **non** con successo silenzioso o merge implicito.

#### Coerenza tra operazioni concorrenti

- Operazioni **concorrenti** o **quasi concorrenti** sulla stessa BOZZA **non** devono produrre esiti che **violano** le regole di validità e transizione definite per la BOZZA.
- Il sistema deve garantire che **due** richieste **simultanee** **non** generino stati **incoerenti** (es. modifica accettata e invio rifiutato per la stessa condizione temporale, o viceversa in modo **non deterministico**).
- In presenza di concorrenza, l’esito deve essere determinato in modo **coerente** con lo **stato reale** della BOZZA al momento della **valutazione**, **senza** dipendere dall’**ordine accidentale** di arrivo delle richieste lato client.
- **Lost update** su contenuto o stato dell’ordine è **vietato**: ove applicabile il **versioning** (**Versioning / concorrenza reale**), una sola mutazione coerente **vince**; le altre **falliscono** con errore **stabile** di versione o stato.

#### Conseguenze sugli errori (BOZZA / lock)

- Gli esiti per BOZZA scaduta, non editabile, invio non consentito, lock non valido devono essere **stabili**, **distinguibili**, **non generici**, utili a UI, policy di retry e debug; **aggiungere** distinzione da **`VERSIONE_ATTESA_MANCANTE`**, **`SCRITTURA_STANTIA`** / **`ORDER_VERSION_CONFLICT`** ove la mutazione richiede **versione attesa** (**Versioning / concorrenza reale**).
- Una richiesta tardiva su BOZZA scaduta **non** risponde con esiti **ambigui** o “best effort” che lascino incerto se l’operazione sia riuscita.
- I codici suggeriti in §13.5 (**`BOZZA_SCADUTA`**, **`LOCK_NON_VALIDO`**, **`BOZZA_NON_EDITABILE`**, **`INVIO_NON_CONSENTITO_SU_BOZZA_SCADUTA`**, oltre a **`RESERVATION_LOCKED_BY_DRAFT`** ove pertinente, e le categorie **versione** in **Versioning / concorrenza reale**) realizzano questa distinzione concettuale; i nomi effettivi restano allineati alla convenzione API Tavó.

### Anti-ambiguità

- **Lock valido** e **BOZZA attiva** **non** implicano **versione attesa** ancora valida: il **versioning** resta obbligatorio ove previsto (**Versioning / concorrenza reale**).
- La BOZZA **non** è un ordine operativo Ordini fino a transizione esplicita consentita.
- La **scadenza** **non** è **annullamento** (`ANNULLATO`).
- Il **cleanup logico** precede e basta per la correttezza; il **cleanup fisico** è accessorio.
- Il **job schedulato** **rileva** / normalizza lo sporco, **non** definisce retroattivamente la validità temporale della BOZZA.
- **Nessuna** richiesta tardiva **riattiva** implicitamente una BOZZA **scaduta**.
- La BOZZA **non** resta valida **fino al passaggio** del job di cleanup.
- La BOZZA **non** diventa scaduta **solo** quando viene marcata fisicamente come tale: la scadenza è **già** efficace alla valutazione canonica, con o senza marcatura persistita.
- La validità della BOZZA **non** è decisa dal client.
- Una richiesta tardiva **non** modifica la validità della BOZZA: la **subisce**.
- La verifica di validità e la scrittura **non** sono due momenti indipendenti per il server.
- **Nessuna** BOZZA scaduta può essere riattivata implicitamente da retry, doppio submit, refresh o cache locale.
- La validità della BOZZA **non** può essere determinata su una **lettura precedente**: è **sempre** valutata rispetto allo **stato corrente al momento della write**.
- L’**esposizione** lato server **non** può risultare **incoerente** con la valutazione canonica della BOZZA.
- Operazioni **concorrenti** **non** possono produrre esiti che **violano** le regole di validità o transizione della BOZZA.
- I **vincoli operativi** su **tutti** gli entrypoint server che leggono o mutano la BOZZA sono ricapitolati nel **Contratto server-side della BOZZA**.

---

## Contratto server-side della BOZZA

### Scopo e boundary

- Questa sezione definisce il **contratto server-side** per tutte le operazioni che **leggono** o **mutano** una BOZZA in ambito **operativo** del modulo Ordini / OrdiniSerata.
- Il contratto disciplina: **precondizioni**; **controlli canonici** server; **esiti ammessi**; **transizioni** coerenti con §4 e **Gestione BOZZA**; **errori stabili**; **invarianti** di dominio.
- **Nessun** percorso server (handler, servizio, job, processo asincrono) che tocchi la BOZZA in senso operativo può **aggirare** queste regole o applicarne di **divergenti**.
- Il **server** è l’**unica autorità** su: validità (**attiva** / **scaduta**); editabilità; inviabilità; scadenza; effetti su lock, budget e flussi operativi.
- Il **client** **non** determina e **non** anticipa in modo **autoritativo** queste decisioni.

### Operazioni server che toccano la BOZZA

Le operazioni server **rilevanti** includono almeno:

1. creazione BOZZA  
2. lettura BOZZA singola  
3. lettura di **liste** che possono includere BOZZA  
4. acquisizione lock (prenotazione / sessione editing BOZZA)  
5. riacquisizione lock  
6. modifica BOZZA (contenuto / righe)  
7. invio BOZZA (`BOZZA` → `INVIATO` o equivalente)  
8. annullamento verso `ANNULLATO` ove ammesso da §7 su record in **BOZZA**  
9. cleanup **opportunistico**  
10. cleanup **pianificato**  
11. valutazione canonica in **letture** che alimentano **decisioni operative** (abilitazioni, composizione UI server-driven, aggregati che guidano azioni)

Per **ogni** operazione della lista, l’implementazione server deve definire in modo **unico** rispetto a questo contratto:

- **input identificativi minimi** (`tenantId`, `eventId`, `orderId` / `reservationId`, contesto utente, idempotenza ove obbligatoria, versione ordine ove usata);  
- **precondizioni obbligatorie** (serata aperta, permessi §6, lock ove richiesto, BOZZA **attiva** ove richiesto);  
- **verifica canonica** dello stato e della validità temporale **nello stesso perimetro** della decisione (cfr. **Atomicità della validazione BOZZA** in **Gestione BOZZA**);  
- **esito positivo** univoco (record aggiornato, transizione esplicita, payload coerente con validità esposta);  
- **errori stabili** in caso di fallimento (cfr. **Error model server-side della BOZZA** sotto);  
- **effetti collaterali ammessi** (aggiornamento `ultimaAttivitàSignificativa`, lock, audit);  
- **effetti collaterali vietati** (riattivazione BOZZA scaduta, transizione implicita a operativo, doppio consumo budget, esposizione incoerente).

### Regole normative per operazione

#### a) Creazione BOZZA

- **Ammessa** solo con serata **aperta**, prenotazione valida, permessi §6, assenza di violazione del **parallelismo BOZZA** / lock prenotazione già definito.
- **Produce** record ordine in stato **BOZZA** (semantica **attiva** alla nascita) con vincoli §3, §5 e lock come da **Lock prenotazione**.
- **Non** entra nel consumo budget (**Budget enforcement atomico**).
- **Non** genera effetti operativi Ordini (nessun ingresso in coda come `INVIATO` senza invio esplicito).
- **Non** crea una seconda BOZZA **attiva** concorrente sulla stessa prenotazione ove il dominio la vieta.

#### b) Lettura BOZZA singola

- La **risposta** deve riflettere la **valutazione canonica** di validità (**attiva** / **scaduta**) al momento della lettura.
- **Vietato** esporre la BOZZA come **operativamente attiva** se risulta **scaduta** alla stessa valutazione.
- La lettura **non** proroga la validità (nessun effetto su `ultimaAttivitàSignificativa` salvo operazioni esplicitamente elencate in **Gestione BOZZA**).
- Assenza di **marcatura persistita** di scadenza **non** autorizza rappresentazione **fuorviante**: la semantica resta quella della valutazione canonica.

#### c) Lettura liste

- Le BOZZA **attive** compaiono **solo** nei **contesti** già ammessi (es. contesto prenotazione cameriere, creazione, policy esplicita §2.1).
- Le BOZZA **scadute** **non** compaiono come **ordini operativi** né contaminano viste operative **standard** OrdiniSerata.
- Il **server** classifica ogni voce in lista secondo la **semantica canonica**; il client **non** deve **dedurre** attivo/scaduto da dati grezzi non semanticizzati.
- Le liste restituite per viste **operative** devono rispettare i **filtri** di stato di §2.1.

#### d) Acquisizione e riacquisizione lock

- Lock **acquisibile** solo se la BOZZA è **ancora attiva** e **riacquisibile** secondo **Gestione BOZZA** e **Lock prenotazione** (`T_bozza`, concorrenza atomica).
- Lock scaduto **non** implica **`ANNULLATO`**.
- **Riacquisizione** su BOZZA già **scaduta**: **vietata**; esito di rifiuto stabile.
- Il lock **non** estende retroattivamente una BOZZA oltre la **finestra di validità** già trascorsa.

#### e) Modifica BOZZA

- **Ammessa** solo su BOZZA **attiva**.
- Richiede **compatibilità** di stato, **lock valido** ove la specifica lo impone, **atomicità** check + write (**Gestione BOZZA**).
- Su BOZZA **scaduta**: **vietata**; nessuna mutazione contenuto.
- **Vietate** transizioni implicite verso stato **operativo**; **vietata** la “resurrezione” di validità.

#### f) Invio BOZZA

- **Ammesso** solo su BOZZA **attiva** con **tutte** le precondizioni vere **al momento** della write (lock, budget atomico, permessi).
- **Produce** transizione esplicita verso **`INVIATO`** (e lock rilasciato come da specifica).
- Su BOZZA **scaduta** o lock **non valido** ove richiesto: **vietato**; errore stabile.
- **Retry tardivo** su BOZZA già **scaduta**: **nessun** `INVIATO`.

#### g) Annullamento (record in BOZZA)

- **`ANNULLATO`** è **transizione di business esplicita**; **non** equivale alla **scadenza** BOZZA.
- L’annullamento **non** sostituisce il **cleanup** semantico della BOZZA scaduta.
- **Vietato** usare **`ANNULLATO`** come **sostituto** della **scadenza** BOZZA: la scadenza è evento di dominio distinto; passaggio a **`ANNULLATO`** dalla BOZZA avviene **solo** con **transizione esplicita** ammessa da §4/§7.

#### h) Cleanup opportunistico

- Alla **lettura** o **mutazione** rilevante, il server **applica** la semantica di **scadenza** ove i criteri canonici sono soddisfatti (**lazy**).
- Il cleanup opportunistico **non** “crea” la scadenza nel tempo: **materializza** o **allinea** la rappresentazione a una scadenza **già** sussistente per le regole di dominio.
- Può aggiornare flag tecnici **derivati**; **vietato** riattivare, sanare o alterare il flusso operativo in modo indebito.

#### i) Cleanup pianificato

- Funzione di **housekeeping** e **normalizzazione** della rappresentazione tecnica.
- **Non** fissa l’**istante** in cui la BOZZA diventa scaduta per il dominio.
- La **correttezza funzionale** **non** può **dipendere** unicamente dal job.
- Ritardo del job **non** proroga la validità: alla successiva valutazione canonica la BOZZA resta **scaduta** se i criteri lo impongono.

#### l) Valutazione operativa in lettura

- Ogni lettura server usata per **decisioni operative** deve includere o implicare payload **già** coerente con **attivo** / **scaduto** e con lock ove pertinente.
- **Vietato** obbligare il client a **inferire** la validità da campi non esplicitati.
- La rappresentazione è **semanticamente completa** rispetto alle azioni che il product intende offrire su quella risposta.

### Matrice delle transizioni consentite (BOZZA e lock)

| Stato di partenza (semantica server) | Operazione richiesta | Condizioni necessarie | Esito se valide | Se condizioni non valide |
|--------------------------------------|------------------------|------------------------|-----------------|---------------------------|
| BOZZA **attiva** | Modifica contenuto | Lock valido ove richiesto; entro `T_bozza`; **versione attesa** valida; atomicità check+write (incluso versioning — **Versioning / concorrenza reale**) | BOZZA **attiva** aggiornata | `BOZZA_NON_EDITABILE` / `LOCK_NON_VALIDO` / `BOZZA_SCADUTA` / stato incompatibile / **`VERSIONE_ATTESA_MANCANTE`** / **`SCRITTURA_STANTIA`** / **`ORDER_VERSION_CONFLICT`** (categorie **Error model server-side della BOZZA** e **Versioning / concorrenza reale**) |
| BOZZA **attiva** | Invio | Lock valido; budget atomico; permessi; **versione attesa** valida; atomicità | `INVIATO` (operativo) | `INVIO_NON_CONSENTITO_*` / `BUDGET_EXCEEDED` / `LOCK_NON_VALIDO` / `BOZZA_SCADUTA` / **`VERSIONE_ATTESA_MANCANTE`** / **`SCRITTURA_STANTIA`** / **`ORDER_VERSION_CONFLICT`** |
| BOZZA **attiva** | Perdita / scadenza **solo lock** (TTL) | Entro `T_bozza` | BOZZA **attiva** senza lock; riacquisizione possibile | — |
| BOZZA **attiva** | Superamento finestra `T_bozza` (valutazione) | — | BOZZA **scaduta** (semantica canonica) | — |
| BOZZA **scaduta** | Modifica | — | — | `BOZZA_SCADUTA` / `BOZZA_NON_EDITABILE` |
| BOZZA **scaduta** | Invio | — | — | `BOZZA_SCADUTA` / `INVIO_NON_CONSENTITO_SU_BOZZA_SCADUTA` |
| BOZZA **scaduta** | Riacquisizione lock | — | — | `BOZZA_SCADUTA` (o equivalente: non disponibile) |
| `INVIATO` / `LETTO` / `TERMINATO` | Operazione come su **BOZZA** (salvataggio bozza / invio bozza) | — | — | Stato **incompatibile** con operazione BOZZA (`ORDER_NOT_MODIFIABLE` / categoria dedicata) |
| `ANNULLATO` | Qualsiasi mutazione BOZZA / invio bozza | — | — | `ORDER_ALREADY_ANNULLED` / non modificabile |
| BOZZA **attiva**, lock scaduto, **entro** `T_bozza` | Riacquisizione lock + poi modifica | Concorrenza risolta; permessi | Lock attivo; modifica consentita | `LOCK_NON_VALIDO` / `RESERVATION_LOCKED_BY_DRAFT` / conflitto concorrente |
| BOZZA, lock scaduto, **oltre** `T_bozza` | Qualsiasi recupero come **attiva** | — | — | `BOZZA_SCADUTA`; solo **nuova** BOZZA o percorsi espliciti |

*Nota:* la modifica **contenuto** degli ordini **operativi** da **cambusiere** segue §6.2 e **non** passa dalla semantica “modifica BOZZA”.

### Error model server-side della BOZZA

- Gli errori BOZZA devono essere **stabili**, **semanticamente distinti**, **non generici**, utili a UI, policy di **retry**, **audit** e **debug**.
- **Categorie obbligatorie** (nomi API allineati a Tavó o mappati 1:1): **BOZZA scaduta**; **BOZZA non editabile**; **lock non valido / lock richiesto**; **invio non consentito**; **stato incompatibile** con l’operazione; **risorsa non trovata o non più disponibile** (ove applicabile); **richiesta tardiva non riattivabile**; **esito concorrente incompatibile** (coerente con **Coerenza tra operazioni concorrenti**).
- Richiesta **tardiva**: **vietati** messaggi **ambigui** o risposte **best effort** che lascino dubbio su successo o fallimento.
- **Retry** su BOZZA **scaduta**: stesso **fallimento** deterministico; **vietato** collassare categorie distinte in un unico “errore di validazione” generico.
- Conflitti di **versione** / **scrittura stantia** restano **categorie distinte** da lock e validità BOZZA (**Versioning / concorrenza reale** — **Error model della concorrenza reale**).

### Invarianti server-side (vietato violare)

- BOZZA **scaduta**: **non** modificabile; **non** inviabile; **non** in consumo budget; **non** come ordine **operativo** in viste standard.
- **Nessuna** write su BOZZA basata su validità **letta in precedenza** fuori dal perimetro atomico della write.
- **Nessuna** risposta **operativa** che esponga come **attiva** una BOZZA che il server valuta **scaduta**.
- **Nessuna** richiesta tardiva **riattiva** implicitamente una BOZZA.
- **Nessuna** operazione **concorrente** con esito che **viola** validità o transizioni.
- **Cleanup logico** sufficiente alla correttezza; **cleanup fisico** accessorio.
- **Job** di cleanup **non** costitutivo della verità di dominio.

### Boundary backend canonico

- La logica canonica di **validità BOZZA**, **lock**, **transizioni** e **cleanup** deve risiedere in un **unico perimetro** server-side coerente (stesso contratto, stesse regole). Le regole di **versione attesa** e **concorrenza reale** sulle mutazioni ordine sono in **Versioning / concorrenza reale** e **non** possono essere **contraddette** da entrypoint alternativi sulla **stessa** mutazione.
- **Vietato** duplicare nel backend logiche **divergenti** sulla validità della BOZZA **o** sul **versioning** delle mutazioni coperte.
- **Handler**, **job**, **processi asincroni** e **servizi di lettura/scrittura** rispettano **lo stesso** contratto; possono **orchestrare**, **non** **ridefinire** il dominio.
- Il **layer di persistenza** **non** è autorità semantica sullo stato BOZZA: la semantica è **sempre** applicata dal **perimetro** che implementa questo contratto.
- Gli entrypoint che mutano o espongono la BOZZA devono rispettare anche il **Mapping operativo API / server flow della Ordini** (stessa operazione logica = stessi controlli).

### Anti-ambiguità (contratto server-side)

- Il server **non** espone dati **operativamente ambigui** sulla validità della BOZZA.
- La **lettura** server **non** delega al client la **semantica** attivo/scaduto.
- La **write** **non** si basa su validazioni **pregresse** non atomiche.
- Il **lock** e la **validità BOZZA** **non** sostituiscono il **versioning** ove obbligatorio (**Versioning / concorrenza reale**).
- Il lock **non** sana una BOZZA già **oltre** validità.
- Il cleanup **non** crea la scadenza: la **applica**.
- **Route** o **entrypoint** diversi **non** possono implementare **regole diverse** sulla **stessa** BOZZA.
- **Nessuna** richiesta **tardiva** o **concorrente** altera **implicitamente** il significato di dominio della BOZZA.

---

## Versioning / concorrenza reale

### Scopo della sezione

- Questa sezione definisce le regole per: **prevenire** scritture su dati **non più correnti**; **distinguere** conflitti di **lock** da conflitti di **versione**; **impedire** lost update e overwrite **silenziosi**; **garantire** che le mutazioni avvengano solo sulla **versione attesa** del record o dell’aggregato protetto; **produrre** errori **stabili** e **semanticamente corretti** quando la base letta dal client **non** è più attuale lato server.
- Il **lock** regola l’**ownership operativa** nei flussi ove la specifica lo impone (**Lock prenotazione**).
- Il **versioning** regola la validità della **base dati** che il client ha **letto prima della write** rispetto allo **stato corrente** lato server al momento della mutazione.
- Una write può essere **illegittima** per **conflitto di versione** **anche** in assenza di conflitto di **lock**.
- Una write può essere **illegittima** per **conflitto di lock** **anche** in assenza di mismatch di **versione**.
- I due controlli sono **distinti** e **non intercambiabili**.

### Definizione normativa di versioning

- Ogni **write** **protetta da concorrenza reale** deve riferirsi a una **versione attesa** del dato mutato (ordine, aggregato ordine+riga, o perimetro esplicitato dalla mutazione).
- La **versione attesa** può essere espressa tramite: **timestamp** di ultimo aggiornamento canonico; **revisione monotona** (es. contatore intero incrementato a ogni mutazione); **token di versione** semanticamente equivalente.
- La specifica **non** impone il **formato tecnico** finale; impone la **semantica**: la write è **ammessa** solo se, al momento della decisione di mutazione, il dato lato server è **ancora** alla **versione attesa** dal chiamante.
- Una write presentata contro una versione **non più attuale** è una **scrittura stantia** (**stale write**).
- La **scrittura stantia** deve essere **rifiutata**; **vietati** merge impliciti, adattamenti **best effort** e successo parziale mascherato.
- Il modello è **optimistic concurrency control** (o **equivalente funzionale**): la specifica **non** apre alternative architetturali che eludano la semantica sopra.

### Entità e operazioni coperte

- Il controllo di versione si applica a **tutte** le operazioni che mutano **entità** o **aggregati** il cui stato può essere **letto** e poi **modificato** da **più** attori o flussi **concorrenti** (stesso record ordine, stesse righe, stesso stato macchina ove aggiornato in competizione).
- **Coprono** almeno: **modifica BOZZA**; **invio BOZZA**; **annullamento** su record **mutabile**; **modifica contenuto** ordine **operativo** ove consentita (**Regole di modifica ordine**, §6.2); **variazioni** su stato, righe, quantità, note o **campi operativi rilevanti** dell’ordine; **transizioni di stato** (`INVIATO` / `LETTO` / `TERMINATO`) quando due attori possono competere sulla **stessa** entità; **ogni** operazione che **dipende** da una **lettura precedente** usata come **base** della mutazione.
- Le **letture** **non** richiedono versione attesa.
- Le **write** che **non** si basano su stato client precedente possono **escludere** la versione attesa **solo** ove la specifica lo **dichiara** esplicitamente (es. **prima persistenza** di una **nuova** BOZZA: vincolo di **idempotenza** §11 / §13.4, **senza** sostituire il versioning sulle mutazioni successive sullo **stesso** record).
- In **assenza** di **deroga esplicita**, ogni mutazione **concorrenza-sensibile** **richiede** versioning secondo questa sezione.

### Rapporto tra lock, BOZZA e versioning

- Il **lock** **non** sostituisce il **versioning**.
- Il **versioning** **non** sostituisce il **lock**.
- La **validità BOZZA** (**attiva** / **scaduta**) **non** sostituisce il **versioning**.
- Una BOZZA può risultare **attiva**, con **lock valido**, e la write essere **comunque** **inammissibile** se la **versione attesa** **non** coincide più con lo stato server (**scrittura stantia**).
- Una write deve poter **fallire**, in modo **distinto**, per: **lock non valido**; **BOZZA scaduta / non editabile**; **versione non attuale**; **stato macchina incompatibile**; **budget** o altri vincoli di dominio ove applicabili.
- **Vietata** l’inferenza: «**lock valido** ⇒ write consentita» o «**BOZZA attiva** ⇒ lo **snapshot** del client è ancora **autoritativo**».

### Atomicità del controllo di versione nelle scritture

- La **verifica** della **versione attesa** e la **write** appartengono allo **stesso** passaggio logico di **decisione e persistenza** server-side (**un’unica unità atomica** rispetto al conflitto di versione).
- **Non conforme:** leggere la versione corrente, confrontarla in un **passo separato**, eseguire la write in un **momento successivo** **assumendo** ancora valida la verifica, **salvo** garanzia **formalmente equivalente** (stessa atomicità: **nessuna** finestra tra check versione e mutazione).
- La write **riesce** solo se, **nel momento** della mutazione, il record o aggregato è **ancora** alla **versione attesa**.
- Se la versione **non** coincide, la mutazione **fallisce** con errore **stabile** di **concorrenza / scrittura stantia** (categorie sotto).
- **Nessuna** write protetta da versioning può basarsi **solo** su stato **letto dal client** **senza** **verifica server-side atomica** della versione attesa.

### Comportamento deterministico in caso di stale write

- La richiesta con versione **non attuale** deve essere **rifiutata**.
- **Vietati** merge impliciti, correzioni silenziose, **best effort** che producano **successo** su base **stantia**.
- L’errore deve essere **stabile** e **distinguibile** dagli altri errori di dominio.
- La risposta **può** includere metadati di **riallineamento** (es. versione corrente, stato aggiornato) **solo** in coerenza con i contratti errori Tavó; il principio **obbligatorio** resta: **nessun successo** su **write stantia**.
- **Richieste duplicate**, **replay** o **tardive** **non** aggirano il controllo di versione ove applicabile.
- Una stale write **non** diventa **successo** perché il payload risulta “**compatibile**” a posteriori.

### Error model della concorrenza reale

- I conflitti di **versione** hanno **categoria distinta** da: **lock non valido**; **BOZZA scaduta**; **stato incompatibile**; **`BUDGET_EXCEEDED`**; **risorsa non trovata**.
- **Categorie concettuali obbligatorie** (nomi API allineati a Tavó o mappati 1:1): **`VERSIONE_ATTESA_MANCANTE`** (mutazione che **richiede** versione attesa **non** fornita); **`SCRITTURA_STANTIA`** / **`ORDER_VERSION_CONFLICT`** (versione attesa **non** più valida); **`LOCK_NON_VALIDO`**; **`BOZZA_SCADUTA`**; **`STATO_NON_COMPATIBILE`** (macchina a stati / operazione su stato errato); **`OPERAZIONE_NON_CONSENTITA`** (divieto di business oltre alle categorie precedenti ove serve etichetta residua **non generica** su validazione).
- **Errore di versione** ≠ **errore di lock** ≠ **errore di validità BOZZA**.
- **Vietato** collassare queste categorie in un unico fallimento di “validazione generica”.
- La UI deve poter **distinguere**: **ricarico dati**; **conflitto di versione**; **impossibilità di retry cieco** su base stantia.

### Operazioni che richiedono versione attesa

| Operazione | Versione attesa richiesta? | Motivazione | Esito se manca | Esito se stale |
|------------|------------------------------|-------------|----------------|----------------|
| Modifica BOZZA (righe, qty, note) | **Sì**, obbligatoria | Lettura-modifica-scrittura concorrente sullo stesso ordine; lock **non** basta | **`VERSIONE_ATTESA_MANCANTE`** | **`SCRITTURA_STANTIA`** / **`ORDER_VERSION_CONFLICT`** |
| Invio BOZZA (`BOZZA` → `INVIATO`) | **Sì**, obbligatoria | Evita invio su contenuto/stato superato; combina con atomicità BOZZA (**Gestione BOZZA**) | **`VERSIONE_ATTESA_MANCANTE`** | **`SCRITTURA_STANTIA`** / **`ORDER_VERSION_CONFLICT`** |
| Annullamento (`→ ANNULLATO`) su record mutabile | **Sì**, obbligatoria | Due attori possono mutare stato o contenuto in competizione | **`VERSIONE_ATTESA_MANCANTE`** | **`SCRITTURA_STANTIA`** / **`ORDER_VERSION_CONFLICT`** |
| Modifica contenuto ordine operativo (cambusiere, non `TERMINATO`) | **Sì**, obbligatoria | Concorrenza reale su righe e totali | **`VERSIONE_ATTESA_MANCANTE`** | **`SCRITTURA_STANTIA`** / **`ORDER_VERSION_CONFLICT`** |
| Transizione stato (`INVIATO` / `LETTO` / `TERMINATO`) | **Sì**, obbligatoria | Due cambusieri: una sola transizione vincente coerente | **`VERSIONE_ATTESA_MANCANTE`** | **`SCRITTURA_STANTIA`** / **`ORDER_VERSION_CONFLICT`** o **`STATO_NON_COMPATIBILE`** se lo stato base è già avanzato |
| Prima creazione persistita (nuova BOZZA) | **No** (deroga esplicita) | Nessuna versione precedente sul nuovo record; **idempotenza** §11 / §13.4 | — | — |
| Aggiornamenti nel **perimetro atomico budget** (**Budget enforcement atomico**) | **N/A** come sostituto del versioning ordine | Il vincolo economico usa **update condizionale / transazione** sul proprio aggregato; **non** esonera dal versioning sul **corpo ordine** ove le righe mutano per lettura precedente | Per mutazioni **ordine** restano le righe sopra | Per mutazioni **ordine** restano le righe sopra |

### Concorrenza quasi simultanea

- Se **due** richieste partono dalla **stessa** versione attesa e competono sulla **stessa** entità protetta, **non** possono essere **entrambe** accettate se la seconda **non** è più coerente con lo stato **dopo** la prima.
- Il sistema **garantisce** **un solo** esito **mutante** coerente per la **prima** write valida; la **successiva** **fallisce** per **conflitto di versione** o **stato incompatibile**.
- L’**ordine di arrivo lato client** **non** è fonte di verità.
- Conta lo **stato reale server-side** al momento della **mutazione atomica**.
- La concorrenza reale **non** produce **lost update** sulle mutazioni coperte.

### Invarianti di versioning / concorrenza reale

- **Nessuna** write **concorrenza-sensibile** **senza** controllo della **versione attesa**, salvo **deroga esplicita** in questa sezione.
- **Nessuna** **stale write** **accettata**.
- **Nessun** lock **valido** rende **automaticamente** valida una write su **versione stantia**.
- **Nessuna** BOZZA **attiva** rende **automaticamente** valida una write su **versione stantia**.
- Il **versioning** resta **distinto** da **lock** e da **validità BOZZA**.
- Gli **errori di concorrenza / versione** restano **distinti** dagli altri errori di dominio.
- **Nessuna** richiesta **duplicata** o **tardiva** **aggira** il controllo di versione ove obbligatorio.
- **Nessun** entrypoint server applica **regole divergenti** sul **versioning** della **stessa** mutazione logica.

### Boundary backend del versioning

- La semantica di **versioning** e **concorrenza reale** è applicata in modo **coerente** da **tutti** gli entrypoint che mutano la **stessa** entità o lo **stesso** aggregato.
- **Vietato** che un entrypoint **richieda** la versione attesa e un altro, sulla **stessa** mutazione logica, la **ignori**.
- **Job**, **servizi**, **handler** e **processi asincroni** che mutano lo **stesso** perimetro rispettano lo **stesso** modello.
- Il **layer di persistenza** **non** definisce da solo la **semantica** del conflitto: il **dominio** impone rifiuto **stabile** delle stale write e distinzioni d’errore di questa sezione.

### Anti-ambiguità (versioning / concorrenza reale)

- **Lock valido** **non** implica **versione valida** per la write.
- **BOZZA attiva** **non** implica **snapshot client** ancora **accettabile** senza controllo di versione.
- **Write** su dato **letto in precedenza** **richiede** **verifica atomica** della **versione attesa** lato server.
- **Stale write** **non** viene **adattata** né **sanata**.
- **Conflitto di versione** **non** è **conflitto di lock**.
- **Entrypoint** diversi **non** possono avere **regole diverse** sulla **stessa** mutazione.
- **Richieste duplicate** o **quasi simultanee** **non** causano **lost update** sulle mutazioni coperte.
- Il **Mapping operativo API / server flow della Ordini** elenca per ogni mutazione **versione attesa** / **lock** / **budget** richiesti: **stesso elenco** per **stessa operazione logica** su **qualsiasi** entrypoint.

---

## Mapping operativo API / server flow della Ordini

### Scopo della sezione

- Questa sezione **traduce** il dominio Ordini in **operazioni server concrete** e in **vincoli minimi** su ogni entrypoint che le implementa.
- Definisce il **comportamento obbligatorio** di ogni flusso operativo: **non** sostituisce **Gestione BOZZA**, **Contratto server-side della BOZZA**, **Versioning / concorrenza reale**, **Budget enforcement atomico**, **Lock prenotazione**, §4, §6, §7; le **applica** in modo **uniforme**.
- Impone **coerenza** tra: **attore**; **stato di partenza**; **precondizioni**; **controlli** (lock, validità BOZZA, versioning, budget, permessi, stato macchina); **esito**; **errori**.
- **Vietato** che entrypoint diversi implementino **insiemi divergenti** di controlli o **semantica divergente** per la **stessa operazione logica**.

### Catalogo delle operazioni server

Operazioni operative minime mappate sotto:

1. creare **BOZZA** da **cameriere**  
2. creare **BOZZA** da **cambusiere** (prima persistenza ordine)  
3. leggere **ordine singolo**  
4. leggere **liste operative** Ordini (es. OrdiniSerata e equivalenti)  
5. **acquisire lock** prenotazione / sessione BOZZA (cameriere)  
6. **riacquisire lock** prenotazione / sessione BOZZA  
7. **salvare / modificare** contenuto **BOZZA**  
8. **inviare** BOZZA (`BOZZA` → `INVIATO`)  
9. segnare ordine **`LETTO`**  
10. **modificare contenuto** ordine **operativo** (cambusiere / owner ove §6)  
11. **annullare** ordine (`→ ANNULLATO`)  
12. segnare ordine **`TERMINATO`**  
13. **cleanup opportunistico** (valutazione/marcatura su lettura o mutazione rilevante)  
14. **cleanup pianificato** (job di housekeeping)  
15. **valutazione canonica** su lettura/mutazione che alimenta **decisioni operative** o **visibilità** (materializzazione derivata, esclusione BOZZA scaduta dalle viste operative standard)

### Matrice operativa per singola operazione

Per **ogni** operazione del catalogo, i sotto-blocchi normativi seguenti usano **obbligatoriamente** questa struttura:

- **Attore ammesso**  
- **Contesto di ingresso**  
- **Precondizioni**  
- **Controlli server obbligatori**  
- **Lock richiesto?** (sì / no / non applicabile)  
- **Versione attesa richiesta?** (sì / no / non applicabile)  
- **Budget check nel perimetro atomico?** (sì / no / non applicabile — cfr. **Budget enforcement atomico**)  
- **Effetti ammessi**  
- **Effetti vietati**  
- **Esito positivo**  
- **Errori stabili** (categorie §13.5, **Contratto server-side della BOZZA**, **Versioning / concorrenza reale**)  
- **Note di visibilità / risposta** (semantica esposta al client; divieto di delega al client ove già fissato)

### Regole normative per operazione

#### a) Creare BOZZA da cameriere

- **Attore ammesso:** **cameriere** (permessi §6.1).  
- **Contesto di ingresso:** serata **aperta**; **prenotazione** valida per quell’`eventId`; contesto **prenotazione** (§5).  
- **Precondizioni:** prenotazione **non** in **LOCK** per altra BOZZA altrui (**Lock prenotazione**); **nessuna** seconda BOZZA **attiva** concorrente sulla stessa prenotazione.  
- **Controlli server obbligatori:** tenant / `eventId` / `reservationId`; permessi; parallelismo BOZZA; **idempotenza** creazione ove §11 / §13.4; validazione righe minime §5.5; snapshot prezzo/nome server-side §5.  
- **Lock richiesto?** **Sì** — alla creazione riuscita la prenotazione è in **LOCK** per la sessione BOZZA di quell’ordine (**Lock prenotazione**), come **effetto atomico** indivisibile dalla persistenza della BOZZA (stesso perimetro decisionale della creazione).  
- **Versione attesa richiesta?** **No** — **deroga esplicita** prima persistenza nuovo record (**Versioning / concorrenza reale**); **non** esonera da idempotenza né da conflitti su **contesto** (es. lock non disponibile).  
- **Budget check nel perimetro atomico?** **Sì** se la persistenza include righe con **totale** soggetto a vincolo §5.4 — **proiezione** `totale_prenotazione_attivo + totale_ordine ≤ budget` nel perimetro atomico; **non** implica consumo budget (BOZZA **non** consuma).  
- **Effetti ammessi:** insert ordine `status` = **`BOZZA`**; lock attivo; `createdAt` / `updatedAt`; `sourceType` cameriere; audit creazione.  
- **Effetti vietati:** `INVIATO` senza operazione **h**; consumo budget; seconda BOZZA attiva incompatibile; successo senza lock ove il modello lo impone.  
- **Esito positivo:** record **BOZZA** **attiva**; lock detenuto dall’attore; payload di lettura coerente con **Gestione BOZZA** / **Contratto server-side della BOZZA**.  
- **Errori stabili:** `RESERVATION_LOCKED_BY_DRAFT`; `NO_OPEN_EVENT`; `RESERVATION_NOT_IN_EVENT`; `FORBIDDEN`; `BUDGET_EXCEEDED` ove applicabile; `IDEMPOTENCY_REPLAY` ove replay; contesto non valido.  
- **Note di visibilità / risposta:** risposta **non** presenta BOZZA come **operativa Ordini**; **non** espone BOZZA **scaduta** come **attiva**.

#### b) Creare BOZZA da cambusiere

- **Attore ammesso:** **cambusiere** (§6.2).  
- **Contesto di ingresso:** **Ordini** / serata aperta; **prenotazione** selezionata obbligatoriamente (§5.3) — **non** si introduce selezione “solo tavolo” senza `reservationId` risolto.  
- **Precondizioni:** stessi vincoli di contesto del cameriere; parallelismo BOZZA / lock come da **Lock prenotazione** ove applicabile alle **nuove** BOZZA cameriere-concorrenti.  
- **Controlli server obbligatori:** come **a)** salvo attore; **`sourceType`** = cambusiere; **`sourceUserId`** / snapshot nome da **sistema** (non manuale).  
- **Lock richiesto?** **Sì** — stessa semantica di **a)** per **nuova** BOZZA soggetta a lock prenotazione.  
- **Versione attesa richiesta?** **No** — stessa deroga **prima persistenza** di **a)**.  
- **Budget check nel perimetro atomico?** **Sì** — come **a)**.  
- **Effetti ammessi:** come **a)** con fonte cambusiere; prima persistenza **sempre** **`BOZZA`** (§4.3); eventuale **invio** successivo è **sempre** operazione distinta **h** (anche se la UI offre sequenza ravvicinata: due **commit logici** con controlli pieni su **h**).  
- **Effetti vietati:** creazione diretta in **`INVIATO`** senza attraversare i controlli dell’operazione **h**; ogni modalità non già documentata in §4 / §5.  
- **Esito positivo:** come **a)** con metadati fonte cambusiere.  
- **Errori stabili:** come **a)**.  
- **Note di visibilità / risposta:** come **a)**.

#### c) Leggere ordine singolo

- **Attore ammesso:** **cameriere** (contesto proprie prenotazioni / vista contestuale §9); **cambusiere**, **owner** (ordini operativi e contesti ammessi §6); **manager** ove lettura consentita (storico / supervisione §6.3); **nessun** ampliamento oltre §6.  
- **Contesto di ingresso:** `orderId` (o equivalente) + tenant + contesto serata / storico coerente.  
- **Precondizioni:** ordine esistente; permesso di lettura per ruolo e contesto.  
- **Controlli server obbligatori:** autorizzazione; **valutazione canonica BOZZA** se `status` = `BOZZA` (**Gestione BOZZA**); coerenza `eventId` / chiusura serata per mutabilità esposta.  
- **Lock richiesto?** **No** per la **sola lettura** (il lock **non** sostituisce la possibilità di leggere ove permesso).  
- **Versione attesa richiesta?** **No**.  
- **Budget check nel perimetro atomico?** **No** (lettura).  
- **Effetti ammessi:** **cleanup opportunistico** su BOZZA scaduta **toccata** in lettura rilevante (**Gestione BOZZA**); aggiornamento **materializzazioni derivate**; payload con **semantica** attiva/scaduta / non editabile già risolta.  
- **Effetti vietati:** risposta **fuorviante** (BOZZA scaduta come **attiva** operativamente); esposizione che obblighi il client a **inferire** validità da dati grezzi (**Contratto server-side della BOZZA**).  
- **Esito positivo:** rappresentazione ordine **coerente** con stato reale e regole di editabilità **operative**.  
- **Errori stabili:** `FORBIDDEN`; `NO_OPEN_EVENT` ove contesto operativo lo richiede; record non trovato / non disponibile (categoria stabile).  
- **Note di visibilità / risposta:** dettaglio e liste **allineati** su **stessa semantica** (§2.1, **Visibilità** sotto).

#### d) Leggere liste operative Ordini

- **Attore ammesso:** **cambusiere**, **owner** (pieno operativo); **manager** **sola lettura** default §6.3; **cameriere** **no** lista globale OrdiniSerata §6.1.  
- **Contesto di ingresso:** serata **aperta**; filtri §2.1.  
- **Precondizioni:** contesto tenant/serata valido.  
- **Controlli server obbligatori:** dataset ristretto a **`INVIATO`**, **`LETTO`**, **`TERMINATO`** in **default** operativo §2.1; **esclusione** BOZZA scaduta da **viste operative standard**; inclusione **BOZZA attive** solo **eccezione controllata** §2.1.  
- **Lock richiesto?** **No**.  
- **Versione attesa richiesta?** **No**.  
- **Budget check nel perimetro atomico?** **No**.  
- **Effetti ammessi:** cleanup opportunistico su righe rilevanti; ordinamento §2.1.  
- **Effetti vietati:** presentare BOZZA scaduta come ordine **operativo**; delegare al client la distinzione attiva/scaduta.  
- **Esito positivo:** lista **semanticamente filtrata** server-side.  
- **Errori stabili:** `FORBIDDEN`; contesto non valido.  
- **Note di visibilità / risposta:** coerente con **c)** e §2.1.

#### e) Acquisire lock BOZZA (prenotazione)

- **Attore ammesso:** **cameriere** autorizzato §6; **altri ruoli** solo ove **esplicitamente** previsto (default: **cameriere** su flusso BOZZA cameriere).  
- **Contesto di ingresso:** prenotazione + ordine **BOZZA** **attiva** o creazione **a)** in corso (lock come effetto di **a)**).  
- **Precondizioni:** BOZZA **attiva** (**Gestione BOZZA**); **nessun** lock altrui **incompatibile**; concorrenza atomica (**Lock prenotazione**).  
- **Controlli server obbligatori:** validità BOZZA; permessi; **atomicità** assegnazione lock.  
- **Lock richiesto?** **N/A** — questa operazione **è** l’acquisizione; esito = lock **attivo** a favore dell’attore.  
- **Versione attesa richiesta?** **No** (operazione su lock, non mutazione contenuto ordine) salvo il documento **non** imponga token su sessione lock: **non** imposto — **No**.  
- **Budget check nel perimetro atomico?** **No**.  
- **Effetti ammessi:** lock **assegnato**; audit ove previsto.  
- **Effetti vietati:** acquisizione su BOZZA **scaduta**; **due** lock vincenti sulla stessa prenotazione per sessioni incompatibili.  
- **Esito positivo:** lock **valido** per l’attore.  
- **Errori stabili:** `BOZZA_SCADUTA`; `RESERVATION_LOCKED_BY_DRAFT`; `LOCK_NON_VALIDO`; `FORBIDDEN`.  
- **Note di visibilità / risposta:** **non** implica che **modifiche** successive siano consentite **senza** **g)** e **versioning**.

#### f) Riacquisire lock BOZZA

- **Attore ammesso:** **cameriere** (o ruolo autorizzato §6) **diverso** dal precedente detentore **se** ammesso.  
- **Contesto di ingresso:** BOZZA esistente; lock **precedente scaduto** / assente.  
- **Precondizioni:** BOZZA ancora **attiva** (**Gestione BOZZA**, `T_bozza`); prenotazione **senza** lock **attivo** altrui **incompatibile**.  
- **Controlli server obbligatori:** valutazione canonica scadenza BOZZA; concorrenza atomica (**primo** vincente, altri rifiutati **Lock prenotazione**).  
- **Lock richiesto?** **N/A** — obiettivo = nuovo lock **valido**.  
- **Versione attesa richiesta?** **No** per **sola** riacquisizione lock (non è mutazione contenuto).  
- **Budget check nel perimetro atomico?** **No**.  
- **Effetti ammessi:** lock **riassegnato**.  
- **Effetti vietati:** riacquisizione se BOZZA **scaduta**; **sanatoria** retroattiva di validità.  
- **Esito positivo:** lock **valido**.  
- **Errori stabili:** `BOZZA_SCADUTA`; `BOZZA_NON_EDITABILE`; `RESERVATION_LOCKED_BY_DRAFT`; `FORBIDDEN`.  
- **Note di visibilità / risposta:** distinta da **g)** — dopo riacquisizione, **g)** richiede **versioning**.

#### g) Salvare / modificare BOZZA

- **Attore ammesso:** **cameriere** con **lock valido** §6.1; **cambusiere** solo se BOZZA di **pertinenza** operativa §6.2.  
- **Contesto di ingresso:** ordine `BOZZA` **attiva**.  
- **Precondizioni:** lock **valido** ove richiesto (**Lock prenotazione**); **versione attesa** fornita e **valida** (**Versioning / concorrenza reale**).  
- **Controlli server obbligatori:** **atomicità** stato + validità temporale + lock + **versione** + validazione righe + snapshot prezzi (**Gestione BOZZA**, **Contratto server-side della BOZZA**); aggiornamento **`ultimaAttivitàSignificativa`** ove definito.  
- **Lock richiesto?** **Sì** (cameriere su flusso standard).  
- **Versione attesa richiesta?** **Sì**.  
- **Budget check nel perimetro atomico?** **Sì** se il **totale** bozza incide sul vincolo §5.4 nel perimetro della mutazione.  
- **Effetti ammessi:** update righe / note / qty; incremento versione ordine; audit ove previsto.  
- **Effetti vietati:** `INVIATO` implicito; merge silenzioso su conflitto; riattivazione BOZZA scaduta.  
- **Esito positivo:** BOZZA **attiva** aggiornata; nuova **versione** esposta.  
- **Errori stabili:** `LOCK_NON_VALIDO`; `BOZZA_SCADUTA`; `BOZZA_NON_EDITABILE`; `VERSIONE_ATTESA_MANCANTE`; `SCRITTURA_STANTIA` / `ORDER_VERSION_CONFLICT`; `BUDGET_EXCEEDED`; `FORBIDDEN`.  
- **Note di visibilità / risposta:** client **ricarica** su conflitto versione; **no** retry cieco (**Versioning / concorrenza reale**).

#### h) Inviare BOZZA

- **Attore ammesso:** **cameriere** con lock §6.1; **cambusiere** nei limiti §4 / §5 / §6.  
- **Contesto di ingresso:** `BOZZA` **attiva**.  
- **Precondizioni:** lock **valido** ove richiesto; **versione attesa** valida; permessi; **budget** ammissibile nel **perimetro atomico** (**Budget enforcement atomico**).  
- **Controlli server obbligatori:** **tutti** i controlli di **g)** applicabili + transizione macchina + rilascio lock legato a quella BOZZA (**Lock prenotazione**).  
- **Lock richiesto?** **Sì** (cameriere; cambusiere: come da §4 / §5 per invio).  
- **Versione attesa richiesta?** **Sì**.  
- **Budget check nel perimetro atomico?** **Sì** — **obbligatorio** all’ingresso in **`INVIATO`**.  
- **Effetti ammessi:** `BOZZA` → **`INVIATO`**; lock **rilasciato**; audit; notifiche/realtime ove §8.  
- **Effetti vietati:** successo parziale; invio su BOZZA scaduta; invio senza budget atomico.  
- **Esito positivo:** ordine **operativo** `INVIATO`; lock assente per quella sessione BOZZA.  
- **Errori stabili:** `BOZZA_SCADUTA`; `INVIO_NON_CONSENTITO_SU_BOZZA_SCADUTA`; `LOCK_NON_VALIDO`; `BUDGET_EXCEEDED`; `VERSIONE_ATTESA_MANCANTE`; `SCRITTURA_STANTIA` / `ORDER_VERSION_CONFLICT`; `STATO_NON_COMPATIBILE`; `FORBIDDEN`.  
- **Note di visibilità / risposta:** distinzione netta tra errori **budget**, **lock**, **versione**, **scadenza**.

#### i) Segnare ordine come LETTO

- **Attore ammesso:** **cambusiere**, **owner** §6.  
- **Contesto di ingresso:** ordine **`INVIATO`**.  
- **Precondizioni:** transizione ammessa §4.  
- **Controlli server obbligatori:** stato sorgente **`INVIATO`**; permessi; **versione attesa** (**Versioning / concorrenza reale** — mutazione concorrenza-sensibile).  
- **Lock richiesto?** **No** (lock prenotazione BOZZA **non** applicabile a ordini **operativi**).  
- **Versione attesa richiesta?** **Sì**.  
- **Budget check nel perimetro atomico?** **No** — transizione **`INVIATO`** → **`LETTO`** **non** altera il fatto che l’ordine **consumi** già budget (**Budget enforcement atomico**); **nessun** nuovo ingresso nel consumato per effetto del solo passaggio a `LETTO`.  
- **Effetti ammessi:** stato **`LETTO`**; versione incrementata; audit/realtime.  
- **Effetti vietati:** transizione su stato sorgente errato; successo senza controllo versione.  
- **Esito positivo:** `LETTO`.  
- **Errori stabili:** `ORDER_VERSION_CONFLICT` / `SCRITTURA_STANTIA`; `STATO_NON_COMPATIBILE`; `ORDER_NOT_MODIFIABLE`; `FORBIDDEN`.  
- **Note di visibilità / risposta:** coerente con lista OrdiniSerata.

#### l) Modificare ordine operativo (contenuto)

- **Attore ammesso:** **cambusiere**, **owner** §6.2 / §6.4; **cameriere** **no** su `INVIATO`+ .  
- **Contesto di ingresso:** ordine **`INVIATO`** o **`LETTO`** (e **`BOZZA`** se di pertinenza cambusiere); **non** `TERMINATO`, **non** `ANNULLATO`.  
- **Precondizioni:** **motivo obbligatorio** cambusiere ove §6.2 / **Audit**; **versione attesa** valida.  
- **Controlli server obbligatori:** permessi; **atomicità** versioning; **delta budget** nel **perimetro atomico** se il **totale** muta mentre l’ordine **consuma** (**Budget enforcement atomico**).  
- **Lock richiesto?** **No** (lock BOZZA **irrilevante**).  
- **Versione attesa richiesta?** **Sì**.  
- **Budget check nel perimetro atomico?** **Sì** se **delta** ≠ 0 su ordine in stati **consumanti**.  
- **Effetti ammessi:** update righe/prezzi snapshot secondo regole prodotto; audit con motivo.  
- **Effetti vietati:** modifica **TERMINATO**/**ANNULLATO**; merge silenzioso.  
- **Esito positivo:** contenuto aggiornato; nuova versione.  
- **Errori stabili:** `ORDER_NOT_MODIFIABLE`; `VERSIONE_ATTESA_MANCANTE`; `ORDER_VERSION_CONFLICT` / `SCRITTURA_STANTIA`; `BUDGET_EXCEEDED`; `FORBIDDEN`.  
- **Note di visibilità / risposta:** **cameriere** resta **immutabile** post-invio §6.1.

#### m) Annullare ordine

- **Attore ammesso:** **cameriere** **solo propri ordini** §6.1; **cambusiere**, **owner** §6.2 / §6.4 con vincoli §7.  
- **Contesto di ingresso:** stati ammessi §7.1 (**non** `TERMINATO`).  
- **Precondizioni:** transizione esplicita; **motivo** ove obbligatorio §7.  
- **Controlli server obbligatori:** stato sorgente valido; permessi; **versione attesa** (**Versioning / concorrenza reale**); **nessuna** equivalenza con **scadenza BOZZA** §7.2.  
- **Lock richiesto?** **Sì** se annullamento da **`BOZZA`** nel flusso cameriere che richiede lock per mutazione BOZZA; **No** su ordini già **operativi** senza lock BOZZA.  
- **Versione attesa richiesta?** **Sì** — mutazione **concorrenza-sensibile**.  
- **Budget check nel perimetro atomico?** **Sì** — uscita dal consumato con **atomicità** ove l’ordine era **consumante** (**Budget enforcement atomico**).  
- **Effetti ammessi:** `ANNULLATO`; esclusione da consumato; audit; visibilità storico §2.2.  
- **Effetti vietati:** `ANNULLATO` **solo** per simulare **scadenza** BOZZA; annullamento da `TERMINATO`.  
- **Esito positivo:** stato **`ANNULLATO`**.  
- **Errori stabili:** `ORDER_ALREADY_ANNULLED`; `ORDER_NOT_MODIFIABLE`; `VERSIONE_ATTESA_MANCANTE`; `ORDER_VERSION_CONFLICT` / `SCRITTURA_STANTIA`; `BUDGET_EXCEEDED` ove pertinente; `FORBIDDEN`.  
- **Note di visibilità / risposta:** ordine **non** più in default operativo OrdiniSerata §2.1.

#### n) Segnare ordine come TERMINATO

- **Attore ammesso:** **cambusiere**, **owner** §6.  
- **Contesto di ingresso:** da **`LETTO`** **o** **`INVIATO`** (salto ammesso §4.4).  
- **Precondizioni:** transizione §4.  
- **Controlli server obbligatori:** stato sorgente valido; permessi; **versione attesa** (**Versioning / concorrenza reale**).  
- **Lock richiesto?** **No**.  
- **Versione attesa richiesta?** **Sì**.  
- **Budget check nel perimetro atomico?** **No** — ordine **già** in insieme **consumante**; `TERMINATO` **non** libera budget (**Budget enforcement atomico**).  
- **Effetti ammessi:** `TERMINATO`; audit/realtime.  
- **Effetti vietati:** transizione da stati non ammessi; successo senza versione.  
- **Esito positivo:** **`TERMINATO`**.  
- **Errori stabili:** `STATO_NON_COMPATIBILE`; `ORDER_VERSION_CONFLICT` / `SCRITTURA_STANTIA`; `VERSIONE_ATTESA_MANCANTE`; `FORBIDDEN`.  
- **Note di visibilità / risposta:** stato **finale operativo** per lavorazione ordine §4.

#### o) Cleanup opportunistico

- **Attore ammesso:** **sistema** (server su **lettura** o **mutazione** rilevante).  
- **Contesto di ingresso:** BOZZA **soggetta** a valutazione (**Gestione BOZZA**).  
- **Precondizioni:** criteri canonici di scadenza soddisfatti.  
- **Controlli server obbligatori:** valutazione lazy; **atomicità** con la richiesta che lo innesca ove applicabile.  
- **Lock richiesto?** **No** come prerequisito **autonomo**; **non** altera regole lock.  
- **Versione attesa richiesta?** **No** (non è mutazione esplicita client su contenuto).  
- **Budget check nel perimetro atomico?** **No**.  
- **Effetti ammessi:** materializzazione **derivata** (flag/scadenza); **nessun** effetto operativo Ordini **fittizio**.  
- **Effetti vietati:** **creare** la scadenza nel tempo; **riattivare** BOZZA; transizioni di **business** mascherate da cleanup.  
- **Esito positivo:** rappresentazione **allineata** alla verità canonica.  
- **Errori stabili:** **N/A** come risposta **dedicata** — il cleanup **non** sostituisce i codici delle operazioni **g)**/**h)**.  
- **Note di visibilità / risposta:** le **letture** successive **riflettono** BOZZA **scaduta**.

#### p) Cleanup pianificato

- **Attore ammesso:** **job** / processo schedulato.  
- **Contesto di ingresso:** tenant / serata / record **candidati**.  
- **Precondizioni:** **nessuna** dipendenza per **correttezza funzionale** esclusiva dal job (**Gestione BOZZA**).  
- **Controlli server obbligatori:** stessi **criteri canonici** del dominio; **nessuna** nuova semantica.  
- **Lock richiesto?** **No**.  
- **Versione attesa richiesta?** **No**.  
- **Budget check nel perimetro atomico?** **No**.  
- **Effetti ammessi:** housekeeping; normalizzazione tecnica; coerenza liste **non** operative.  
- **Effetti vietati:** ritardo job interpretato come **proroga** validità BOZZA; unica fonte di verità **solo** job.  
- **Esito positivo:** storage **allineato**; **nessun** cambiamento di significato dominio oltre materializzazione.  
- **Errori stabili:** **N/A** verso client utente — logging operativo interno.  
- **Note di visibilità / risposta:** **non** sostituisce **o)** sulle richieste operative **sincrone**.

#### q) Valutazione canonica su lettura/mutazione (server-driven, visibilità)

- **Attore ammesso:** **sistema** (parte di **c)**/**d)**/**g)**/**h)** e analoghe).  
- **Contesto di ingresso:** qualsiasi operazione **rilevante** (**Gestione BOZZA**, **Contratto server-side della BOZZA**).  
- **Precondizioni:** —  
- **Controlli server obbligatori:** validità BOZZA; esclusione viste operative per BOZZA scaduta; coerenza payload **abilitazioni** (non editabile / non inviabile).  
- **Lock richiesto?** **No** oltre quanto richiesto dall’operazione **ospite**.  
- **Versione attesa richiesta?** **No** oltre quanto richiesto dall’operazione **ospite**.  
- **Budget check nel perimetro atomico?** **No** oltre operazione **ospite**.  
- **Effetti ammessi:** **o)** come sotto-effetto; campi **derivati** di supporto UI.  
- **Effetti vietati:** delega al client della **semantica** BOZZA.  
- **Esito positivo:** decisioni operative **coerenti** server-side.  
- **Errori stabili:** ereditati dall’operazione **ospite**.  
- **Note di visibilità / risposta:** allineamento **dettaglio ↔ liste**.

### Tabella riassuntiva cross-operazione

| Operazione | Attore | Stato iniziale richiesto | Lock richiesto? | Versione attesa richiesta? | Budget check atomico? | Esito positivo | Errori principali |
|------------|--------|---------------------------|-----------------|---------------------------|------------------------|----------------|-------------------|
| 1 Creare BOZZA cameriere | cameriere | prenotazione libera / contesto valido | Sì (effetto creazione) | No | Sì se righe con totale | BOZZA attiva + lock | `RESERVATION_LOCKED_BY_DRAFT`, `BUDGET_EXCEEDED`, `FORBIDDEN`, contesto |
| 2 Creare BOZZA cambusiere | cambusiere | idem | Sì (effetto) | No | Sì se righe con totale | BOZZA attiva + lock | idem |
| 3 Leggere ordine | ruoli §6 | ordine esistente | No | No | No | payload semantico | `FORBIDDEN`, not found |
| 4 Lista operativa | cambusiere/owner/manager RO | serata aperta | No | No | No | lista filtrata | `FORBIDDEN` |
| 5 Acquisire lock | cameriere (default) | BOZZA attiva, lock assente proprio | N/A | No | No | lock attivo | `BOZZA_SCADUTA`, `RESERVATION_LOCKED_BY_DRAFT` |
| 6 Riacquisire lock | cameriere autorizzato | BOZZA attiva, lock scaduto | N/A | No | No | lock attivo | `BOZZA_SCADUTA`, `RESERVATION_LOCKED_BY_DRAFT` |
| 7 Modificare BOZZA | cameriere/cambusiere | BOZZA attiva | Sì (cameriere std) | Sì | Sì se delta totale | BOZZA aggiornata | `LOCK_NON_VALIDO`, `BOZZA_SCADUTA`, versione, `BUDGET_EXCEEDED` |
| 8 Inviare BOZZA | cameriere/cambusiere | BOZZA attiva | Sì (ove flusso) | Sì | Sì (ingresso consumo) | `INVIATO` | scadenza, lock, versione, `BUDGET_EXCEEDED` |
| 9 LETTO | cambusiere/owner | `INVIATO` | No | Sì | No | `LETTO` | `ORDER_VERSION_CONFLICT`, `STATO_NON_COMPATIBILE` |
| 10 Modifica operativa | cambusiere/owner | `INVIATO`/`LETTO` (o BOZZA pert.) | No | Sì | Sì se delta su consumante | contenuto aggiornato | versione, `BUDGET_EXCEEDED`, `ORDER_NOT_MODIFIABLE` |
| 11 Annulla | cameriere/cambusiere/owner | non `TERMINATO` | Sì se BOZZA cameriere | Sì | Sì se uscita consumo | `ANNULLATO` | `ORDER_ALREADY_ANNULLED`, versione, budget |
| 12 TERMINATO | cambusiere/owner | `INVIATO` o `LETTO` | No | Sì | No | `TERMINATO` | `STATO_NON_COMPATIBILE`, versione |
| 13 Cleanup opportunistico | sistema | BOZZA candidata | No | No | No | materializzazione | — |
| 14 Cleanup pianificato | job | candidati | No | No | No | housekeeping | — |
| 15 Valutazione canonica | sistema | (ospitata) | come ospite | come ospite | come ospite | coerenza | come ospite |

### Regole trasversali del mapping

- **Nessuna** **write** può **omettere** un controllo di dominio **pertinente** a quella operazione (**lock**, **validità BOZZA**, **versioning**, **budget**, **stato**, **permessi**).  
- I controlli si **combinano** **solo** quando **tutti** sono **pertinenti**; **non** ogni operazione richiede **tutti** i controlli — ma **ciascuna** **dichiara** i propri in questa sezione e nella tabella.  
- L’**assenza** di un controllo **obbligatorio** per quell’operazione rende l’entrypoint **non conforme**.  
- **Route**, **handler**, **servizi** che implementano la **stessa operazione logica** devono applicare lo **stesso insieme** di controlli e la **stessa mappa errori** (salvo nomi codice mappati 1:1 §13.5).

### Error model operativo per entrypoint

- Ogni entrypoint deve restituire errori **compatibili** con §13.5, **Contratto server-side della BOZZA** e **Versioning / concorrenza reale**.  
- Gli errori devono restare **distinti** almeno per: **`LOCK_NON_VALIDO`**; **`BOZZA_SCADUTA`** / non editabile; **`VERSIONE_ATTESA_MANCANTE`**; **`SCRITTURA_STANTIA`** / **`ORDER_VERSION_CONFLICT`**; **`STATO_NON_COMPATIBILE`**; **`OPERAZIONE_NON_CONSENTITA`** ove usato; **`BUDGET_EXCEEDED`**; record **non trovato** / **non disponibile**.  
- **Vietato** collassare queste condizioni in un **unico** “errore di validazione generico” quando il dominio impone **precisione**.  
- La UI deve poter discriminare **ricarico**, **conflitto versione**, **lock**, **budget**, **scadenza BOZZA**.

### Visibilità e semantica delle risposte

- Le **risposte** devono essere **coerenti** con lo **stato reale** dopo valutazione canonica.  
- Un **ordine** esposto deve già riflettere: **stato**; **editabilità** per ruolo; **BOZZA scaduta** **non** come operativo; **non annullabilità** ove `TERMINATO` / `ANNULLATO`.  
- Il **client** **non** deve **dedurre** semantica operativa da campi **ambigui**.  
- **Liste** e **dettaglio** devono rispettare le **stesse** regole di **filtrato** e **semantica** §2.1 e **c)**/**d)**.

### Boundary backend applicativo

- Il mapping vale per **tutti** gli entrypoint server Ordini (HTTP, RPC, job che mutano lo stesso perimetro, **processi asincroni**).  
- **Vietato** implementare lo **stesso** comportamento logico con **controlli diversi**.  
- Il mapping è il **ponte obbligatorio** tra **dominio** e **implementazione**: la correttezza **prodotto** passa da qui, **non** da decisioni locali non documentate.

### Anti-ambiguità (mapping operativo)

- **Stessa operazione logica** ⇒ **stesso insieme** di controlli obbligatori.  
- **Lock** **non** sostituisce **versione attesa**; **versione** **non** sostituisce **lock**.  
- **BOZZA attiva** **non** implica **write consentita** senza **versione** ove richiesta.  
- **Write** ammessa su BOZZA **non** implica **invio** ammesso (**budget** / **stato**).  
- **Cleanup** **non** è **transizione di business** sostitutiva.  
- **Entrypoint** diversi **non** possono **ridefinire** il **significato** dell’operazione.

---

## 5. Creazione ordine

Le operazioni server di **creazione BOZZA**, **salvataggio**, **invio** e vincoli collegati sono **profilate** nel **Mapping operativo API / server flow della Ordini** (operazioni **1**, **2**, **7**, **8** e tabella riassuntiva).

### 5.1 Prerequisiti server

- Serata del club in stato **aperto** (operabile).
- Utente autenticato con ruolo che consente creazione (§6).
- **Prenotazione** valida per quella serata (`reservationId` esistente, appartenente all’`eventId` aperto). Il `venueTableId` è **sempre** derivato e valorizzato dalla prenotazione al persist dell’ordine (non sostituisce `reservationId` come pivot logico).

Se uno dei prerequisiti fallisce, la creazione **non** deve persistere alcun ordine; il client mostra errore chiaro (§12).

### 5.2 Cameriere — flusso UX

1. Accede alla vista serata aperta (contesto già vincolato al club).
2. Apre il **dettaglio della prenotazione** (la UI può presentarla come “scheda tavolo” usando nome/numero **derivati**; la selezione logica è la **prenotazione**).
3. Azione **“Crea ordine”** — consentita solo se la **prenotazione** **non** è in **LOCK** per altra BOZZA altrui (eccezione: stesso utente titolare della BOZZA che detiene il lock; sezione **Lock prenotazione**).

**Schermata composizione ordine:**

- Elenco prodotti dal **Menu** (solo prodotti **selezionabili** — attivi, non dismessi; vedi §11).
- Per ogni prodotto selezionabile: **prezzo corrente** mostrato (lettura da Menu al momento UI).
- Per ogni riga aggiunta: quantità (minimo 1, intero), note opzionali.
- Possibilità di rimuovere righe prima del salvataggio.
- **Budget prenotazione (obbligatorio in UI)** — §5.4.

**Al salvataggio bozza (persistenza prima dell’invio alla Ordini):**

- `sourceType` = `"cameriere"`.
- `sourceUserId` = utente loggato.
- `sourceUserNameSnapshot` = nome risolto al momento del submit (server-side preferibile per anti-spoofing).
- `reservationId` = prenotazione del contesto (chiave logica).
- `venueTableId` / `tableNameSnapshot` = derivati dalla prenotazione al submit (per UI e filtri).
- `status` = **`BOZZA`**.
- `createdAt` / `updatedAt` = server time; `lastModifiedBy` = utente loggato.
- **Lock prenotazione** attivo per questo flusso fino a invio, annullo o **scadenza TTL lock** (rilascio lock senza eliminazione BOZZA; sezione **Lock prenotazione**).
- Controlli **budget bloccanti** alla bozza e al salvataggio (§5.4).
- Ogni `OrderItem` con snapshot prezzo/nome dal Menu **nel momento del submit** lato server (il client invia `productId` + qty + notes; il server valida e applica prezzo corrente autorizzato).
- Validazione **BOZZA** (stato, finestra temporale, lock ove richiesto, **versione attesa** ove obbligatoria — **Versioning / concorrenza reale**) e persistenza righe: **un’unica decisione atomica** lato server (**Gestione BOZZA**, **Contratto server-side della BOZZA** — **Atomicità della validazione BOZZA nelle operazioni di scrittura**).

**Invio alla Ordini (azione distinta “Invia ordine”):**

- Transizione `BOZZA` → **`INVIATO`** (cameriere **con lock valido** su quella prenotazione per l’ordine, **BOZZA attiva** non scaduta, **versione attesa** valida, permessi §6.1; **Gestione BOZZA**, **Contratto server-side della BOZZA**, **Versioning / concorrenza reale**).
- Rilascio **lock prenotazione** legato a quella BOZZA.
- Controlli **budget bloccanti** all’invio (§5.4).

**Decisione di specifica (anti-manomissione):** il prezzo finale per riga è **determinato dal server** al submit, non fidato ciecamente dal client.

### 5.3 Cambusiere — flusso UX

1. Entra in **Ordini → OrdiniSerata** (serata aperta implicita).
2. Azione **“Crea ordine”**.

**Differenze rispetto al cameriere:**

- **Selezione obbligatoria della prenotazione** prima o in testa al flusso (elenco prenotazioni della serata aperta; in UI si possono mostrare tavolo / nome cliente come colonne **derivate**).
- `sourceType` = `"cambusiere"`.
- `sourceUserId` / `sourceUserNameSnapshot` = utente cambusiere loggato.
- UI prodotti **identica** al cameriere (stesso componente logico: catalogo, qty, note).
- Alla creazione/salvataggio: `status` = **`BOZZA`** finché non viene eseguito l’invio esplicito → **`INVIATO`** (stessi vincoli budget §5.4; **lock prenotazione** se applicabile come per cameriere sulle nuove BOZZA).

### 5.4 Budget prenotazione (bloccante)

**Obbligatorio** nella UI di creazione/modifica ordine **cameriere** e **cambusiere** (contesto **prenotazione** / serata aperta).

L’**enforcement vincolante** (atomicità, concorrenza, idempotenza, errori di dominio) è definito in **Budget enforcement atomico (hard constraint)**; quanto segue descrive **indicatori UX** e la **regola contabile** di riferimento. La UI **non** sostituisce il server.

Mostrare chiaramente:

| Indicatore | Definizione |
|------------|-------------|
| **Budget totale prenotazione** | Valore configurato a livello **prenotazione** (o policy club / contratto collegato alla prenotazione) — **fonte dati** da allineare al modulo che gestisce il budget consumi serata in Tavó; il budget **non** è definito sul tavolo standard come soggetto contabile. Se non esiste ancora, la specifica richiede **introduzione** di un campo configurabile per **prenotazione** nell’ambito serata con valore numerico ≥ 0 o “illimitato” esplicito. |
| **Totale prenotazione attivo** (`totale_prenotazione_attivo`) | Somma dei `totale` degli ordini della **stessa** `reservationId` / serata i cui stati **consumano budget** (**Budget enforcement atomico**): **`INVIATO`**, **`IN_PREPARAZIONE`**, **`PRONTO`**, **`TERMINATO`**; **fino ad estensione enum §4**, includere anche **`LETTO`** al posto delle distinzioni non ancora nominali. **Escludere** **BOZZA** e **ANNULLATO**. |
| **Totale ordine corrente** | Per una BOZZA in composizione: totale calcolato dalle righe (carrello / ordine non ancora inviato). |
| **Residuo / verifica (UI)** | Con budget finito, a fini **solo informativi** in lista: coerenza con `budget_prenotazione - totale_prenotazione_attivo`; per la BOZZA in modifica si può mostrare se **`totale_prenotazione_attivo + totale_ordine_corrente ≤ budget_prenotazione`** (stessa `reservationId`). L’**ammissibilità reale** è decisa dal server nel **perimetro atomico** (sezione citata). Se “illimitato”, nessun blocco per soglia. |

**Momenti in cui il client deve richiedere / il server deve valutare** (sempre con enforcement atomico lato server):

- durante **BOZZA** (composizione / modifica righe) — validazione UX e, lato server, rifiuto coerente se la proiezione violerebbe il vincolo ove applicabile; **ingresso** nello stato che consuma e **modifiche** al totale in stati che consumano restano governati dalla sezione **Budget enforcement atomico**;
- al **salvataggio** bozza;
- all’**invio** (`BOZZA` → `INVIATO`).

**Vincolo:** il superamento della regola **blocca** persistenza e invio; il client mostra errore chiaro (§12). Un **solo** controllo “best effort” separato dalla scrittura **non** è sufficiente (cfr. sezione atomica). **Aumenti di budget prenotazione** ammessi solo per ruoli autorizzati (owner / policy club) con tracciamento in **Audit**.

**Avviso UX:** in prossimità del limite, warning **prima** del blocco; al blocco, messaggio esplicito con importi coinvolti.

### 5.5 Validazione righe

- Almeno una riga con `quantity ≥ 1`.
- Nessun duplicato logico obbligatorio: **consentito** stesso `productId` su più righe se note diverse; **opzionale** consolidamento in un’unica riga — **decisione di specifica:** **consentire righe duplicate stesso prodotto** (semplifica note diverse).

---

## 6. Permessi e ruoli

Ruoli citati: **cameriere**, **cambusiere**, **manager**, **owner**. Mapping esatto su ruoli tecnici Tavó (`RESERVATION_CREATE_ROLES`, ecc.) va definito in fase implementativa con tabella di mapping **1:1** documentata nel README tecnico Ordini.

### 6.1 Cameriere

| Azione | Consentito |
|--------|------------|
| Creare ordine (nuova BOZZA) | Sì, **solo** su **prenotazioni** **non** in **LOCK** per altra BOZZA altrui (sezione **Lock prenotazione**); contesto **prenotazione**, serata aperta |
| Modificare contenuto ordine (righe, qty, note) | **Solo** **BOZZA attive** (non scadute; **Gestione BOZZA**) per cui l’utente **detiene il lock valido** sulla prenotazione (**Lock prenotazione**; dopo scadenza TTL serve riacquisizione **solo** se la BOZZA è ancora **attiva**); **lock e BOZZA attiva non bastano** — serve anche **versione attesa** valida al submit (**Versioning / concorrenza reale**) |
| Inviare ordine (`BOZZA` → `INVIATO`) | **Solo** **BOZZA attiva**, lock valido sulla prenotazione per quell’ordine, **versione attesa** ammessa al momento dell’invio (**Versioning / concorrenza reale**), oltre permessi di ruolo |
| Annullare ordine (`→ ANNULLATO`) | **Solo** propri ordini, **fino a `TERMINATO` escluso** (regole dettaglio §7) |
| Modificare ordini `INVIATO`, `LETTO`, `TERMINATO` | **No** |
| Modificare ordini di **altri** camerieri | **No** |
| Vedere ordini in OrdiniSerata (lista globale Ordini) | **No** — vedi **vista contestuale prenotazione / “tavolo”** (§9) per lettura sulle **proprie** azioni e ordini visibili in quel contesto |
| Cambiare stato `INVIATO` / `LETTO` / `TERMINATO` | **No** (compito cambusiere / owner) |

### 6.2 Cambusiere

| Azione | Consentito |
|--------|------------|
| Visualizzare ordini | Ordini in stato **`INVIATO`** e successivi (`LETTO`, `TERMINATO`) in OrdiniSerata e contesti operativi; **non** gestisce BOZZA altrui in quella vista salvo policy esplicita |
| Segnare **`LETTO`** | Sì (transizioni §4) |
| Segnare **`TERMINATO`** | Sì (transizioni §4) |
| Annullare ordine | Sì, **fino a `TERMINATO` escluso** (§7; motivo obbligatorio dove previsto) |
| Modificare **contenuto** ordine (righe, qty, note, prezzi snapshot coerenti con regole prodotto) | Sì **solo** se ordine **non** è `TERMINATO` (quindi `INVIATO`, `LETTO`, `BOZZA` se di pertinenza); **ogni** modifica richiede **motivo obbligatorio**, **audit completo** (**Audit**) e **versione attesa** al submit (**Versioning / concorrenza reale**) |
| Creare ordine | Sì (con scelta **prenotazione**; §5.3), con vincoli **budget prenotazione** e **lock prenotazione** come da specifica |

### 6.3 Manager

| Azione | Consentito |
|--------|------------|
| Storico ordini | Sì, lettura |
| OrdiniSerata operativa | **Decisione di specifica:** **sola lettura** (nessuna creazione/stato/annullamento) oppure nascosta se non necessaria; **default:** **accesso lettura OrdiniSerata** per supervisione senza mutazioni. |
| Modifica dati ordini | No |

### 6.4 Owner

- Accesso **completo** alle funzioni cambusiere (creazione, stato, annullamento nei limiti di §4 e §7), più **forzatura sblocco lock prenotazione** (sezione **Lock prenotazione**).
- **Ogni** azione privilegiata è tracciata secondo **Audit** (stessi vincoli motivo/audit delle modifiche cambusiere dove applicabile).

---

## Regole di modifica ordine

- **Cameriere:** contenuto ordine modificabile **solo** in **BOZZA** e **con lock valido** sulla prenotazione (**Lock prenotazione**); **ogni** salvataggio richiede **versione attesa** valida (**Versioning / concorrenza reale**). Dopo **`INVIATO`** è **immutabile** per il cameriere. Profilo operativo server: **Mapping operativo API / server flow della Ordini** (operazioni **7**, **8** per cameriere; **10** per cambusiere/owner).
- **Correzione post-invio (cameriere):** **annullare** l’ordine (ove consentito, §7) e **crearne uno nuovo**.
- **Eccezione cambusiere:** può modificare il **contenuto** di ordini **non `TERMINATO`** (`INVIATO`, `LETTO`, e `BOZZA` se di sua competenza operativa), con **motivazione obbligatoria**, **audit completo** (**Audit**, §6.2) e **versione attesa** su ogni mutazione (**Versioning / concorrenza reale**).

---

## 7. Annullamento ordine

### 7.1 Stati da cui è ammesso

| Stato corrente | Annullamento (`→ ANNULLATO`) |
|----------------|------------------------------|
| **BOZZA** | Sì (cameriere creatore, cambusiere, owner; motivo opzionale salvo policy club) |
| **INVIATO** | Sì (soggetti §6; motivo opzionale salvo policy club) |
| **LETTO** | Sì, con **motivazione obbligatoria** |
| **TERMINATO** | **No** |
| **ANNULLATO** | N/A (stato finale) |

### 7.2 Regole

- **Non** eliminare il record: `status` diventa **`ANNULLATO`**; l’ordine resta in **storico** e in tracciamento (§2.2).
- Escludere `ANNULLATO` dalla lista operativa OrdiniSerata salvo filtro esplicito (§2.1).
- **Scadenza BOZZA** (dominio **Gestione BOZZA**, **Contratto server-side della BOZZA**) **non** sostituisce l’annullamento: un record **scaduto** come bozza **non** assume `ANNULLATO` per effetto **esclusivo** della scadenza; passaggio a **`ANNULLATO`** richiede **transizione esplicita** ammessa da §4/§7.

### 7.3 Audit (evento annullamento)

Per ogni annullamento registrare almeno: **utente**, **timestamp**, **`cancelReason`** / motivo quando **obbligatorio** (§7.1). Dettaglio struttura in **Audit**.

### 7.4 UX

- Richiedere **conferma esplicita** (modale) dove l’azione ha impatto operativo; testo che chiarisce che l’ordine resta in archivio come `ANNULLATO`.

---

## Audit

Tracciare almeno i seguenti **eventi** (log applicativo o tabella dedicata, tenant-scoped):

- creazione ordine;
- scadenza / marcatura **BOZZA scaduta** (ove tracciata come evento di dominio);
- modifica contenuto / righe (inclusi interventi cambusiere);
- invio (`BOZZA` → `INVIATO`);
- cambio stato (`INVIATO` ↔ `LETTO` ↔ `TERMINATO`, ecc., secondo §4);
- annullamento (`→ ANNULLATO`);
- modifiche cambusiere su ordine **non `TERMINATO`**;
- **aumento budget prenotazione** (o equivalente configurazione che sblocca importi per la prenotazione).

**Per ogni evento** (campi minimi concettuali):

- utente (`actor` / `userId`);
- timestamp;
- azione (tipo normalizzato);
- entità — **pivot:** `orderId`, `reservationId`, `eventId` (sempre pertinenti dove applicabile); `venueTableId` / etichetta tavolo come contesto **derivato** (su `Order` è **sempre valorizzato**), mai sostituto del pivot prenotazione;
- **motivo** (`reason` / `cancelReason`), **obbligatorio** quando la regola lo impone (annullamento da **LETTO**, **ogni** modifica contenuto da **cambusiere**, forzature owner ove previste).

**Vincolo:** modifiche al contenuto ordine da parte del **cambusiere** → **sempre** motivo obbligatorio + audit **completo** (prima/dopo o payload diff a livello implementativo).

**BOZZA / scadenza:** i tipi di evento e i timestamp registrati per **scadenza** o **marcatura bozza scaduta** devono essere **coerenti** con la **valutazione canonica** e con il **Contratto server-side della BOZZA**; l’audit **non** ridefinisce validità o transizioni.

**Nota:** il tracciamento **owner** rientra negli stessi requisiti; non è richiesta una sezione separata se il modello eventi è unificato.

---

## 8. Realtime, badge e notifiche

### 8.1 Requisiti funzionali

| Evento | Comportamento atteso |
|--------|----------------------|
| Nuovo ordine / BOZZA | Aggiornamento **vista contestuale prenotazione** (UI può essere etichettata “tavolo”) per utenti autorizzati sugli **ordini di quella prenotazione**; **OrdiniSerata** per cambusiere rispetta il dataset §2.1 (**senza** BOZZA in default operativo; **senza** trattare BOZZA scaduta come ordine operativo — **Gestione BOZZA**). |
| Ordine a **`INVIATO`** | Entra nel flusso Ordini: visibile in **OrdiniSerata** senza refresh manuale ove applicabile; viste legate agli **ordini della prenotazione** aggiornate. |
| Cambio stato | Propagato immediatamente; client autorizzati ricevono il nuovo `status`. |
| Annullamento (`ANNULLATO`) | Ordine **esce** dalle viste operative **default** (§2.1); resta tracciato e consultabile dove previsto (storico prenotazione/serata, filtri, **Audit**). |

**Meccanismo:** non prescritto (SSE, WebSocket, polling intelligente, Supabase, Pusher, ecc.). **Requisito:** latenza percepita &lt; 2 s in condizioni normali; degrado graceful se connessione assente (§13).

### 8.2 Badge cambusiere

- **Conteggio** degli ordini in stato **`INVIATO`** ancora **non** segnati **`LETTO`** (coda “da prendere in carico”), aggregato sulla **serata aperta** — **decisione di specifica:** badge = ordini `INVIATO` con assenza di `LETTO` (equivalente operativo a “nuovi per la Ordini”). Il conteggio **non** è definito per “tavolo standard” come entità; riflette la coda **ordini** (ciascuno legato a una **prenotazione**).
- Visibile in punto navigazione Ordini / OrdiniSerata (implementazione layout lasciata al design system).
- Aggiornamento in tempo reale con le stesse garanzie del §8.1.

### 8.3 Idempotenza e duplicati (collegamento §11)

Il canale realtime **non** deve creare ordini duplicati: la fonte di verità resta il server; eventi client sono **notifiche** di stato.

---

## 9. Vista tavolo (UI) / contesto prenotazione (logica)

Contesto: schermata che in UI può essere presentata come “tavolo” nella serata aperta; **logicamente** è il contesto della **prenotazione** (`reservationId`) e del suo `eventId`. Il tavolo mostrato è **etichetta / posizione fisica derivata**.

### 9.1 Cameriere

- Elenco **tutti** gli **ordini della prenotazione** per quella serata con `status` ≠ `ANNULLATO`, **incluse** le **BOZZA attive** e le **BOZZA scadute** **solo** come bozze **non** operative (etichetta/stato distinti; **non** confondere con ordini inviati — **Gestione BOZZA**), per **lettura** e contesto operativo.
- **Azioni** di modifica contenuto e invio (`BOZZA` → `INVIATO`) secondo §6.1 e **Lock prenotazione** (detenzione lock); annullamento e altre azioni secondo §6.1, §7.
- UI: distinguere visivamente “propri” vs “altri” (es. badge o raggruppamento) senza nascondere il **totale impegnato sulla prenotazione** (somma ordini validi; coerente §5.4).

### 9.2 Cambusiere (e owner in contesto prenotazione se previsto)

- Elenco **tutti** gli **ordini della prenotazione** per quella serata con `status` ≠ `ANNULLATO` (salvo filtro esplicito).
- Può usare link/azione verso OrdiniSerata per cambio stato se la UI non duplica i controlli — **decisione di specifica:** almeno **visualizzazione completa** degli ordini della prenotazione; azioni stato **da OrdiniSerata** o **dalla vista contestuale** — **entrambe consentite** se permessi rispettati.

---

## 10. Chiusura serata

Quando la serata passa da aperta a chiusa:

1. **OrdiniSerata** diventa **vuota** (nessun ordine della vecchia serata in vista operativa).
2. Tutti gli ordini di quella serata:
   - restano in DB con stesso `eventId` e rispettivo `reservationId`;
   - compaiono nello **Storico ordini** (gruppo serata; consultazione per **prenotazione** o viste derivate);
   - sono **read-only** (nessuna mutazione stato/annullamento/righe).
3. Eventuali tentativi di API di mutazione su ordini di serata chiusa: **rifiutati** con errore applicativo chiaro (`SERATA_CLOSED`, o equivalente documentato).

**Nota:** lo **snapshot** storico conserva lo `status` effettivo alla chiusura (es. `BOZZA` non inviata, `INVIATO`, `LETTO`, `TERMINATO`, `ANNULLATO`) senza normalizzazioni.

---

## 11. Edge cases

| Scenario | Comportamento |
|----------|---------------|
| Prodotto rimosso dal Menu dopo creazione ordine | Storico ordine **invariato**; il prodotto **non** è più selezionabile per **nuovi** ordini. |
| Cambio prezzo prodotto | Nuovi ordini usano nuovo prezzo al submit server-side; ordini esistenti **invariati** (snapshot). |
| Doppio click / doppio submit creazione | Server deve garantire **idempotenza** tramite **idempotency key** (header o campo UUID inviato una volta dal client) oppure deduplica su finestra temporale + stesso utente + stesso payload hash — **decisione di specifica:** **obbligatorio** `Idempotency-Key` (o campo body) per `POST` creazione ordine; stessa chiave entro TTL (es. 24h) → stessa risposta senza secondo ordine. Su **BOZZA scaduta**, retry / replay **non** devono riattivare né inviare la bozza (**Gestione BOZZA**, **Contratto server-side della BOZZA**, **Mapping operativo API / server flow della Ordini**, **Regola deterministica per richieste tardive**). |
| Serata chiusa durante compilazione ordine | Al submit: **blocco** con messaggio “Serata non più aperta”; nessun insert. |
| Perdita connessione durante submit | UI in stato errore con possibilità **retry** solo se idempotency evita duplicati (§12); su mutazioni versionate, retry **non** aggira **`ORDER_VERSION_CONFLICT`** / stale — serve riallineamento versione (**Versioning / concorrenza reale**). |
| Unico tavolo eliminato/ricreato a metà serata | Ordini restano legati alla **prenotazione** (`reservationId`); `venueTableId` / snapshot possono riferire l’identificativo fisico originale. Se il tavolo non esiste più, in storico mostrare `tableNameSnapshot` e indicatore “tavolo non più attivo” opzionale in UI. |
| Cambio ruolo utente a caldo | Permessi valutati **per richiesta** sul server (non cache client per decisioni sicurezza). |

---

## 12. UX e comportamenti UI

### 12.1 Invio ordine

- Pulsante primario **Invia ordine** disabilitato se nessuna riga valida.
- Durante submit: **loading** su pulsante + blocco doppio invio lato client.
- Successo: feedback chiaro (toast o banner) “Ordine inviato”; ritorno alla **lista ordini della prenotazione** (vista UI “tavolo” se usata) o OrdiniSerata secondo contesto.
- Errore: messaggio umano (non stack trace); codice errore opzionale in modalità debug.
- L’**ammissibilità** dell’invio e il **successo** della mutazione sono **solo server-side**; includono **versione attesa** ove obbligatoria (**Versioning / concorrenza reale**). La UI **non** sostituisce il controllo di versione.

### 12.2 Cambio stato (cambusiere)

- Azioni esplicite per transizione ammessa (pulsanti o menu): **`INVIATO`** → **`LETTO`** → **`TERMINATO`** (e salti ammessi §4).
- Conferma modale **opzionale** su transizioni critiche — **default:** conferma soft su **`TERMINATO`** o annullamento da **`LETTO`** se il club riduce errori operativi.
- Ogni submit di cambio stato deve portare la **versione attesa** richiesta dal server (**Versioning / concorrenza reale**); in caso di conflitto la UI **ricarica** lo stato e **non** assume retry cieco.

### 12.3 Liste e filtri

- Empty state chiaro: “Nessun ordine per i filtri selezionati” vs “Nessuna serata aperta”.
- Persistenza filtri opzionale (localStorage) — non obbligatoria nella v1.

### 12.4 Accessibilità minima

- Stato ordine non solo a colore (testo o icona + label).
- `role="alert"` per errori bloccanti se si usa pattern già presente in Tavó.

---

## 13. Considerazioni architetturali (non prescrittive di stack)

### 13.1 Realtime — rischi

- Connessioni instabili mobile: prevedere **reconnect** e **sync differenziale** (ultimo `updatedAt` o versione ordine).
- Ordine di eventi: **versioning** ordine (`version` monotono o equivalente) per allineare la UI; la **mutazione** server **accetta** la write **solo** se la **versione attesa** coincide — **vietato** successo su **write stantia** (**Versioning / concorrenza reale**). **Non** si assume “ultima write vince” **senza** controllo atomico di versione.
- Il canale **realtime** e gli eventi push **non** sono **fonte di verità** sulla **validità** della BOZZA (**attiva** / **scaduta**): la verità resta la **valutazione canonica server** su operazioni rilevanti (**Gestione BOZZA** — **Fonte di verità, modello di validità e atomicità della BOZZA**; **Contratto server-side della BOZZA** — stesso perimetro delle letture/mutazioni).

### 13.2 Concorrenza

- Due cambusieri cambiano stato contemporaneamente: **una** transizione vince; l’altro client riceve errore **stabile** di stato / versione (es. **`ORDER_VERSION_CONFLICT`**, **`STATO_NON_COMPATIBILE`**) o evento realtime con stato nuovo — cfr. **Versioning / concorrenza reale**.
- **Cameriere — nuova BOZZA sulla stessa prenotazione:** **non** consentita in parallelo tra camerieri diversi: **lock prenotazione** durante BOZZA altrui (sezione **Lock prenotazione**); il server rifiuta con codice dedicato (es. `RESERVATION_LOCKED_BY_DRAFT`). Esiti su BOZZA concorrenti restano vincolati dal **Contratto server-side della BOZZA** e dal **versioning** sulle mutazioni successive (**Versioning / concorrenza reale**).

### 13.3 Consistenza dati

- **Single source of truth:** database tenant-scoped.
- Snapshot obbligatori su Order/OrderItem per immutabilità storica.
- Chiusura serata: job o transizione atomica che impedisce nuovi insert per `eventId` chiuso.
- Per la **BOZZA**, la **consistenza percepita** dal client deve coincidere con la **valutazione canonica server** (lazy, atomicità check+write, richieste tardive): cfr. **Gestione BOZZA** — **Fonte di verità, modello di validità e atomicità della BOZZA** e **Contratto server-side della BOZZA** (unico perimetro; nessuna logica divergente tra entrypoint). Le **mutazioni** su ordine richiedono anche **versioning** atomico ove applicabile (**Versioning / concorrenza reale**).

### 13.4 Idempotenza

- Obbligatoria su creazione ordine (§11) e su operazioni che possono **consumare budget** (**Budget enforcement atomico**); su mutazioni **BOZZA** che persistono o inviano: coerente con **Gestione BOZZA**, **Contratto server-side della BOZZA**, **Fonte di verità, modello di validità e atomicità della BOZZA** e **Regola deterministica per richieste tardive** (retry e replay **non** riattivano bozze scadute, **non** eludono atomicità server). L’**idempotenza** **non** sostituisce il **controllo di versione** sulle mutazioni che lo richiedono (**Versioning / concorrenza reale**).
- Opzionale su cambio stato con stesso valore → **no-op** idempotente lato server (non errore).

### 13.5 Gestione errori API

- Contratti errori strutturati (`code`, `message`, `requestId`) allineati al resto di Tavó.
- Codici suggeriti: `NO_OPEN_EVENT`, `RESERVATION_NOT_IN_EVENT`, `RESERVATION_LOCKED_BY_DRAFT`, `LOCK_NON_VALIDO`, `BOZZA_SCADUTA`, `BOZZA_NON_EDITABILE`, `INVIO_NON_CONSENTITO_SU_BOZZA_SCADUTA`, `BUDGET_EXCEEDED`, `ORDER_NOT_MODIFIABLE`, `ORDER_ALREADY_ANNULLED`, `ORDER_ALREADY_PROCESSED`, `ORDER_VERSION_CONFLICT`, `VERSIONE_ATTESA_MANCANTE`, `SCRITTURA_STANTIA`, `STATO_NON_COMPATIBILE`, `OPERAZIONE_NON_CONSENTITA`, `FORBIDDEN`, `IDEMPOTENCY_REPLAY` (cfr. **Budget enforcement atomico (hard constraint)**, **Gestione BOZZA (scadenza, lock, cleanup)**, **Contratto server-side della BOZZA** — **Error model server-side della BOZZA** — e **Versioning / concorrenza reale** — **Error model della concorrenza reale**). `SCRITTURA_STANTIA` e `ORDER_VERSION_CONFLICT` sono **varianti semanticamente equivalenti** per **stale write**; usarne **una** in API con mapping stabile.
- Per operazioni su **BOZZA**: **vietati** esiti generici o ambigui che non permettano di distinguere **scadenza**, **non editabilità**, **lock non valido**, **invio non consentito** e **conflitto di versione**; le risposte devono essere **deterministiche** per la stessa condizione dominio (cfr. **Conseguenze sugli errori (BOZZA / lock)** in **Fonte di verità, modello di validità e atomicità della BOZZA**, categorie in **Error model server-side della BOZZA** e **Versioning / concorrenza reale**).
- L’associazione **operazione logica → controlli → codici** è ricapitolata nel **Mapping operativo API / server flow della Ordini**; **vietata** implementazione ad hoc per entrypoint che bypassa quella mappa.

---

## 14. Regole di qualità del documento

- Terminologia **stabile** (stessi nomi campi §3 in API e UI interna).
- Nessuna funzione descritta solo “a parole vaghe”: ogni azione ha **precondizioni**, **effetti**, **permessi**.
- Ove è stata necessaria una scelta (es. timeout **lock** ~120 s con rilascio lock e BOZZA persistita, **`T_bozza`** e **Gestione BOZZA**, salto `INVIATO` → `TERMINATO`), è **esplicitata** come decisione di specifica.
- La **BOZZA** in lettura/scrittura server è vincolata dal **Contratto server-side della BOZZA**: **nessun** entrypoint backend applica regole **divergenti** sulla stessa BOZZA.
- **Versioning / concorrenza reale** è vincolante per le mutazioni **concorrenza-sensibili**: **lock**, **BOZZA attiva** e **lettura recente** **non** sostituiscono la **versione attesa** atomica.
- **Mapping operativo API / server flow della Ordini:** ogni entrypoint che implementa un’operazione elencata nel mapping deve applicare **lo stesso insieme** di controlli e **errori coerenti**; **vietate** varianti divergenti.

---

## 15. Checklist implementazione (riferimento rapido)

- [ ] API CRUD ordine con tenant + evento aperto + `reservationId` + idempotenza creazione  
- [ ] Snapshot prezzi/nomi server-side al create  
- [ ] Macchina a stati `BOZZA` → `INVIATO` → `LETTO` → `TERMINATO` + `ANNULLATO`; vincoli §4  
- [ ] Lock prenotazione (BOZZA cameriere) + timeout ~120 s (**rilascio lock**, BOZZA persistita; riacquisizione **solo** se BOZZA ancora **attiva**; **Gestione BOZZA**) + override owner con audit  
- [ ] **Gestione BOZZA** + **Contratto server-side della BOZZA:** `T_bozza`, ultima attività significativa, scadenza, cleanup opportunistico + job, anti-zombie, codici errore dedicati; **Fonte di verità server**, lazy canonico, atomicità check+write, richieste tardive deterministiche; **unico perimetro** canonico (handler, job, letture operative)  
- [ ] **Versioning / concorrenza reale:** versione attesa su modifica BOZZA, invio, annullamento, modifica contenuto cambusiere, transizioni stato; atomicità check versione + write; errori distinti (`VERSIONE_ATTESA_MANCANTE`, `SCRITTURA_STANTIA` / `ORDER_VERSION_CONFLICT`, …); **nessun** bypass per lock o BOZZA attiva soli  
- [ ] **Mapping operativo API / server flow della Ordini:** tabella cross-operazione rispettata; **nessun** entrypoint con controlli divergenti sulla stessa operazione logica  
- [ ] Permessi per ruolo su ogni endpoint (§6)  
- [ ] OrdiniSerata + filtri + sort (§2.1)  
- [ ] Storico raggruppato per serata inclusi `ANNULLATO` etichettati (manager/owner)  
- [ ] Vista UI “tavolo”: lettura ordini della prenotazione per cameriere, azioni BOZZA secondo lock + §6.1 + **versione attesa** (**Versioning / concorrenza reale**)  
- [ ] Realtime + badge ordini `INVIATO` non ancora `LETTO` (coda ordini serata, non pivot tavolo)  
- [ ] Budget prenotazione **bloccante** + **Budget enforcement atomico** (transazione / update condizionale / equivalente; §5.4 + sezione dedicata)  
- [ ] **Audit** unificato (eventi sezione **Audit**; motivo obbligatorio modifiche cambusiere)  
- [ ] Blocco submit su serata chiusa  

---

# Rischi e punti critici

1. **Fonte “budget prenotazione”:** se non esiste ancora nel modello dati Tavó, è un **blocco funzionale** per il requisito UI obbligatorio; va progettato e versionato **prima** del rilascio Ordini operativa. L’enforcement **atomico** (**Budget enforcement atomico**) è vincolante per evitare sforamenti sotto concorrenza.

2. **Realtime su reti deboli:** rischio di UI “fantasma” o conteggi badge errati senza strategia di **re-sync** e **versioning** ordine; rischio di **submit su dato stantio** se il client **non** gestisce **`ORDER_VERSION_CONFLICT`** / equivalenti (**Versioning / concorrenza reale**).

3. **Doppio submit senza idempotenza:** rischio duplicazione ordini e contestazioni economiche; mitigazione **obbligatoria** lato server, in coerenza con **Budget enforcement atomico**, **Gestione BOZZA**, **Contratto server-side della BOZZA**, **Mapping operativo API / server flow della Ordini** e §11.

4. **Allineamento ruoli Tavó vs etichette “cameriere/cambusiere”:** errore di mapping permessi espone dati tra staff o blocca operatività; richiede tabella di mapping e test di sicurezza.

5. **Chiusura serata durante invio:** race tra client e server; solo validazione server + messaggio chiaro non bastano senza **chiusura transazionale** che rifiuti insert dopo flip stato evento.

6. **Prodotto disattivato a metà composizione:** UX da definire (rimozione automatica riga o warning); impatto su coerenza carrello.

7. **Audit e motivazioni:** assenza di motivo su modifica cambusiere o annullamento da `LETTO` espone a contestazioni e gap compliance; enforcement **server-side** obbligatorio.

8. **Salto `INVIATO` → `TERMINATO`:** utile operativamente ma riduce granularità su tempo in `LETTO`; se serve reportistica, valutare obbligatorietà passaggio intermedio per certi tenant.

9. **Carico su eventi realtime** con molte prenotazioni/ordini: necessità di **paginazione** o **cursor** in OrdiniSerata e limiti di payload evento per non degradare il client.

10. **Consistenza fuso orario:** `createdAt` in UTC è corretto; errori di display locale possono generare contestazioni su “ordine fuori sequenza” se non uniformati con il resto dell’app.
