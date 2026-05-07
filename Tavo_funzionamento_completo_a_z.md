# Tavò — Funzionamento completo dalla A alla Z

**Versione 1.2 — 7 maggio 2026**
**Documento operativo sintetico ma completo: prodotto, ruoli, flussi, dati, API, sicurezza, live event, Cambusa, Magazzino, analytics e roadmap. Preparato per orientare sviluppo, QA, onboarding e decisioni di prodotto senza dover sacrificare un capretto al caos dei gestionali.**

> Questo documento è il gemello operativo del file `Tavo_funzionamento_completo_a_z.docx` e descrive la spec funzionale del prodotto. Le due versioni vanno tenute sempre allineate. È inoltre legato alla `Tavo_Roadmap_Master.{md,docx}`: ogni cambiamento funzionale qui dentro deve riflettersi nella roadmap, e viceversa.

> **Changelog v1.2 (7 mag 2026):**
> - **Identità visiva** ridefinita attorno al colore del logo (amber `#f5b921`) con neutri warm-dark; theme dark unico, nessun light mode. Vedi `docs/STYLE_TOKENS.md`.
> - Nuova area **Impostazioni → Aspetto** (`/impostazioni/aspetto`): toggle **densità interfaccia** ("comoda" default vs "compatta" per chi sta in console durante la serata). Preferenza salvata localmente (per dispositivo) e applicata prima del paint.
> - Dashboard del locale (area autenticata) allineata al pattern **Linear/Vercel**: sidebar fissa con icone, sezioni divise (Operativo / Struttura), placeholder `presto` per Magazzino e Analytics, topbar con search globale `⌘K`.
> - App **mobile** (`apps/mobile`) allineata 1:1 al nuovo theme web (theme TS `colors / spacing / typography`, gradient warm-dark in `Screen`).
>
> **Changelog v1.1 (30 apr 2026):**
> - Piantina dichiarata feature **opzionale** del piano premium (non obbligatoria) — §6 aggiornata.
> - Chiarito che il Platform Admin nella piantina disegna **solo zone, bancone, dancefloor, decorazioni**: i tavoli li aggiunge il locale (catalogo strutturale o tavoli extra serata) — §5 e §6 aggiornate.
> - Magazzino riformulato come **gestione post-serata** con **un solo Bar di default** (rinominabile, espandibile a più bar) — §9 aggiornata.
> - Esplicitato che il campo PR (`prName`) è già presente sulla prenotazione, sulla live row e sull'extra table — §5 e §10 aggiornate.

---

## Indice

| Sezione | Contenuto |
|---|---|
| A. Visione generale | Cos'è Tavò, per chi esiste e quale problema risolve. |
| B. Struttura prodotto | Aree principali: Platform/Admin, Staffer Area, Customer Area. |
| C. Moduli operativi | Serate, Tavoli, Piantina, Prenotazioni, Cambusa, Magazzino, Menù, Liste, Ruoli, Analytics. |
| D. Architettura tecnica | Next.js full-stack, API, servizi, repository, SQLite/Drizzle, separazione UI/logica. |
| E. Regole critiche | Concorrenza, idempotenza, sicurezza, audit, permessi, live event source of truth. |

---

## 1. Che cos'è Tavò

Tavò è una piattaforma gestionale multitenant per locali, discoteche, eventi e organizzazioni che devono gestire serate operative, tavoli, prenotazioni, liste, ordini, magazzino, ruoli e dati live. Non è "solo una dashboard": è un sistema operativo per la serata, con una parte amministrativa, una parte staff e una parte cliente. Sì, quindi molto più delicato di una tabellina Excel colorata che prima o poi esplode.

- **Obiettivo principale:** rendere una serata gestibile in tempo reale, con dati coerenti e ruoli chiari.
- **Obiettivo secondario:** ridurre errori umani, doppie prenotazioni, ordini persi, tavoli incoerenti e caos tra PR, camerieri, cambusa e direzione.
- **Obiettivo tecnico:** mantenere front-end e logica separati, con API idempotenti, JSON coerenti e servizi/repository testabili.

---

## 2. Aree principali del prodotto

| Area | Utenti | Funzione |
|---|---|---|
| Platform/Admin | Amministratori Tavò | Gestisce tenant, template globali, assegnazioni, configurazioni platform e controllo alto livello. |
| Staffer Area | Owner, manager, PR, camerieri, cambusieri | È il cuore operativo: serate, tavoli, cambusa, magazzino, live, liste e analytics. |
| Customer Area | Clienti finali / utenti affiliati | Permette di vedere locali affiliati, eventi, storico e richieste di accesso lista PR. |

---

## 3. Ruoli e permessi

I ruoli non sono decorazioni per sentirsi importanti: determinano cosa ogni persona può vedere, creare, modificare o cancellare. La piattaforma deve evitare che un utente operativo tocchi aree amministrative o dati non pertinenti.

| Ruolo | Responsabilità tipiche | Limiti |
|---|---|---|
| Owner | Gestione completa del locale/tenant, ruoli, configurazioni, eventi, analytics, storico. | Non deve bypassare le regole di integrità dati. |
| Manager | Supervisione serate, tavoli, liste, ordini e report. | Permessi inferiori all'owner su configurazioni critiche. |
| PR | Gestione liste, inviti, clienti e richieste collegate agli eventi. | Non deve modificare logica tavoli/cambusa/magazzino se non previsto. |
| Cameriere | Ordini da contesto prenotazione/tavolo, aggiornamenti operativi permessi. | Non deve invadere ordini in lock o cambiare stati non autorizzati. |
| Cambusiere | Gestione ordini Cambusa, creazione ordine da Cambusa, modifica/annullamento secondo regole. | Non deve amministrare tenant o ruoli. |
| Admin Tavò | Configurazioni platform, floorplan globali, assegnazioni, supporto. | Separato dall'area club per evitare contaminazioni UX e permessi. |

---

## 4. Serate

La Serata è il contenitore operativo dell'evento. Da qui partono prenotazioni, tavoli live, liste, ordini, analytics e storico. Una serata può essere programmata, aperta/live, chiusa o archiviata, secondo il ciclo deciso dal prodotto.

- **Creazione:** titolo, data, sede/location, eventuale layout/piantina, configurazioni base.
- **Programmazione:** permette di raccogliere prenotazioni, liste e preparare tavoli prima dell'apertura.
- **Apertura live:** attiva la gestione in tempo reale di tavoli, stati, pagamenti e ordini.
- **Chiusura:** blocca o storicizza le operazioni live e alimenta storico/analytics.
- **Storico:** consente consultazione read-only o quasi read-only, secondo ruoli e regole definite.

### 4.1 Regola chiave

La serata live non deve essere un clone incontrollato dei dati strutturali. Serve una distinzione netta tra tavoli strutturali, prenotazioni per evento e stato operativo live. Altrimenti una modifica fatta durante una serata rischia di sporcare il catalogo tavoli globale, perché evidentemente l'universo non era già abbastanza ostile.

### 4.2 One-open-per-tenant

Un locale può avere **al massimo una sola serata aperta alla volta**. È una regola applicata sia a livello di service che di database (partial unique index). Se provi ad aprire una seconda serata mentre un'altra è già live, il sistema risponde con un conflitto chiaro e ti chiede di chiudere la precedente.

---

## 5. Tavoli e prenotazioni

Nel dominio Tavò bisogna distinguere tre concetti: tavolo fisico/strutturale, prenotazione per evento e stato live del tavolo durante la serata. Sono collegati, ma non sono la stessa cosa.

| Livello | Tabella/concetto | Descrizione |
|---|---|---|
| Strutturale | venue_tables | Catalogo dei tavoli di una sede: codice, nome, zona, collegamento opzionale a oggetti di piantina (se la piantina è attivata), tipo tavolo. **Creato e gestito dal locale**, non dall'admin Tavò. |
| Prenotazione | table_reservations | Prenotazione specifica per una serata: cliente, pax, stato, prezzi, pagamento, **PR (`prName`)**, note. |
| Live | event_table_live | Stato operativo live per la serata, chiave su `event_id + venue_table_id`. È il SoT operativo durante l'evento. Include `prName`, conteggio persone/paganti, payment summary. |
| Extra live | event_extra_tables | Tavoli creati **solo per quella serata**, con geometria e stato separati dal catalogo strutturale. Anche qui è presente il campo `prName`. |
| Senza piantina | table_requests | Per i locali che **non hanno la piantina attivata** (vedi §6): dominio separato di richieste tavolo, senza riferimento a `venue_table_id`. |

### 5.1 Stati operativi tipici

- **Libero:** nessuna prenotazione operativamente attiva sul tavolo.
- **Prenotato:** esiste una prenotazione valida collegata al tavolo.
- **Attivo/occupato:** il tavolo è in uso durante la serata.
- **Cancellato/no-show/chiuso:** stati legati alla prenotazione o alla gestione operativa.

### 5.2 Origine dei tavoli

I tavoli del locale vengono creati **dal locale stesso**, mai dall'admin Tavò. Esistono due strade:

1. **Tavoli "standard" del catalogo** (`venueTables`) — quelli che il locale ha sempre, serata dopo serata. Si creano dalla sezione Tavoli del club.
2. **Tavoli extra serata** (`eventExtraTables`) — tavoli aggiunti dentro la singola serata, validi solo per quella sera. Servono per coprire occasioni speciali (sold-out, eventi privati) senza sporcare il catalogo strutturale.

### 5.3 Campo PR sulla prenotazione

Una prenotazione può essere associata a un PR tramite il campo `prName`. Il valore viene propagato sulla riga live della serata (`event_table_live.prName`) e, se la prenotazione è su un tavolo extra, anche su `event_extra_tables.prName`. Questo aggancio è il presupposto per le analytics PR a fine serata.

---

## 6. Piantina e floorplan (feature opzionale del piano premium)

La piantina è una **funzionalità opzionale** del piano premium. Un locale può girare le serate intere **senza piantina**: usa il catalogo tavoli (§5) e il flusso `table_requests` per le richieste senza posto fisico assegnato. Il sistema non costringe nessuno a comprare il premium per essere produttivo.

Quando il locale **decide di attivare la piantina**, succede questo:

1. Il proprietario del locale fa una **richiesta di piantina** (form interno all'app).
2. La richiesta arriva al Platform Admin (Tavò).
3. Il Platform Admin disegna la piantina della sala: **zone, bancone, dancefloor, decorazioni, geometrie**. **NON disegna tavoli.**
4. La piantina viene pubblicata sul tenant del locale.
5. Il locale, da quel momento, può **collegare i propri tavoli (creati nel catalogo o nella serata)** agli oggetti `TABLE` della piantina, e ottiene la vista live grafica dei tavoli durante la serata.

| Elemento | Funzione |
|---|---|
| `global_floorplan_layouts` | Template globali creati lato admin, riutilizzabili e assegnabili a più tenant. |
| `floorplan_assignments` | Collega un template a tenant/location. L'assegnazione è snapshot-based, non live-linked. |
| `floorplans` + `floorplan_objects` | Materializzazione concreta del layout assegnato. **Contiene zone/oggetti decorativi, ma i tavoli reali del locale stanno in `venue_tables`.** |
| `venue_tables.floorplan_object_id` | Collegamento opzionale tra tavolo strutturale del locale e oggetto `TABLE` della piantina. |
| `floorplan_requests` | Richieste piantina del locale verso il Platform Admin, con stato pending/approved/rejected. |
| `canUseFloorplanFeaturesForLocation()` | Capability gating: la UI mostra il `FloorplanCapabilityBanner` se la piantina non è attiva, ma il resto del sistema continua a funzionare via `table_requests`. |

### 6.1 Comportamento in live

- La vista live deve mostrare la piantina con zoom, pan, fit-to-screen e oggetti coerenti con l'editor.
- Le modifiche geometriche live, se riguardano tavoli operativi, non devono sporcare il template globale.
- I tavoli extra della serata devono restare evento-specifici.
- Il click sinistro non deve aprire accidentalmente menu durante drag; il click destro può aprire azioni contestuali.

### 6.2 Limite del Platform Admin

L'admin Tavò può creare e modificare la geometria della sala (zone, bancone, dancefloor, decorazioni). Non può aggiungere o modificare i tavoli del locale: quei dati appartengono al locale e li gestisce il locale stesso. Questa separazione protegge il catalogo strutturale del locale dall'ingerenza esterna.

---

## 7. Live event: source of truth

Durante una serata aperta, il riferimento operativo è `event_table_live`. La prenotazione rimane importante, ma il live rappresenta ciò che sta succedendo ora: stato tavolo, persone, paganti, pagamento, note, **PR (`prName`)**, cliente, geometria operativa.

- Le PATCH live devono usare semantica patch: si aggiornano solo i campi presenti nel body.
- `expectedUpdatedAt` deve proteggere da scritture stale quando la riga live esiste già.
- Una patch solo geometrica non deve sincronizzare la prenotazione.
- Una patch operativa può attivare sync live → reservation solo se contiene campi operativi ammessi.
- **No-op:** se i dati sono identici, non si aggiorna `updated_at` e non si sporca la cronologia.

---

## 8. Cambusa

Cambusa gestisce gli ordini collegati alla serata aperta. Il suo scopo è impedire che camerieri e cambusieri si affidino a messaggi vocali, memoria, foglietti e altri strumenti medievali travestiti da workflow.

### 8.1 Viste principali

- **Ordini Serata:** vista operativa degli ordini non cancellati relativi alla serata aperta.
- **Storico Ordini:** ordini delle serate chiuse, raggruppati per serata e consultabili in modo prevalentemente read-only.

### 8.2 Stati ordine

| Stato | Significato | Chi interviene |
|---|---|---|
| BOZZA | Ordine in preparazione, non ancora operativo. Può essere protetto da lock su prenotazione. | Cameriere o cambusiere autorizzato. |
| Ricevuto | Ordine inviato e ricevuto dalla Cambusa. | Sistema / Cambusa. |
| Letto | Ordine preso in carico o visualizzato dalla Cambusa. | Cambusiere. |
| Inviato | Ordine preparato/inviato dal punto Cambusa. | Cambusiere. |
| Terminato | Ordine pronto e partito/chiuso operativamente. Stato utile per distinguere fine lavorazione. | Cambusiere. |
| Annullato | Ordine cancellato logicamente con tracciamento. | Secondo permessi. |

### 8.3 Regole operative

- Il cameriere può annullare l'ordine finché non è Terminato.
- Il cambusiere può modificare e annullare gli ordini secondo le regole canoniche, con soft delete e audit.
- Il cambusiere può creare un ordine da Cambusa selezionando il tavolo; la fonte utente è determinata dal sistema.
- Gli ordini sono collegati a prenotazioni, non solo a un'etichetta fisica del tavolo.
- **Budget:** la BOZZA non deve essere confusa con consumo effettivo; il vincolo va applicato negli stati che consumano secondo specifica.
- **Niente integrazione real-time con il Magazzino** durante la serata: il decremento delle scorte è gestito post-serata (vedi §9).

---

## 9. Magazzino (gestione post-serata)

Il Magazzino di Tavò è esplicitamente **gestione post-serata**: si carica, si scarica, si fa inventario nelle ore o giorni successivi alla serata, non in tempo reale durante l'evento. Niente decremento automatico mentre il cambusiere prepara un drink. Questo semplifica drasticamente il modulo e lo rende indipendente dalla Cambusa.

### 9.1 Architettura logica

| Concetto | Descrizione |
|---|---|
| Catalogo prodotti | Catalogo unico del locale: gli stessi prodotti possono essere usati da tutti i bar. |
| Magazzino centrale | Quantità disponibili nel magazzino generale del locale. |
| Bar (entità configurabile) | **Default: 1 solo Bar**, già creato all'attivazione del modulo. **Rinominabile** (es. "Bar Tokyo", "Main Bar"). Il proprietario può **aggiungere altri bar**: tutti i bar hanno la stessa identica funzione, l'unica differenza è il contenuto della loro scorta. |
| Scorta bar | Quantità fisicamente spostate dietro ogni bancone-bar. |
| Movimenti | Ogni trasferimento (magazzino → bar, rettifica inventario, ecc.) deve essere tracciato con storico dettagliato e audit. |
| Riordino | I bar possono richiedere prodotti al magazzino centrale secondo workflow definito. |

### 9.2 Regole operative

- I prodotti scaricati dal magazzino verso un bar non tornano automaticamente indietro: serve un movimento esplicito.
- L'inventario di un bar si fa post-serata, con eventuali rettifiche manuali e giustificativo.
- Allarmi soglie minime e segnalazioni di rottura stock sono calcolati post-serata, notificati al mattino dopo o batch giornaliero.
- L'integrazione automatica Magazzino ↔ Cambusa (scarico real-time durante la serata) è una **possibile evoluzione futura**, non parte di v1.0.

### 9.3 OCR bolle

Il sistema può leggere bolle/fatture tramite OCR per estrarre prodotti, quantità e dati utili. L'obiettivo è velocità alta, parsing robusto e possibilità di **revisione admin** prima di trasformare testo incerto in dato contabile, perché fidarsi ciecamente dell'OCR è come affidare la contabilità a un piccione molto motivato.

- Preprocessing immagini con strumenti tipo Sharp.
- OCR locale/CLI dove utile per stabilità e velocità.
- Parsing tramite regex e regole per fornitori specifici.
- Pagina admin per gestire prodotti OCR associati alle bolle: revisione obbligatoria prima dell'import contabile.

---

## 10. Menù, liste e PR

Menù e liste completano la parte commerciale e operativa: prodotti vendibili, pacchetti, accessi, liste PR e richieste cliente.

- **Menù:** configurazione prodotti, prezzi, categorie e disponibilità per locale/evento. Il menù è snapshot-ato al momento dell'ordine, così le variazioni di prezzo successive non alterano gli ordini storici.
- **Liste:** gestione accessi, nominativi, PR collegato, stato ingresso e storico.
- **PR:** gestione richieste e clienti, con visibilità limitata ai dati pertinenti. Il PR appare anche come campo `prName` sulle prenotazioni e sulle live row, per le analytics di performance.
- **Customer Area:** utenti finali possono vedere eventi programmati e richiedere accesso lista PR dove previsto.

---

## 11. Architettura tecnica

La linea guida architetturale è netta: UI e logica devono restare separate. I componenti front-end chiamano API; la logica vive in servizi e repository; le API restituiscono JSON coerenti. Questo evita il classico capolavoro umano: business logic sparsa in dodici componenti React e tre useEffect vendicativi.

| Livello | Responsabilità |
|---|---|
| UI / pages / components | Rendering, stato locale UI, chiamate API, feedback utente. Nessuna dipendenza diretta dal file-system o dal database. |
| API routes | Validazione request, autenticazione/autorizzazione, chiamata ai servizi, response standardizzata. |
| Services | Business logic: regole dominio, transizioni stato, sync, controlli budget, lock, audit. |
| Repositories | Accesso dati e query DB. Nessuna regola UI. |
| Database | Persistenza SQLite/Drizzle, vincoli, indici, migrazioni e coerenza dati. |

### 11.1 Response API standard

- Successo: `{ ok: true, data, requestId }`.
- Errore: `{ ok: false, error, requestId }`.
- Codici errore stabili e mappati a HTTP corretti.
- Fallback sconosciuto a 500, non 400, perché un codice non mappato è bug server, non colpa dell'utente.

---

## 12. Database e persistenza

Il progetto usa **SQLite con Drizzle** nel contesto attuale. La priorità non è fare query "furbe", ma mantenere dati coerenti, migrazioni chiare e accesso centralizzato. Drizzle è multi-database: la migrazione futura verso Turso o Postgres è progettata per essere fattibile (vedi `Tavo_Roadmap_Master.md` §8.4).

- Schema definito in Drizzle, con tabelle per tenant, eventi, tavoli, prenotazioni, live, cambusa, magazzino e ruoli.
- Repository dedicati per letture/scritture, con eccezioni controllate per writer interni.
- Script di verifica DB per individuare inconsistenze, membership errate, orfani e dati legacy.

---

## 13. Concorrenza, lock e idempotenza

Tavò è usato da più persone nello stesso momento. Quindi il sistema deve presumere conflitti, non sperare che nessuno clicchi mentre un altro respira.

### 13.1 Optimistic concurrency

- Le operazioni critiche usano `expectedUpdatedAt`.
- Se il dato sul server è più recente, la scrittura viene rifiutata con codice stale stabile.
- Il client deve mostrare conflitto e consentire refresh/riapplicazione consapevole.

### 13.2 Lock prenotazione

- Durante creazione/modifica BOZZA può esistere un lock operativo.
- Chi detiene il lock è l'unico owner operativo della BOZZA.
- Se non c'è lock attivo, la BOZZA è riacquisibile da utenti autorizzati.
- Scadenza lock valutata lato server, non affidata a timer client decorativi.

### 13.3 Idempotenza

- Retry e doppie richieste non devono generare duplicati o consumi doppi.
- Le mutate critiche devono distinguere `applied`, `no_op` e `stale`.
- Il `requestId` serve a tracciare errori e correlare log.

---

## 14. Sicurezza e permessi

La sicurezza non è "mettere un controllo nel bottone". I controlli UI aiutano, ma l'autorità deve stare lato server. Il client può mentire, l'utente può sbagliare, e qualche genio può aprire DevTools credendosi in Matrix.

- Autenticazione obbligatoria per aree operative.
- Autorizzazione lato API per tenant, ruolo, membership e contesto evento.
- Separazione tra Admin Tavò e area club/customer.
- Nessuna fiducia cieca nei dati arrivati dal client.
- Audit trail per operazioni sensibili: cancellazioni, budget, ordini, stati critici, modifiche ruoli.

---

## 15. Analytics e report

Analytics deve trasformare le operazioni in informazioni: andamento serate, tavoli, incassi, ordini, liste, PR, scorte e performance. Non deve diventare una collezione di numeri belli ma inutili, sport purtroppo molto praticato.

- **Dashboard serata:** tavoli occupati, prenotazioni, ordini, ingressi, pagamenti, stato live.
- **Storico eventi:** confronto tra serate, performance PR (basate sul campo `prName` propagato), zone, tavoli e liste.
- **Cambusa:** tempi ordine, stati, volumi per prodotto/categoria, cancellazioni.
- **Magazzino:** movimenti, consumi, giacenze, rotture stock, riordini (calcolati post-serata).
- **Customer/PR:** conversioni lista, richieste, presenze e storico clienti.

---

## 16. UX e design system

Tavò deve mantenere coerenza visiva tra le pagine del gestionale. La home/Serate è il riferimento: dashboard pulita, premium, leggibile, azioni chiare e stati visivi coerenti.

- Componenti riutilizzabili per card, bottoni, modali, tabelle, toolbar e filtri.
- Layout responsive: niente mappe gigantesche su schermi piccoli e niente scroll inutile su monitor grandi.
- Modali coerenti e con scroll lock corretto.
- Menu contestuali che non escono dallo schermo ai bordi.
- Stati caricamento/errore/vuoto espliciti e non lasciati alla fantasia dell'utente.

---

## 17. QA e test

Per Tavò il QA deve testare flussi reali, non solo "la pagina si apre". Una pagina che si apre e poi corrompe un ordine è tecnicamente viva, ma moralmente defunta.

| Area | Test necessari |
|---|---|
| API | Validazione payload, permessi, codici errore, stale write, no-op, idempotenza. |
| Live | Patch operative vs geometriche, sync prenotazione, updatedAt, tavoli extra. |
| Cambusa | Creazione ordine, lock, stati, annullamento, budget, soft delete, storico. |
| Magazzino | Movimenti, scorte bar, scorte centrale, storico, OCR review, inventario post-serata. |
| UI | Responsive, modali, menu ai bordi, drag/resize/rotation, feedback errore. |
| Security | Accessi cross-tenant, ruoli, API chiamate manualmente, dati non autorizzati. |

---

## 18. Roadmap e priorità

La roadmap dettagliata, con sotto-roadmap per modulo, sequenzialità, stato corrente, tempi stimati e strategia multi-piattaforma (web, desktop, iOS, Android), vive nel documento parallelo `Tavo_Roadmap_Master.{md,docx}`. Qui sotto la versione sintetica delle priorità.

| Priorità | Obiettivo | Output |
|---|---|---|
| P0 | Stabilizzare contratti API, errori, permessi, requestId, servizi/repo. | Base tecnica affidabile. |
| P1 | Chiudere Serate + Live + Tavoli con source of truth coerente. | Gestione serata solida. |
| P2 | Completare Cambusa secondo specifica canonica. | Ordini live robusti, lock, budget, storico. |
| P3 | Completare Magazzino e movimenti bar **post-serata**. | Scorte tracciate e riordini, niente real-time. |
| P4 | Raffinare floorplan editor/viewer e assegnazioni (feature opzionale piano premium). | Piantine affidabili e riutilizzabili per chi le acquista. |
| P5 | Analytics, report, export e strumenti manageriali. | Valore decisionale per owner/manager. |
| P6 | Hardening sicurezza, test E2E, performance e packaging. | Prodotto pronto a utenti veri, quelli che cliccano tutto. |

---

## 19. Glossario essenziale

| Termine | Definizione |
|---|---|
| Tenant | Cliente/organizzazione isolata dentro Tavò. |
| Location/Sede | Luogo fisico del locale/evento. |
| Serata/Event | Evento operativo programmato o live. |
| Format | Container organizzativo opzionale per raggruppare serate. |
| Venue table | Tavolo strutturale della sede, creato dal locale. |
| Reservation | Prenotazione collegata a serata e tavolo, con campo `prName`. |
| Live row | Riga `event_table_live`, stato operativo durante la serata. |
| Floorplan | Piantina visuale della sede (feature opzionale del piano premium). |
| Cambusa | Modulo ordini della serata. |
| Bar | Entità configurabile del Magazzino: 1 di default, rinominabile, espandibile. |
| BOZZA | Ordine o fase preparatoria non definitivamente operativa. |
| Stale write | Scrittura rifiutata perché il dato server è cambiato dopo la lettura client. |
| No-op | Richiesta valida ma identica allo stato attuale: non modifica `updated_at`. |

---

## 20. Sintesi finale

Tavò deve funzionare come un sistema coerente, non come una somma di pagine. Il punto centrale è proteggere il dominio: serate, tavoli, prenotazioni, live, ordini e magazzino devono parlarsi tramite API e servizi chiari, non tramite scorciatoie.

- La Serata è il contenitore operativo.
- `event_table_live` è la fonte operativa live.
- Le prenotazioni rappresentano l'intenzione commerciale/organizzativa per evento, e portano con sé il `prName` per le analytics PR.
- La Cambusa lavora sugli ordini collegati alla serata e alle prenotazioni.
- Il Magazzino traccia prodotti, scorte e movimenti fisici **post-serata**, con un Bar di default rinominabile e bar aggiuntivi opzionali.
- La Piantina è una feature opzionale del piano premium: il sistema funziona anche senza, via `table_requests`.
- I tavoli del locale sono creati dal locale, mai dall'admin Tavò: né i tavoli "standard" del catalogo né i tavoli extra della serata.
- I ruoli decidono cosa si può fare, ma il server deve far rispettare davvero le regole.
- L'architettura deve restare pulita: UI chiama API, API chiama servizi, servizi usano repo, repo parlano col DB.

Questo documento può essere usato come base per onboarding, specifiche tecniche, QA e allineamento con sviluppatori o agenti AI. Non sostituisce le specifiche modulari più dettagliate, ma evita di perdersi ogni volta nei meandri dell'app come turisti senza Google Maps.

---

**Fine documento.**

*Questo documento e il suo gemello `Tavo_funzionamento_completo_a_z.docx` vanno tenuti sempre allineati. Cambiamenti funzionali qui dentro vanno riflessi anche nella `Tavo_Roadmap_Master.{md,docx}`.*
