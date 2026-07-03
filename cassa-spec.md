# Modulo Cassa — Specifica funzionale e tecnica

**Versione documento:** 0.2 (draft di specifica, pre-implementazione — passata da verifica avversariale fonti + revisione interna)
**Prodotto:** Tavò (gestionale multitenant per discoteche / locali)
**Stack:** Next.js (App Router) + Drizzle ORM + Supabase/Postgres
**Ambito:** modulo **Cassa** — incasso, emissione documento commerciale, integrazione POS certificato, Registratore Telematico, magazzino a ricetta
**Stato modulo:** non implementato. Questo documento è la base di scoping; le decisioni "MUST" sono vincolanti, le aperture sono tracciate in §10/§11.

> **Premessa sulle fonti fiscali.** Le affermazioni normative (RT, documento commerciale, collegamento POS-RT, mismatch metodo di pagamento) sono fondate sul dossier di ricerca verificato allegato allo scoping. Dove la ricerca ha **corretto** un'assunzione (verdetti `partially_correct` / `refuted`), la specifica recepisce la correzione. La normativa fiscale italiana cambia spesso: **prima del go-live serve validazione di un commercialista/consulente fiscale** (vedi §10) e, per gli RT, la conferma del produttore certificato. Questa specifica non è consulenza fiscale.

---

## 1. Obiettivo e contesto del modulo

### 1.1 Cosa fa il modulo Cassa

Il modulo **Cassa** chiude il ciclo operativo che oggi in Tavò si ferma a `TERMINATO` (consumo confermato, stock scalato): trasforma un **ordine/conto di serata** in un **incasso reale** e nel relativo **documento commerciale fiscale**, garantendo che il **metodo di pagamento dichiarato sul documento coincida con il pagamento realmente avvenuto**.

In sintesi il modulo deve:

1. Aggregare gli importi da incassare (per prenotazione/tavolo, per walk-in al bancone, o per importo libero alla cassa).
2. Pilotare l'incasso reale: contante gestito a mano, carta gestita tramite **POS certificato** (Modello B) con esito reale atteso.
3. Emettere il **documento commerciale** tramite **Registratore Telematico (RT)** certificato, con il **metodo di pagamento derivato dall'incasso reale**, non scelto a mano.
4. Tracciare la macchina a stati del pagamento (audit completo) e collegare incasso ⇄ documento ⇄ ordine ⇄ stock.
5. Gestire la **sessione di cassa** (apertura/chiusura turno, riconciliazione contante e elettronico).

### 1.2 Dove si colloca nell'architettura Tavò

Il modulo riusa i pilastri già in produzione e ne diventa il consumatore "a valle":

| Modulo esistente | Stato (giugno 2026) | Ruolo verso Cassa |
|---|---|---|
| **Ordini / Cambusa** (`event_orders`, `event_order_items`) | Backend + UI completi, state machine `BOZZA→INVIATO→LETTO→TERMINATO+ANNULLATO`, optimistic `version`, realtime SSE | Sorgente delle righe da incassare; il pagamento si aggancia all'ordine (o aggrega più ordini della stessa prenotazione). |
| **Magazzino** (`warehouse_zones`, `warehouse_stock`, `stock_movements`, `stock_loads`) | MVP completo (catalogo/zone/stock/OCR bolle/movimenti/alert) | Lo scarico stock è già pilotato dalle transizioni ordine. La Cassa **non riscala** lo stock: si aggancia a valle. La **ricetta/BOM** (§6) estende questo modulo. |
| **Serate / Eventi** (`events`) | Lifecycle completo, max 1 serata aperta per tenant | Contesto temporale: una sessione di cassa e i pagamenti vivono dentro una serata. |
| **Liste / Ingressi** (`pr_list_entries`, check-in QR) | Completo | Sorgente di incassi "ingresso/prevendita" eventualmente scontrinabili dalla cassa. |
| **Menu** (`menus`, `menu_items`) | ~95% | Sorgente prezzo di vendita (già: il composer legge `menu_items.price_cents`, non `products.default_price_cents`). |
| **RBAC / membership** | Pilota completo, ruoli owner/admin/manager/cassa | Il ruolo `cassa` (già previsto in `validRoles`) è l'attore primario di questo modulo. |

### 1.3 Vincoli architetturali ereditati (non negoziabili)

Coerenza con le convenzioni del repo (vedi `cambusa-spec.md` e memoria progetto):

- **Importi sempre in centesimi interi** (`integer`), mai float. Coerente con `event_orders.total_cents`, `menu_items.price_cents`.
- **Snapshot immutabili**: nome/prezzo congelati all'inserimento riga; lo storico non si ricalcola. La Cassa eredita questo principio per le righe del documento.
- **Multitenant**: ogni entità ha `tenant_id`; le query partizionano sempre per tenant.
- **Soft archive, mai DELETE** sulle entità con valore storico/fiscale. Un documento fiscale emesso **non si cancella mai** (al limite si annulla con documento di reso/storno fiscale).
- **Optimistic concurrency** via `version` dove ci sono mutazioni concorrenti.
- **Transazioni**: il repo attuale è su better-sqlite3 SYNC in locale; il target Postgres/Supabase consente transazioni async standard. Il principio resta: **scalo stock + transizione + audit nello stesso perimetro atomico**. La transizione di pagamento verso "documento emesso" ha però una parte **non transazionale** (la chiamata al POS e all'RT sono I/O esterni): vedi §3 per la gestione idempotente.

---

## 2. Il problema fiscale: mismatch metodo di pagamento

### 2.1 Perché è critico in Italia

In Italia ogni operazione al pubblico genera un **documento commerciale** (ha sostituito scontrino/ricevuta fiscale dal 1° gennaio 2021), emesso e trasmesso telematicamente all'Agenzia delle Entrate tramite **Registratore Telematico (RT)** o procedura certificata. L'RT **memorizza il metodo di pagamento** (contante / moneta elettronica) per ogni singolo documento commerciale, e **trasmette all'Agenzia il totale giornaliero dei corrispettivi per metodo** (non i dati identificativi del cliente né la singola transazione). Riferimenti: D.Lgs. 127/2015 art. 2, D.M. 7 dicembre 2016.

Il rischio è il **disallineamento tra metodo dichiarato e pagamento reale**:

- Se il locale incassa con **carta** ma lo scontrino dichiara **contante** (o viceversa), e i totali non tornano, si apre l'esposizione ad **accertamento e sanzioni**.

### 2.2 Cosa è davvero incrociabile (correzione dalla ricerca)

Il dossier corregge un'assunzione comune. Il mismatch **non** è rilevabile transazione-per-transazione, ma **a livello aggregato**:

- L'RT trasmette all'Agenzia il **totale giornaliero degli incassi in moneta elettronica** (senza dati identificativi del cliente, D.Lgs. 127/2015 art. 2 c. 3).
- Gli acquirer/PSP dei POS trasmettono **aggregati mensili** dei pagamenti elettronici per esercente.
- L'Agenzia incrocia "totale elettronico dichiarato dall'RT" vs "totale elettronico transitato sui POS". **Se l'RT dichiara solo contante in un giorno/mese ma sul POS dell'esercente passano incassi elettronici → mismatch → controllo.**
- Il collegamento è **logico**, non transazionale: il sistema non mappa "questo contante dichiarato = questa transazione POS".

**Conseguenza progettuale:** la difesa non è "mai sbagliare la singola transazione" (impossibile imporlo a un cassiere distratto), ma **rendere strutturalmente impossibile dichiarare un metodo diverso da quello realmente incassato**. Da qui il principio di §3.

### 2.3 Collegamento POS-RT (correzione `refuted`)

**Smentito** che l'obbligo di collegamento POS-RT sia stato rinviato o non operativo. È **vigente e operativo**:

- Introdotto dalla Legge di Bilancio 2025 (L. 207/2024, art. 1 commi 74-77), attuato dal Provvedimento Agenzia Entrate n. 424470 del 31 ottobre 2025.
- Collegamento **logico** (non fisico) via portale "Fatture e Corrispettivi"; servizio attivo dal 5 marzo 2026; prima scadenza 20 aprile 2026 per i POS già attivi al 1° gennaio 2026.
- **Sanzioni**: da 1.000 a 4.000 € per mancata associazione; 100 € per operazione per mancata trasmissione dati; sospensione attività fino a 6 mesi.

**Conseguenza progettuale:** Tavò deve gestire (o documentare a carico dell'esercente) l'**abbinamento POS↔RT** nel portale AdE. Se Tavò fornisce sia il POS certificato sia l'RT certificato, l'onboarding di un locale deve includere questo step. Vedi §5.5 e MUST in §9.

---

## 3. Principio risolutivo: il pagamento reale comanda lo scontrino

### 3.1 Regola di dominio (vincolante)

> **Il metodo di pagamento NON è un bottone libero. È il pagamento realmente avvenuto a determinare quale documento commerciale viene emesso e con quale metodo.**

Operativamente:

- **Incasso elettronico (carta):** l'importo viene inviato al **POS certificato**, si attende l'**esito reale** della transazione. Solo a **conferma** (`paid`) si emette il documento commerciale con `payment_method = ELETTRONICO`. Se il POS **fallisce/annulla/va in timeout** → **nessun documento elettronico** viene emesso; il pagamento torna in stato `failed`/`cancelled` e la cassa ripropone la scelta.
- **Incasso contante:** non c'è device da pilotare; il cassiere conferma l'incasso a mano e si emette documento con `payment_method = CONTANTE`. Qui la garanzia anti-errore è più debole (è il cassiere a dichiarare il contante): mitigazione = riconciliazione di sessione (§3.6, §7).
- **Pagamento misto** (parte carta, parte contante): consentito; il documento riporta gli importi per metodo. La quota carta deve comunque transitare e confermarsi sul POS prima dell'emissione.

### 3.2 Macchina a stati del pagamento

Stati di una entità **Payment** (un tentativo/atto di incasso, agganciato a un conto/ordine):

| Stato | Significato | Documento fiscale emesso? |
|---|---|---|
| `pending` | Pagamento creato, importo e metodo-target noti, non ancora avviato | No |
| `authorizing` | (Solo carta) importo inviato al POS, in attesa esito reale (carta inserita/tap, PIN, rete) | No |
| `paid` | Incasso reale confermato (POS `succeeded`, o contante confermato dal cassiere) | Non ancora (trigger emissione) |
| `receipt_emitted` | Documento commerciale emesso e trasmesso dall'RT, agganciato al pagamento | **Sì** |
| `failed` | (Solo carta) POS ha rifiutato/declinato/errore tecnico | No |
| `cancelled` | Annullato prima del `paid` (operatore annulla, timeout, carta ritirata) | No |
| `refunded` | Pagamento già `receipt_emitted` poi stornato/rimborsato (genera documento di reso) | Sì + documento di reso |

### 3.3 Diagramma testuale delle transizioni

```
                              (contante: conferma cassiere)
                    ┌────────────────────────────────────────────┐
                    │                                             ▼
  [creazione]   pending ──(carta: invia importo al POS)──► authorizing ──(POS succeeded)──► paid
                    │                                             │                           │
                    │                                             │ (POS declined/error/      │ (emetti doc.
                    │ (operatore annulla                          │  timeout)                 │  commerciale via RT)
                    │  prima di avviare)                          ▼                           ▼
                    ▼                                          failed                   receipt_emitted
                cancelled                                         │                           │
                                                                  │ (operatore ritenta)       │ (storno / reso)
                                                                  └──► pending                ▼
                                                                                          refunded

  Invarianti:
  - receipt_emitted è raggiungibile SOLO da paid.
  - paid (carta) è raggiungibile SOLO da authorizing con esito reale POS = succeeded.
  - failed/cancelled NON emettono mai documento.
  - Da failed si può tornare a pending (nuovo tentativo) senza emettere nulla.
  - refunded è raggiungibile SOLO da receipt_emitted.
  - Nessuna transizione retrograda verso pending da paid/receipt_emitted.
```

### 3.4 Regola anti-mismatch (la più importante)

L'emissione del documento (`paid → receipt_emitted`) **legge il metodo dal Payment realmente confermato**, non da un input UI separato:

- Se `paid` deriva da `authorizing` su POS → `payment_method = ELETTRONICO` (forzato).
- Se `paid` deriva da conferma contante → `payment_method = CONTANTE`.
- Per pagamenti misti, il documento somma le quote per metodo prese dai singoli `Payment`/`PaymentSplit` confermati.

**Non esiste un percorso che permetta di emettere un documento elettronico senza un esito POS `succeeded`, né un documento contante per un importo che è transitato su POS.**

### 3.5 Ordine delle operazioni e idempotenza (carta)

Il punto delicato è che **POS** e **RT** sono due I/O esterni distinti e non transazionali. Sequenza obbligata per la carta:

1. **DB (tx):** crea `Payment` in `pending` con importo, metodo-target `ELETTRONICO`, riferimento conto/ordine, `idempotency_key`.
2. **POS:** crea l'intent di pagamento sul provider (es. Stripe `PaymentIntent` con `payment_method_types=['card_present']`), invia al reader, stato `authorizing`.
3. **POS esito reale** (webhook + polling di sicurezza): `succeeded` → `paid`; `failed`/`canceled` → `failed`/`cancelled`. **Mai** marcare `paid` da una risposta ottimistica del client: serve l'esito server-side confermato.
4. **RT:** solo su `paid`, invia comando di emissione documento commerciale all'RT con il dettaglio righe + metodo elettronico. Alla conferma RT → `receipt_emitted`, si salva il riferimento documento (numero documento, progressivo, data, eventuale URL/Lottery code).
5. **Failure handling:** se il POS è `succeeded` ma l'RT fallisce l'emissione, il pagamento **resta `paid` ma non `receipt_emitted`**: stato anomalo che genera **alert e coda di retry** (l'incasso è avvenuto, lo scontrino manca → va emesso, non rimborsato, salvo decisione operatore). Vedi §10 (rischio aperto: incasso senza scontrino).

`idempotency_key` su ogni step impedisce doppia cattura / doppio scontrino in caso di retry di rete.

### 3.6 Contante: garanzia debole, mitigazione

Per il contante non c'è device che imponga l'esito reale. Mitigazioni:

- Il documento contante si emette solo su conferma esplicita "incassato".
- **Riconciliazione di sessione cassa (§7):** a fine turno si confronta il **contante teorico** (somma documenti `CONTANTE`) col **contante reale contato in cassetto**; lo scostamento è registrato (`cash_count`). Questo è il controllo che rende difendibile il dato contante a livello aggregato (l'incrocio AdE è aggregato giornaliero/mensile, non per transazione — §2.2).

---

## 4. Architettura pagamenti — Modello B

### 4.1 Cos'è il Modello B

Tavò **non** integra "ogni POS già esistente del locale". Tavò **certifica e fornisce 1-2 provider POS standard**, integrati nativamente e testati end-to-end con la macchina a stati di §3. Il locale, per avere la garanzia anti-mismatch, usa l'hardware/provider certificato.

- **Provider candidati:** **Stripe Terminal** (primario candidato) e **SumUp** (secondario/low-cost).
- **Fallback "modalità manuale non integrata":** solo ripiego. Il cassiere segna a mano l'esito di un POS esterno non integrato. **Nessuna garanzia anti-errore**, va marcato come tale nell'audit (`pos_provider = MANUALE`), e segnalato in UI come modalità a rischio.

### 4.2 Confronto provider certificati

| Criterio | **Stripe Terminal** | **SumUp** | Note dossier |
|---|---|---|---|
| Disponibilità Italia card-present | Sì, paese supportato, EUR locale, no DCC/multivaluta | Sì come prodotto, ma **disponibilità Italia per developer/Cloud API non esplicitamente documentata** | Verificare onboarding IT SumUp prima di committare. |
| Modello integrazione web/SaaS | **Server-driven**: backend crea `PaymentIntent`, pilota WisePOS E / S700 via API; ideale per Next.js | **Cloud API** (Solo readers) da qualsiasi backend HTTPS; meno strumenti avanzati | Stripe più adatto a integrazione custom multi-locale. |
| Esito reale / webhook | `terminal.reader.action_failed`, webhook su esito, capture manuale possibile | Status callback (RECEIVED/STARTED/completion) | Entrambi danno esito server-side reale (requisito §3.3). |
| Hardware | S710/S700, WisePOS E, M2; Verifone/BBPOS | Solo, Solo Lite/Air, 3G, PIN+ | Stripe più ricco; SumUp più economico. |
| Costo hardware (indicativo) | Non pubblicato; ordine via Dashboard/sales; tier Compact/Smart/Smart Advanced | Solo Air ~25£+IVA, Solo ~79£+IVA (prezzi UK proxy, **non IT**) | Prezzi IT da verificare con sales. |
| Commissioni | Card present a tariffa ridotta vs online; Connect: VAT 22% IT sui fee fino 30/6/2026, poi servizio via Irlanda (reverse VAT) | ~1.69% pay-as-you-go / 0.99% con piano (UK proxy) | Verificare tariffe IT reali. |
| Bancomat / PagoBancomat | Visa/Mastercard globali; **Bancomat non garantito** | **Non supporta Bancomat** | **Limite reale in Italia**: PagoBancomat è dominante. Solo Nexi/Poste lo accettano nativamente. Da pesare in §10. |
| Documento fiscale italiano | **NO** — Stripe non emette documento commerciale | **NO** | Conferma cardine: la parte fiscale è **sempre** dell'RT (§5). |
| Multi-locale / piattaforma | **Stripe Connect** (Express accounts) supportato IT, onboarding IT | Meno orientato a piattaforma multi-merchant | Stripe vince per il modello SaaS multi-locale. |
| Maturità developer | Alta (SDK iOS/Android/JS, server-driven, dashboard unificata) | Più semplice ma meno potente | Stripe richiede più lavoro ma scala meglio. |

**Raccomandazione di scoping (da confermare commercialmente):** **Stripe Terminal come provider primario** (server-driven + Connect, adatto a SaaS multi-locale e a Next.js), **SumUp come opzione low-cost** dove il locale non necessita Bancomat e vuole hardware economico. Entrambi richiedono **comunque l'RT separato** per la parte fiscale.

### 4.3 Stripe Terminal non emette documenti fiscali (cardine)

Conferma dal dossier e dai verdetti: **né Stripe Terminal né SumUp emettono il documento commerciale italiano.** Il POS è solo lo **strumento di pagamento tracciato**. Il documento commerciale è emesso da **RT / sistema di cassa certificato** (§5). Questa separazione è strutturale e si riflette nella macchina a stati: `paid` (POS) e `receipt_emitted` (RT) sono due step distinti.

### 4.4 Modello Connect / piattaforma (SaaS multi-locale)

Con Stripe Connect, Tavò onboarda ogni locale come **connected account** (Express, onboarding localizzato IT). Decisioni da prendere (§10):

- **Direct charge vs destination charge**: chi è il "merchant of record" verso il cliente finale. Per coerenza fiscale (l'esercente è il soggetto che emette il documento commerciale a proprio nome) il **flusso fondi deve fare capo al locale**, con eventuale `application_fee` per Tavò.
- **VAT 22% sui fee Stripe** applicato alle piattaforme IT fino 30/6/2026, poi erogazione via Irlanda con possibile reverse VAT: implicazioni dichiarative da validare con consulente.
- **Reportistica fee** mensile Stripe (e-invoice all'operatore piattaforma) da archiviare.

### 4.5 Flusso end-to-end — carta

```
Cassiere preme "Incassa con carta" sul conto X (importo netto, righe note)
  → POST /api/club/[slug]/cassa/payments            (crea Payment pending, idempotency_key)
  → POST .../payments/[id]/charge-card              (backend crea PaymentIntent card_present, invia al reader)
  → Payment = authorizing; reader mostra "Avvicina/inserisci carta"
  → Cliente paga; reader elabora (rete, PIN/contactless)
  → Stripe webhook terminal/payment_intent.succeeded  (esito REALE server-side)
       └─ se succeeded → Payment = paid
       └─ se failed/canceled/timeout → Payment = failed/cancelled, niente scontrino, cassa ripropone
  → su paid: backend invia comando emissione all'RT (righe + metodo ELETTRONICO)
  → RT conferma → Payment = receipt_emitted, salva riferimenti documento
  → SSE push alla UI cassa + (se l'incasso chiude il conto) marca conto come PAGATO
```

### 4.6 Flusso end-to-end — contante

```
Cassiere preme "Incassa in contanti" sul conto X (importo, eventuale resto calcolato)
  → POST .../payments  (Payment pending, metodo-target CONTANTE)
  → Cassiere conferma "Incassato" (eventuale importo ricevuto/resto)
  → Payment = paid (CONTANTE)
  → backend invia emissione RT (righe + metodo CONTANTE)
  → RT conferma → Payment = receipt_emitted
  → aggiorna cash drawer atteso della sessione (per riconciliazione §7)
```

---

## 5. Registratore Telematico (RT) / documento commerciale

### 5.1 Ruolo e separazione dal POS

L'**RT** è la componente **fiscale**, **separata dal POS** e **obbligatoria**. Emette il documento commerciale, lo memorizza e lo trasmette telematicamente all'Agenzia delle Entrate (corrispettivi). Il POS muove i soldi; l'RT certifica la vendita. Sono due dispositivi/servizi diversi che la Cassa orchestra in sequenza (§3.5).

### 5.2 Cosa certifica Tavò

Come per i POS (Modello B), Tavò **certifica 1-2 modelli RT**, non tutti. Il modulo Cassa parla con l'RT tramite un **adapter** dedicato per modello certificato (interfaccia comune, implementazioni specifiche).

Candidati architetturali (da validare per modello reale e omologazione AdE):

1. **RT hardware da banco** (stampante fiscale telematica) raggiungibile in **LAN locale** (IP statico + porta, protocollo del produttore). La web app non parla direttamente all'hardware dal cloud: serve un **bridge locale** (vedi §5.4).
2. **Soluzione cloud-fiscalization / SoftPOS fiscale**: dal 2026 la normativa apre alla fiscalizzazione via cloud (moduli MF1/MF2, comunicazione diretta con AdE) — **ma al momento del dossier non risultano certificazioni operative consolidate**; rischio alto per early adopter. Tenere come opzione futura, non MVP.

### 5.3 Come la web app raggiunge l'RT

Problema: una web app Next.js servita dal cloud **non può aprire una connessione diretta** a un dispositivo in LAN del locale (IP privato). Pattern:

- **Bridge locale (agent):** un piccolo servizio installato nel locale (o sul mini-PC/tablet della cassa) che:
  - espone un endpoint locale verso il browser/cassa (stesso LAN), oppure si registra a Tavò via WebSocket/long-poll in uscita (outbound, no port-forwarding),
  - traduce i comandi "emetti documento" nel protocollo del modello RT certificato (IP:porta in LAN, o seriale/USB),
  - restituisce esito + riferimenti documento.
- **Outbound-first:** preferire connessione **in uscita** dal bridge verso Tavò (registrazione device → coda comandi), per non richiedere aperture firewall/port-forward nel locale.
- **Resilienza:** se il bridge è offline, l'emissione documento entra in **coda** e la cassa segnala "RT non raggiungibile"; il pagamento (se carta già `paid`) resta in stato anomalo (§3.5) finché l'RT torna disponibile.

> Nota: il vincolo "IP statico + porta" e l'integrazione semi-integrata (dati carta isolati dal sistema gestionale, per ridurre scope PCI) emergono come pattern standard per gli RT/ECR italiani (es. protocolli ECR locali). L'adapter per modello deve documentare la topologia di rete richiesta.

### 5.4 Stato obbligo collegamento POS-RT (recepito da §2.3)

L'abbinamento **logico** POS↔RT nel portale "Fatture e Corrispettivi" è **obbligatorio e operativo** (L. 207/2024; Provv. AdE 424470/2025; servizio dal 5/3/2026). Implicazioni per Tavò:

- L'**onboarding di un locale** deve includere (o documentare a carico dell'esercente con commercialista) l'associazione dei terminali POS forniti con l'RT nel portale AdE.
- Tavò deve conoscere/registrare per ogni locale: matricola RT certificato, identificativi terminali POS, stato abbinamento. Memorizzare in `cassa_devices`/`tenant` config (§7).
- Sanzioni note (1.000-4.000 € + 100 €/operazione + sospensione) → l'onboarding deve essere bloccante/segnalante finché l'abbinamento non risulta dichiarato.

### 5.5 Cosa NON fa l'RT

- Non muove soldi (lo fa il POS).
- Non gestisce il magazzino.
- Non decide il metodo di pagamento: lo **riceve** dalla Cassa, che a sua volta lo deriva dall'incasso reale (§3.4).

---

## 6. Magazzino a ricetta / distinta base (BOM)

> **⚠️ SCOPE — questa è una feature di FASE 2, NON dell'MVP Cassa.** La Cassa MVP opera con `products` **atomici**: l'incasso non dipende dalla BOM e lo scarico stock resta 1:1 come oggi. La ricetta/BOM **non esiste ancora** nel codice (oggi "1× Margarita" scala 1 unità del prodotto "Margarita"). Questa sezione descrive l'**architettura futura** dello scarico esploso, da implementare dopo l'MVP estendendo le transizioni ordine — **coerente con lo schema esistente** (`products`, `warehouse_stock`, `stock_movements`) ma da non confondere con i requisiti MVP. I flag/tabelle qui proposti (`is_sellable`, `is_ingredient`, `product_recipes`, …) sono migrazioni di fase 2, non MVP.

### 6.1 Tipi di prodotto

Si introduce/chiarisce la classificazione (flag su `products`, niente nuove tabelle di tipo enum hard-coded — coerente con tassonomie DB-driven):

| Tipo | Vendibile diretto? | È ingrediente? | Esempio | Comportamento vendita |
|---|---|---|---|---|
| **Vendibile semplice** | Sì | No | Red Bull lattina, birra bottiglia | Scala 1:1 dallo stock alla vendita. |
| **Ingrediente puro** | No | Sì | Vodka 70cl, sciroppo, gin | Non vendibile singolo; scala solo via ricetta. |
| **Misto** | Sì | Sì | Bottiglia di vino (venduta intera *e* usata al bicchiere/in ricetta) | Sia voce di menù sia ingrediente. |
| **Ricetta (drink)** | Sì (è una voce di menù) | No (è composto) | Vodka Red Bull = 6cl vodka + 20cl Red Bull | Alla vendita scala gli **ingredienti** secondo la BOM, non sé stesso. |

I flag esistenti `active` e `menu_visible` restano. La distinzione "vendibile/ingrediente" si esprime con:

- `is_sellable` (boolean) — il prodotto **può** essere venduto singolo (capability anagrafica). Da non confondere con `menu_visible` (già esistente), che dice se è *attualmente* esposto nel menù attivo: un prodotto può essere `is_sellable=true` ma `menu_visible=false` (fuori menù in questo momento). Se la distinzione risultasse ridondante in fase di implementazione, valutare di derivare `is_sellable` da `menu_visible` invece di aggiungere una colonna.
- `is_ingredient` (boolean) — può comparire come componente di una ricetta.
- Un prodotto può avere entrambi a `true` (caso **Misto**).

### 6.2 Modello dati (concettuale, Drizzle/Postgres)

Nuove tabelle (in aggiunta a quelle esistenti):

**`product_recipes`** — testata ricetta (lega un prodotto "venduto come drink" alla sua distinta):

| Campo | Tipo | Note |
|---|---|---|
| `id` | text PK | |
| `tenant_id` | text FK → tenants | partizionamento |
| `product_id` | text FK → products | il prodotto **venduto** (es. "Vodka Red Bull"); UNIQUE per tenant |
| `yields_qty` | integer | quante "porzioni vendute" produce una esecuzione della ricetta (default 1) |
| `active` | boolean | soft archive |
| `created_at`, `updated_at` | text | |

**`recipe_ingredients`** — righe della distinta (cosa e quanto consuma):

| Campo | Tipo | Note |
|---|---|---|
| `id` | text PK | |
| `recipe_id` | text FK → product_recipes (ON DELETE CASCADE) | |
| `ingredient_product_id` | text FK → products (ON DELETE RESTRICT) | l'ingrediente consumato |
| `qty` | integer | **quantità nell'unità base canonica** (vedi §6.3): es. 60 (=6cl in ml) |
| `unit` | text | unità della riga: `ml`, `cl`, `pz`, `g` (validata) |
| `created_at` | text | |

**`product_recipe_modifiers`** (varianti — es. doppia dose, senza ingrediente):

| Campo | Tipo | Note |
|---|---|---|
| `id` | text PK | |
| `recipe_id` | text FK → product_recipes | |
| `name` | text | "Doppia", "Liscio", "Senza zucchero" |
| `ingredient_product_id` | text FK → products | ingrediente toccato dal modificatore |
| `qty_delta` | integer | delta sulla quantità base (può essere negativo) |
| `price_delta_cents` | integer | eventuale sovrapprezzo della variante |

Relazioni (concettuali):

```
products ──1:0..1── product_recipes ──1:N── recipe_ingredients ──N:1── products (ingrediente)
                          │
                          └──1:N── product_recipe_modifiers ──N:1── products (ingrediente)

warehouse_stock (zona, prodotto): lo scarico colpisce gli INGREDIENTI, non il drink composto.
stock_movements type=ORDER_CONSUMED: una riga per ogni ingrediente scalato.
```

### 6.3 Conversione unità

Problema: una bottiglia di vodka è 70cl; una ricetta usa 6cl; lo stock è "a bottiglie". Serve una base canonica.

**Decisione:** ogni ingrediente liquido ha una **capacità in unità base** (ml) per **unità di stock**. Si introduce su `products` (o su una tabella di volumi normalizzati):

- `stock_unit_base_qty` (integer) — quanta unità-base contiene **1 unità di stock**. Es. vodka 70cl → `stock_unit_base_qty = 700` (ml), unità base `ml`.
- Già esiste `volume_label` (testo libero, es. "0.7L") e `pack_size` (pezzi per cartone). La novità è il **valore numerico canonico** per il calcolo BOM. L'OCR bolle già estrae `volumeMl` (LT.1→1000, CL.70→700): **riusare quella normalizzazione** come fonte di `stock_unit_base_qty`.

**Formula di scarico** per una riga ricetta (ingrediente `i`, ricetta che produce `yields_qty` porzioni, ordine di `N` porzioni vendute):

```
consumo_base(i) = recipe_ingredients[i].qty_in_ml * N / yields_qty   (+ modificatori)
consumo_unita_stock(i) = consumo_base(i) / products[i].stock_unit_base_qty
```

**Problema del frazionario** (coerente con limite noto del repo: lo stock è intero, no "2.3 bottiglie"). Opzioni in §6.6.

### 6.4 Scarico automatico alla vendita

Il modulo Ordini già scala lo stock alle transizioni (`INVIATO` riserva, `TERMINATO` consuma). Con la BOM, lo scarico va **esploso**:

- Se la riga ordine è un **prodotto semplice/misto venduto intero** → comportamento attuale (scala 1:1 il prodotto stesso).
- Se la riga ordine è un **drink/ricetta** → al posto di scalare il drink, si scalano **tutti gli ingredienti** della BOM (con i modificatori applicati), ciascuno con il proprio `warehouse_stock` nella zona dell'ordine e un `stock_movements` `ORDER_CONSUMED` per ingrediente.
- La **riserva** (`INVIATO`) e il **consumo** (`TERMINATO`) seguono la stessa semantica doppia (`quantity`/`qty_reserved`) ma applicata agli ingredienti.
- Il **blocco hard `STOCK_INSUFFICIENT`** ora può scattare su un ingrediente: se manca anche un solo componente, l'intero invio fallisce e rolla back (atomicità invariata).

La Cassa **non** introduce un secondo scarico: incassare un conto **non riscala** nulla, perché lo scarico è già avvenuto a `TERMINATO`. La Cassa lega il pagamento all'ordine già consumato. (Eccezione walk-in/pagamento immediato: vedi §8.)

### 6.5 Varianti

- Ogni variante è un `product_recipe_modifier` applicato al momento dell'ordine (UI: chip "Doppia", "Liscio"). Il composer applica `qty_delta` agli ingredienti e `price_delta_cents` al prezzo.
- In alternativa pragmatica MVP (come già fa il repo per i cocktail atomici): pre-creare prodotti distinti ("Margarita", "Margarita Doppia") con ricette separate. Più semplice, meno flessibile. **Decisione in §11.**

### 6.6 Scostamento teorico vs reale e inventario di controllo

Anche con scarico BOM automatico, **l'inventario fisico periodico resta obbligatorio** (spillage, over-pour, rotture, omaggi non registrati, furto). La struttura esiste già:

- **Teorico**: `warehouse_stock.quantity` (calato dalla BOM).
- **Reale**: conteggio fisico periodico.
- **Scostamento**: `reale − teorico`, registrato come `stock_movements` `type=ADJUSTMENT` con `reason ∈ {ROTTURA, INVENTARIO, OMAGGIO, ERRORE_CARICO, ALTRO}` (enum **già esistente**).
- **Anti-furto / controllo costi**: report di scostamento per prodotto/periodo, con soglia di alert (es. >5%). Il consumo teorico si ricava da `stock_movements ORDER_CONSUMED`; il costo da `stock_load_items.unit_price_cents` (prezzo di acquisto, già snapshot al carico).

**Frazionario:** poiché lo stock è intero, il consumo BOM frazionario (6cl da una bottiglia da 700ml) si accumula. Due strcategie:

1. **Stock in unità base** per gli ingredienti liquidi: `warehouse_stock.quantity` espresso in ml/cl invece che in bottiglie. Carico = `pack × volume_ml`. Scarico = ml esatti. Più preciso, ma cambia semantica di stock per quegli articoli.
2. **Stock a bottiglie + residuo**: tracciare la bottiglia aperta come quantità residua. Più complesso.

**Raccomandazione:** opzione 1 (stock in unità base per ingredienti liquidi), perché elimina il problema frazionario alla radice ed è coerente con `volumeMl` già normalizzato dall'OCR. Da confermare in §11.

---

## 7. Modello dati cassa (concettuale)

Entità principali del modulo (Drizzle/Postgres, importi in centesimi, `tenant_id` ovunque):

### 7.1 `cassa_sessions` — sessione/turno di cassa

| Campo | Tipo | Note |
|---|---|---|
| `id` | text PK | |
| `tenant_id` | text FK → tenants | |
| `event_id` | text FK → events | serata di riferimento |
| `location_id` | text FK → locations | sede |
| `opened_by_user_id` | text FK → users | cassiere/owner che apre |
| `opened_at` | text | |
| `opening_float_cents` | integer | fondo cassa iniziale (contante in cassetto all'apertura) |
| `closed_by_user_id` | text FK → users NULL | |
| `closed_at` | text NULL | |
| `expected_cash_cents` | integer | atteso = fondo + Σ documenti CONTANTE − resi contante (denormalizzato) |
| `counted_cash_cents` | integer NULL | contante reale contato alla chiusura |
| `cash_variance_cents` | integer NULL | `counted − expected` |
| `status` | enum `OPEN`/`CLOSED` | |
| `version` | integer | optimistic |

### 7.2 `cassa_accounts` (conto da incassare)

Un "conto" aggrega ciò che va incassato. Può coincidere con un `event_order`, aggregare più ordini della stessa prenotazione, o essere un importo libero (banco/ingresso).

| Campo | Tipo | Note |
|---|---|---|
| `id` | text PK | |
| `tenant_id` | text FK | |
| `event_id` | text FK → events | |
| `session_id` | text FK → cassa_sessions | |
| `reservation_id` | text FK → table_reservations NULL | se conto-tavolo |
| `source_type` | enum `ORDER`/`RESERVATION`/`WALKIN`/`LIST_ENTRY`/`FREE` | origine importo |
| `total_cents` | integer | totale da incassare (denormalizzato) |
| `paid_cents` | integer | quanto già incassato (somma Payment paid) |
| `status` | enum `OPEN`/`PARTIALLY_PAID`/`PAID`/`VOID` | |
| `version` | integer | optimistic |
| `created_at`, `updated_at` | text | |

**`cassa_account_orders`** (join N:N conto↔ordini, quando un conto aggrega più `event_orders`):
`account_id` FK, `order_id` FK → event_orders, `created_at`.

### 7.3 `cassa_payments` (atto di incasso — macchina a stati §3.2)

| Campo | Tipo | Note |
|---|---|---|
| `id` | text PK | |
| `tenant_id` | text FK | |
| `account_id` | text FK → cassa_accounts | |
| `session_id` | text FK → cassa_sessions | |
| `amount_cents` | integer | importo del tentativo |
| `method_target` | enum `CONTANTE`/`ELETTRONICO`/`MISTO` | metodo richiesto |
| `status` | enum `pending`/`authorizing`/`paid`/`receipt_emitted`/`failed`/`cancelled`/`refunded` | §3.2 |
| `pos_provider` | enum `STRIPE`/`SUMUP`/`MANUALE` NULL | quale provider (NULL per contante) |
| `pos_device_id` | text FK → cassa_devices NULL | reader POS che ha processato (NULL per contante); traccia per audit/abbinamento |
| `pos_intent_id` | text NULL | id intent provider (es. Stripe PaymentIntent) |
| `pos_result_code` | text NULL | esito reale grezzo provider |
| `idempotency_key` | text | anti doppio-charge/doppio-scontrino |
| `cash_received_cents` | integer NULL | contante consegnato (per calcolo resto) |
| `cash_change_cents` | integer NULL | resto |
| `confirmed_by_user_id` | text FK → users | cassiere |
| `paid_at` | text NULL | quando è diventato paid |
| `version` | integer | optimistic |
| `created_at`, `updated_at` | text | |

**`cassa_payment_splits`** (per pagamento misto): `payment_id` FK, `method` enum, `amount_cents`, `pos_intent_id` NULL.

### 7.4 `cassa_receipts` (documento commerciale fiscale)

Record **immutabile**, mai cancellato; l'annullo avviene con documento di reso.

| Campo | Tipo | Note |
|---|---|---|
| `id` | text PK | |
| `tenant_id` | text FK | |
| `payment_id` | text FK → cassa_payments | 1:1 col pagamento che lo ha generato |
| `idempotency_key` | text UNIQUE | **anti doppio documento**: deriva da `payment_id` (es. `receipt_<payment_id>`); un retry di rete sull'emissione RT non genera due documenti |
| `rt_device_id` | text FK → cassa_devices | quale RT lo ha emesso |
| `doc_type` | enum `VENDITA`/`RESO`/`ANNULLO` | |
| `doc_number` | text | numero documento commerciale RT |
| `doc_progressive` | text | progressivo RT |
| `doc_datetime` | text | data/ora emissione RT |
| `payment_method` | enum `CONTANTE`/`ELETTRONICO`/`MISTO` | **derivato dal Payment, non da input UI** |
| `total_cents` | integer | |
| `vat_breakdown_json` | jsonb NULL | scorporo IVA per aliquota (se richiesto) |
| `lottery_code` | text NULL | codice lotteria scontrini se applicabile |
| `rt_raw_response` | jsonb | esito grezzo RT (audit) |
| `parent_receipt_id` | text FK self NULL | per resi/annulli, punta al documento originale |
| `created_at` | text | |

**`cassa_receipt_lines`** (righe documento, snapshot): `receipt_id` FK, `name_snapshot`, `qty`, `unit_price_cents_snapshot`, `line_total_cents`, `vat_rate`, `product_id` FK NULL.

### 7.5 `cassa_devices` (anagrafica device certificati per locale)

| Campo | Tipo | Note |
|---|---|---|
| `id` | text PK | |
| `tenant_id` | text FK | |
| `location_id` | text FK → locations | |
| `kind` | enum `POS`/`RT`/`BRIDGE` | |
| `provider_model` | text | es. "Stripe WisePOS E", "RT modello X" |
| `serial_or_matricola` | text | matricola RT / id reader POS |
| `pos_rt_linked` | boolean | abbinamento POS-RT dichiarato nel portale AdE (§5.4) |
| `network_config_json` | jsonb NULL | IP:porta/bridge per RT LAN |
| `status` | enum `ACTIVE`/`OFFLINE`/`DISABLED` | |
| `created_at`, `updated_at` | text | |

### 7.6 Relazioni d'insieme

```
cassa_sessions ──1:N── cassa_accounts ──1:N── cassa_payments ──1:0..1── cassa_receipts
       │                     │                       │                        │
       │                     └──N:N── event_orders   └──1:N── cassa_payment_splits
       │                                                                      │
       └── cash reconciliation (expected vs counted)            cassa_receipt_lines (snapshot)

cassa_devices (POS/RT/BRIDGE) ── usati da cassa_payments (POS) e cassa_receipts (RT)
```

---

## 8. Integrazione con i moduli esistenti

### 8.1 Ordini / Cambusa

- La Cassa **non duplica** lo scarico stock: gli ordini sono già `TERMINATO` quando si incassano (stock già consumato).
- Il conto di cassa aggrega `event_orders` via `cassa_account_orders`; il totale parte da `event_orders.total_cents`.
- **Caso walk-in / pagamento immediato al banco:** se il flusso operativo prevede "ordino e pago subito" (no tavolo), serve definire l'ordine degli eventi tra `TERMINATO` (consumo stock) e `paid` (incasso). **Decisione aperta (§11, q7) — non ancora risolta.** Nodo critico: se lo stock viene scalato a `TERMINATO` *prima* della conferma incasso e poi il pagamento fallisce (POS rifiuta / contante insufficiente), il locale ha **consumato il prodotto senza incassare** (vedi rischio R13). Le due opzioni da decidere: (a) `TERMINATO` solo *dopo* `paid`; (b) ordine walk-in con rollback automatico dello stock se il pagamento fallisce.
- Realtime: riusare il **bus SSE** esistente (`serata-sync-bus`) per spingere alla cassa gli aggiornamenti di stato pagamento e di chiusura conto, come già fatto per il dominio `orders`.

### 8.2 Magazzino / stock

- La BOM (§6) estende il magazzino: lo scarico ordine diventa "esploso" sugli ingredienti.
- I report di scostamento usano `stock_movements` (`ORDER_CONSUMED` vs `ADJUSTMENT`) e i prezzi di acquisto da `stock_load_items.unit_price_cents`.
- Nessun nuovo concetto di stock lato Cassa.

### 8.3 Serate / eventi

- La sessione di cassa vive dentro una serata (`event_id`). Coerente con "max 1 serata aperta per tenant".
- Alla **chiusura serata**, le sessioni di cassa aperte vanno chiuse/riconciliate (estendere il flusso chiusura serata già esistente in `cambusa-spec.md §10`).
- I report fiscali/incasso si aggregano per serata.

### 8.4 Liste / ingressi

- Un ingresso pagato in cassa (o in prevendita) può generare un `cassa_account` `source_type=LIST_ENTRY` agganciato a `pr_list_entries`.
- Se gli ingressi sono soggetti a documento commerciale, passano per la stessa macchina a stati (POS/contante → RT). Decisione fiscale su biglietti/ingressi → §11.
- Il check-in QR esistente resta invariato; la Cassa aggiunge solo il lato incasso.

### 8.5 Menu / prezzi

- Il prezzo di vendita arriva da `menu_items.price_cents` (già la fonte canonica nel composer), non da `products.default_price_cents`.
- Le righe documento (`cassa_receipt_lines`) sono snapshot dei prezzi al momento dell'incasso (coerente con gli snapshot ordine).

---

## 9. Requisiti vincolanti (MUST) e consigliati (SHOULD)

### 9.1 MUST (vincolanti)

1. **MUST** — Il metodo di pagamento del documento commerciale è **derivato dall'incasso reale**, mai da un input UI libero. Nessun percorso emette documento `ELETTRONICO` senza esito POS `succeeded`, né `CONTANTE` per un importo transitato su POS.
2. **MUST** — La macchina a stati pagamento è `pending → authorizing → paid → receipt_emitted`, più `failed`/`cancelled`/`refunded`, con le invarianti di §3.3. `receipt_emitted` raggiungibile solo da `paid`.
3. **MUST** — L'esito carta che porta a `paid` proviene da **conferma server-side reale** del provider (webhook + polling di sicurezza), **mai** da risposta ottimistica del client.
4. **MUST** — POS e RT sono **componenti separate**: il POS non emette documenti fiscali; l'RT non muove denaro. La Cassa li orchestra in sequenza con `idempotency_key`.
5. **MUST** — Su esito POS `failed`/`cancelled`/timeout: **nessun documento** emesso; il pagamento torna disponibile a un nuovo tentativo.
6. **MUST** — I provider POS sono solo quelli **certificati** (Modello B: Stripe Terminal e/o SumUp). La "modalità manuale non integrata" è ammessa solo come fallback, marcata `pos_provider=MANUALE`, **senza garanzia anti-errore** e segnalata in UI.
7. **MUST** — Tutti gli importi in **centesimi interi**; nessun float.
8. **MUST** — Il documento commerciale (`cassa_receipts`) è **immutabile e mai cancellato**; gli annulli/resi avvengono con documento fiscale di reso/storno collegato (`parent_receipt_id`).
9. **MUST** — Ogni Payment e ogni emissione RT ha **`idempotency_key`**; retry di rete non producono doppia cattura né doppio scontrino.
10. **MUST** — Lo scarico stock alla vendita resta governato dal modulo Ordini (transizioni), atomico, con blocco hard `STOCK_INSUFFICIENT`. *(Fase 2 — BOM:* quando si introdurrà la ricetta, lo scarico sarà **esploso sugli ingredienti** e `STOCK_INSUFFICIENT` scatterà se manca anche un solo componente; **non è un requisito dell'MVP Cassa**, che opera su prodotti atomici.)
11. **MUST** — La Cassa **non riscala** lo stock all'incasso (gli ordini sono già `TERMINATO`).
12. **MUST** — Ogni entità Cassa ha `tenant_id` e tutte le query partizionano per tenant.
13. **MUST** — L'anagrafica device (`cassa_devices`) traccia l'**abbinamento POS-RT** dichiarato nel portale AdE; l'onboarding lo richiede/segnala (obbligo vigente, §2.3/§5.4).
14. **MUST** — La sessione di cassa supporta apertura con fondo, chiusura con conteggio contante reale e calcolo `cash_variance` (riconciliazione, difesa del dato contante aggregato).
15. **MUST** — Stato anomalo "POS `paid` ma RT non emette" gestito esplicitamente: il pagamento resta `paid`, va in **coda di retry/alert**, non si perde l'incasso e non si rimborsa per default.
16. **MUST** — Audit completo: ogni transizione di stato pagamento e ogni emissione/reso documento registra attore, timestamp, esito grezzo provider/RT.
17. **MUST** — Concorrenza: `cassa_accounts`/`cassa_payments`/`cassa_sessions` usano optimistic `version`; doppio incasso dello stesso conto impedito atomicamente.
18. **MUST** — Decisione esplicita pre-MVP sul **supporto Bancomat/PagoBancomat**: o si accetta che l'MVP copra solo Visa/Mastercard contactless (Bancomat differito a fase 2 con provider tipo Nexi), o Bancomat è bloccante e impone un terzo provider certificato. Non lasciare implicito (R2).
19. **MUST** — Per l'MVP l'RT è un **modello hardware certificato** (stampante fiscale telematica in LAN, IP privato) raggiunto via bridge locale outbound-first. La fiscalizzazione cloud/SoftPOS 2026 è **fase 2**, non MVP (non ancora certificazioni operative — R6).
20. **MUST** — Le transizioni di stato di `cassa_payments` sono vincolate lato DB/service (es. `UPDATE … WHERE status IN (…)`), non affidate alla UI; transizioni illegali (es. `failed → receipt_emitted`) sono impossibili a livello dati.

### 9.2 SHOULD (consigliati)

1. **SHOULD** — Stripe Terminal come provider primario (server-driven + Connect, idoneo a SaaS multi-locale + Next.js); SumUp come opzione low-cost dove Bancomat non è richiesto.
2. **SHOULD** — Bridge RT **outbound-first** (il device si registra a Tavò in uscita) per evitare port-forwarding nei locali.
3. **SHOULD** — Pagamento **misto** (carta+contante) supportato via `cassa_payment_splits`, con la quota carta sempre confermata su POS prima dell'emissione.
4. **SHOULD** — Stock degli ingredienti liquidi in **unità base (ml)** per eliminare il problema frazionario della BOM.
5. **SHOULD** — Report di **scostamento teorico vs reale** per prodotto/periodo con soglia di alert (es. >5%) per controllo costi/anti-furto, basato su `stock_movements`.
6. **SHOULD** — Realtime cassa via SSE riusando `serata-sync-bus` (dominio nuovo `cassa`).
7. **SHOULD** — Riutilizzo dello scorporo IVA a runtime (l'IVA è inclusa nei prezzi, non modellata separatamente nel catalogo) per il `vat_breakdown_json` del documento.
8. **SHOULD** — Onboarding locale bloccante/segnalante finché l'abbinamento POS-RT non risulta dichiarato.
9. **SHOULD** — Lotteria degli scontrini: salvare `lottery_code` se il flusso lo richiede (verifica fiscale §11).
10. **SHOULD** — Per il contante, UI che richiede conferma esplicita "incassato" (con importo ricevuto/resto) prima di `paid`; opzionale modal di conteggio cassetto, per rafforzare la riconciliazione di sessione (§3.6).

---

## 10. Rischi aperti e decisioni da prendere

| # | Rischio / decisione | Impatto | Nota |
|---|---|---|---|
| R1 | **Validazione fiscale mancante.** Il dossier dichiara di non aver potuto verificare in tempo reale la normativa RT/corrispettivi. Le affermazioni qui derivano da fonti citate ma cambiano spesso. | Alto | Bloccante per go-live: serve revisione di un commercialista/consulente e conferma del produttore RT certificato. |
| R2 | **Bancomat/PagoBancomat.** Stripe Terminal e SumUp non garantiscono Bancomat; in Italia PagoBancomat è dominante (solo Nexi/Poste nativamente). | Alto | Decidere se basta Visa/Mastercard contactless o se serve un terzo provider (Nexi) per Bancomat. Pesa sulla scelta Modello B. |
| R3 | **Incasso senza scontrino (POS paid, RT fail).** Edge case fiscale serio: i soldi sono incassati ma il documento manca. | Alto | Coda retry + alert (MUST 15). Definire SLA e procedura manuale (riemissione differita, non rimborso). |
| R4 | **Modello Connect: merchant of record.** Direct vs destination charge incide su chi emette il documento e su VAT/dichiarativi. | Alto | Fondi devono far capo al locale (soggetto fiscale). Validare con consulente + Stripe. |
| R5 | **VAT 22% sui fee Stripe / passaggio a Irlanda (1/7/2025+).** Implicazioni reverse VAT per la piattaforma. | Medio | Validare con consulente fiscale. |
| R6 | **RT cloud/SoftPOS 2026 non ancora certificato.** Tentazione di saltare l'hardware. | Medio | Non per MVP: usare RT hardware certificato + bridge LAN. Riconsiderare quando esistono certificazioni operative. |
| R7 | **Bridge locale offline.** Se il bridge RT cade, l'emissione si blocca. | Medio | Coda comandi + UI "RT non raggiungibile" + retry. |
| R8 | **Frazionario BOM.** Stock intero vs consumo 6cl. | Medio | SHOULD 4 (stock in ml per liquidi). Decidere per categoria prodotto. |
| R9 | **Varianti BOM: modifiers vs prodotti distinti.** | Basso | Decisione pragmatica MVP: prodotti distinti; modifiers come evoluzione. |
| R10 | **Costi hardware/commissioni reali IT** non pubblicati per Stripe; proxy UK per SumUp. | Medio | Richiedere preventivi sales prima di committare il provider. |
| R11 | **Disponibilità SumUp per developer in Italia** non confermata dal dossier. | Medio | Verificare onboarding/Cloud API IT prima di includerlo come certificato. |
| R12 | **Migrazione DB Postgres/Supabase** per le nuove tabelle Cassa/BOM (il repo dev è su SQLite locale; target Supabase). | Medio | Allineare workflow migrazioni Drizzle e transazioni async. |
| R13 | **Walk-in: stock consumato senza incasso.** Se `TERMINATO` (scarico) precede `paid` e il pagamento fallisce, il prodotto è uscito ma non incassato. | Alto | Decidere: (a) `TERMINATO` solo dopo `paid`, oppure (b) rollback automatico stock su pagamento fallito. Vedi §8.1, §11-q7. |

---

## 11. Domande aperte / TODO

1. **Fiscale (bloccante):** confermare con commercialista il flusso documento commerciale + metodo pagamento + collegamento POS-RT per esercizi di somministrazione (bar/discoteca). Quali aliquote IVA per consumazioni vs ingressi vs bottiglie?
2. **Ingressi/biglietti:** un ingresso (lista/prevendita) richiede documento commerciale? Se sì, passa per RT come una consumazione? (impatta §8.4).
3. **Provider definitivo:** Stripe Terminal sì/no come primario? Serve un terzo provider (Nexi) per Bancomat? SumUp davvero disponibile per developer in IT?
4. **Modello Connect:** direct vs destination charge; chi è merchant of record; come gira l'`application_fee` di Tavò.
5. **RT certificati:** quali 1-2 modelli RT certifichiamo? Protocollo, topologia LAN, esiste SDK/bridge fornito dal produttore?
6. **Bridge locale:** build interno (agent Tavò) o riuso di un middleware esistente (EFR/fiscalizzazione)? Outbound o inbound?
7. **Walk-in pagamento immediato:** sequenza esatta `TERMINATO` (stock) ↔ `paid` (incasso) ↔ `receipt_emitted` per il banco senza tavolo.
8. **Pagamenti parziali / split conto** per tavolo (più clienti, più scontrini sullo stesso conto): supportato in MVP o fase 2?
9. **Resi/storni fiscali:** UI e flusso per documento di reso (`doc_type=RESO`, `parent_receipt_id`).
10. **BOM unità base:** stock in ml per i liquidi sì/no; come migrare i prodotti esistenti (riusare `volumeMl` OCR).
11. **Varianti:** modifiers in tabella vs prodotti distinti per MVP.
12. **Lotteria scontrini:** gestiamo `lottery_code`? È richiesto dal flusso?
13. **Riconciliazione contante:** policy sullo scostamento di sessione (soglia tollerata, escalation).
14. **Onboarding abbinamento POS-RT:** Tavò esegue/assiste o solo documenta a carico esercente nel portale AdE?
15. **Migrazione schema — separare MVP da fase 2:**
    - **MVP (modulo Cassa):** migrazioni Drizzle per `cassa_sessions`, `cassa_accounts`, `cassa_account_orders`, `cassa_payments`, `cassa_payment_splits`, `cassa_receipts`, `cassa_receipt_lines`, `cassa_devices`.
    - **Fase 2 (BOM):** `product_recipes`, `recipe_ingredients`, `product_recipe_modifiers` + estensioni a `products` (`is_ingredient`, `stock_unit_base_qty`; valutare se `is_sellable` serve o si deriva da `menu_visible`). **Non** introdurre questi flag nelle migrazioni MVP.

---

*Fine documento. Le sezioni "MUST" sono vincolanti; tutto ciò che tocca la fiscalità (§2, §5, §10-R1, §11) richiede validazione di un consulente fiscale prima dell'implementazione produttiva.*
