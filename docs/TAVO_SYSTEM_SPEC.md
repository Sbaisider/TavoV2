# TAVÒ V1 — System Specification

> **SPECIFICA DEL SOLO VERTICALE CLUB (TS-0.4, 17/09/2026).** Questo documento resta
> il riferimento per il dettaglio funzionale del verticale Club, ma NON governa più
> architettura, sequenza di lavoro o decisioni tecniche: quelle vivono in
> `docs/TAVO_SYSTEM_ROADMAP.md`. Le sezioni §3, §7.1, §14, §32, §34 e §35.11
> contengono decisioni superate, elencate con la loro riconciliazione in
> `docs/adr/ADR-001-tavo-system.md`.

Versione: V1 baseline architetturale e funzionale  
Stato: decisioni consolidate (superate in parte — vedi nota sopra)  
Scopo: documento guida per progettazione, implementazione e traduzione in task tecnici, con particolare attenzione all'uso da parte di Cursor.

---

## 1. Obiettivo del documento

Questo documento definisce in modo operativo e coerente la struttura di Tavò V1.

Serve a:
- fissare le decisioni già prese
- evitare ambiguità tra UI, backend, routing e modello dati
- allineare sviluppo umano e sviluppo assistito da AI
- fungere da base per prompt tecnici verso Cursor
- evitare refactor inutili dovuti a scelte lasciate implicite

Questo documento **non** è un business plan e **non** è una semplice lista idee.  
È una **specifica funzionale e architetturale** della prima versione seria del sistema.

---

## 2. Principi guida del progetto

### 2.1 Separazione netta front-end / logica
Rimane valida la regola già fissata nel progetto:
- front-end e logica devono essere strettamente separati
- tutte le regole di business devono vivere in servizi/repository/API
- i componenti UI devono chiamare solo API o layer applicativi puliti
- niente dipendenze file-system dal front-end

### 2.2 Backend come source of truth
Tutti i dati rilevanti devono essere salvati nel backend come verità principale.

### 2.3 Salvataggio real-time
Ogni azione importante deve essere persistita **immediatamente**.

Questo vale per:
- stato serata
- stato tavoli
- arrivo tavoli
- prenotazioni
- liste PR
- check-in cassa
- comande
- accettazione/rifiuto ordini
- movimenti magazzino
- inventari
- modifiche layout serata
- statistiche e movimenti derivati

### 2.4 Multi-tenant vero
Tavò è un sistema multi-tenant reale.
Un utente può appartenere a più club e avere anche uno spazio personale.

### 2.5 UX differenziata per contesto e ruolo
L’interfaccia non è unica per tutti.
Cambia in base a:
- contesto attivo
- ruolo utente nel club
- stato operativo della serata
- device in uso nei ruoli operativi

---

## 3. Modello generale della piattaforma

### 3.1 Struttura ad alto livello
Tavò è diviso in tre grandi mondi:
- area personale utente
- area club tenant
- area admin piattaforma Tavò

### 3.2 Modello concettuale utente
Ogni utente ha sempre:
- un **workspace personale**
- zero, uno o più **club**
- eventualmente permessi di **platform admin**

Modello:

```text
User
 ├ Personal Workspace
 ├ Club A
 ├ Club B
 └ Platform Admin (se previsto)
```

### 3.3 Multi-club
Un utente può appartenere a più club contemporaneamente.
Questa scelta è fondamentale per supportare casi reali come:
- owner di più locali
- manager multi-club
- PR che collaborano con più locali
- figure operative che lavorano in contesti diversi

### 3.4 Identificazione club
I club vengono identificati negli URL tramite **slug**.

Pattern:

```text
/app/club/[clubSlug]
```

Lo slug è un identificatore unico lato prodotto, separato dal nome libero del locale.

---

## 4. Application Shell

### 4.1 Entry point autenticato
Dopo il login, l’utente entra sempre in:

```text
/app
```

`/app` è l’**hub principale** e non fa redirect automatici iniziali verso club specifici.

### 4.2 Contenuti dell’hub
L’hub deve mostrare:
- spazio personale
- club a cui l’utente appartiene
- eventuali richieste / stato affiliazione
- eventuale accesso admin Tavò
- accessi rapidi ai contesti disponibili

### 4.3 Workspace personale visibile
Lo spazio personale è uno spazio vero e proprio, cliccabile e visibile nell’hub.
Non è una zona nascosta o implicita.

### 4.4 Sidebar diversa per contesto
La navigazione laterale cambia a seconda del contesto:
- hub utente
- personal workspace
- club
- admin Tavò

Questa non è una preferenza estetica ma una scelta strutturale.
Evita di mischiare menu incompatibili tra loro.

### 4.5 Topbar standard SaaS
La topbar V1 contiene:
- space switcher
- page title
- notifications
- user menu

Schema:

```text
[ Space Switcher ▼ ]   Page Title   🔔   User Menu ▼
```

### 4.6 Space switcher
Lo switcher degli spazi vive nella **topbar**.

Permette di passare tra:
- personale
- club A
- club B
- altri spazi disponibili

### 4.7 Cambio spazio
Quando l’utente cambia spazio:
- Tavò prova a mantenere la stessa pagina se esiste nel nuovo contesto
- se la pagina non esiste, fa fallback alla dashboard del nuovo spazio

Esempio:

```text
/app/club/bohemia/tavoli
→ switch a red-room
→ /app/club/red-room/tavoli
```

Fallback:

```text
/app/club/red-room
```

---

## 5. Routing principale

### 5.1 Area autenticata
```text
/app
/app/personal
/app/account
/app/spaces
/app/requests
```

### 5.2 Area club
```text
/app/club/[clubSlug]
/app/club/[clubSlug]/dashboard
/app/club/[clubSlug]/serate
/app/club/[clubSlug]/serate/[eventIdOrSlug]
/app/club/[clubSlug]/tavoli
/app/club/[clubSlug]/pr
/app/club/[clubSlug]/staff
/app/club/[clubSlug]/magazzino
/app/club/[clubSlug]/analytics
/app/club/[clubSlug]/settings
```

### 5.3 Aree operative role-specific del club
Route indicative, da confermare poi tecnicamente, ma il concetto è già deciso:

```text
/app/club/[clubSlug]/pr/my-list
/app/club/[clubSlug]/service/live
/app/club/[clubSlug]/cambusa
/app/club/[clubSlug]/cassa
```

### 5.4 Area admin Tavò
```text
/app/admin
/app/admin/affiliations
/app/admin/clubs
/app/admin/users
/app/admin/floorplans/requests
/app/admin/floorplans/editor
```

---

## 6. Dashboard club

### 6.1 Tipo di dashboard
La dashboard del club è **ibrida**.

Non è solo gestionale e non è solo live.

### 6.2 Parte superiore
In alto deve mostrare:
- serata attiva, se esiste
- altrimenti prossima serata
- calendario serate interattivo

### 6.3 Parte inferiore
Sotto la parte operativa mostra dati gestionali sintetici, ad esempio:
- performance PR
- tavoli medi
- trend serate
- indicatori sintetici di andamento

### 6.4 Calendario serate
Il calendario è **interattivo**.
Deve permettere:
- creazione serata da click su data
- apertura dettaglio serata
- spostamento serata via drag & drop

### 6.5 Regola date
Per ogni club è ammessa **una sola serata per giorno**.

Se il locale ha più ambienti/sale nella stessa notte, restano parte della stessa serata.
La differenza di ambienti può essere rappresentata con:
- genere musicale
- note
- eventuali estensioni future sul concetto di room

---

## 7. Sidebar club V1

La sidebar del club per Owner/Manager include:

```text
Dashboard
Serate
Tavoli
PR
Staff
Magazzino
Analytics
Impostazioni
```

### 7.1 Modulo Clienti
Il modulo **Clienti** non entra nella V1.
Il relativo modello potrà esistere in futuro, ma non viene esposto ora in UI.

---

## 8. Serate

### 8.1 Modello serate
Tavò usa il modello:
- **Format**
- **Serata**

Il format è un contenitore organizzativo.  
La serata è l’istanza reale in una data specifica.

### 8.2 Format
Il format è **solo organizzativo** nella V1.
Non contiene preset operativi avanzati.

Campi concettuali minimi:
- id
- club/tenant id
- nome
- descrizione opzionale

### 8.3 Serata
La serata contiene almeno:
- format associato
- data
- stato
- piantina selezionata
- note / genere / metadati operativi

### 8.4 Stati serata
Gli stati ufficiali sono:

```text
Draft
Scheduled
Open
Closed
Cancelled
```

### 8.5 Significato stati
- **Draft**: in preparazione
- **Scheduled**: programmata
- **Open**: attiva operativamente
- **Closed**: chiusa e storicizzata
- **Cancelled**: annullata

### 8.6 Una sola Open per club
Per ogni club può esistere **al massimo una serata Open**.

### 8.6.1 Una sola serata per giorno (target discoteche)
Aggiornato 2026-05-15 (Step 14.G).
Per ogni club può esistere **al massimo una serata** con stato `Scheduled` o `Open` nello **stesso giorno** (fuso Europe/Rome).

- Vincolo enforced lato service in `createEvent`: errore `EVENT_DAY_TAKEN`, HTTP 409.
- Eventi `Draft` e `Cancelled` non sono considerati conflitti.
- Day-key normalizzata in Europe/Rome → un evento che parte alle 02:00 ora locale del 16/05 viene contato come "16 maggio" anche se in UTC è il 15.
- **Modulare**: configurabile via flag `EVENT_RULES.oneEventPerDayPerTenant` in `src/lib/events/rules.ts`. Quando Tavò supporterà casi che richiedono più eventi/giorno (es. aperitivo + serata, festival multi-day, after-party) basta cambiare il flag, oppure spostarlo in DB come colonna `tenants.rules_json` per consentire override per club.

### 8.7 Apertura e chiusura serata
Solo:
- Owner
- Manager

possono cambiare lo stato della serata.

### 8.8 Chiusura con warning
La chiusura della serata è consentita anche in presenza di incongruenze, ma Tavò deve mostrare un avviso.

Esempi di warning:
- tavoli ancora Occupied
- pagamenti incompleti
- dati operativi non finalizzati

### 8.9 Modifiche post-chiusura
Dopo `Closed`:
- la serata entra in modalità storico
- Owner e Manager possono fare **modifiche limitate**

Consentito:
- correggere pagamenti
- correggere prenotazioni
- modificare note
- completare dati amministrativi mancanti

Non consentito:
- cambiare layout
- cambiare stati tavoli
- alterare operatività live
- alterare check-in/liste live già concluse

### 8.10 Archivio serate
Le serate `Closed` e `Cancelled` vanno in **archivio separato**.

Il modulo Serate operativo contiene solo:
- Draft
- Scheduled
- Open

L’archivio contiene:
- Closed
- Cancelled

---

## 9. Modalità Serata Live

### 9.1 Attivazione
Quando una serata passa a `Open`, Tavò entra in **Modalità Serata Live**.

### 9.2 Significato
La UI si adatta per privilegiare il lavoro operativo in tempo reale:
- tavoli
- arrivi
- comande
- cassa
- cambusa
- liste PR

### 9.3 Impatto sui ruoli
- Owner/Manager vedono una dashboard più live
- Cameriere vede piantina live e comande
- Ordini vede ordini e beverage live
- Cassa vede check-in live
- PR vede la propria lista live

Lo stato `Open` quindi è sia:
- stato dati
- stato di interfaccia

---

## 10. Piantine del club

### 10.1 Disponibilità piantina
Non tutti i club hanno automaticamente una piantina.
La piantina va:
- richiesta
- approvata
- eventualmente prodotta da Tavò

### 10.2 Più piantine per club
Un club può avere **più piantine approvate**.

Esempi:
- Main Layout
- Bordopista
- Summer Layout
- Capodanno Layout

### 10.3 Selezione piantina per serata
Quando si crea una serata, si deve selezionare **quale piantina usare**.

### 10.4 Snapshot piantina per serata
Alla selezione della piantina viene creata una **snapshot della piantina** per quella serata.

### 10.5 Regola fondamentale
La snapshot della serata:
- è congelata rispetto alla piantina master del club
- può essere modificata **solo nel contesto della serata**
- non modifica la piantina master

### 10.6 Perché serve la snapshot
Serve a garantire che:
- le serate passate non cambino se cambia la piantina del club
- il layout storico della serata resti affidabile
- sia comunque possibile fare adattamenti operativi nella serata

### 10.7 Modifica layout serata
Possono modificare il layout della serata:
- Owner
- Manager
- staff operativo autorizzato da permission specifica

Nota: la permission è più importante del ruolo generico in questo caso.

---

## 11. Tavoli

### 11.1 Tavolo come oggetto della piantina
I tavoli nascono nella piantina e vengono ereditati nella snapshot della serata.

### 11.2 Identificazione tavolo
Ogni tavolo ha:
- id tecnico interno immutabile
- label visibile flessibile

La label può essere:
- numero
- sigla
- nome misto

Esempi:
- T1
- T2
- VIP-A
- Privé
- Palco 1

### 11.3 Capienza e dati tavolo
Distinzione obbligatoria:
- nella piantina: **capienza massima**
- nella serata: **persone prenotate / presenti**

### 11.4 Stato tavolo nella serata
Gli stati operativi della serata sono solo:

```text
Free
Reserved
Occupied
```

Nel contesto discoteca, `Occupied` significa:
- clienti arrivati
- tavolo attivo / occupato

non “seduti” in senso ristorante.

### 11.5 Pagamento tavolo
Il pagamento è **separato dallo stato tavolo**.

Non esistono stati tipo `paid` o `billRequested` nel tavolo.

---

## 12. Prenotazioni tavolo

### 12.1 Dati prenotazione
La prenotazione tavolo V1 salva almeno:
- nome referente
- telefono
- numero persone
- prezzo per persona
- prezzo totale
- note

### 12.2 Persone della prenotazione
Ogni prenotazione può contenere più persone/partecipanti.

Per ciascuna persona è possibile salvare:
- nome opzionale
- prezzo
- metodo di pagamento
- stato pagamento

### 12.3 Pagamento per persona
Il sistema è pensato per registrare il pagamento **per singola persona**, non solo per tavolo.
Questo è coerente con quanto già implementato nell’editor storico del progetto.

### 12.4 Tavoli walk-in
Se un tavolo passa da `Free` a `Occupied` senza prenotazione preesistente:
- Tavò crea automaticamente una **prenotazione rapida**

Questa prenotazione minima è poi completabile.

---

## 13. Modulo PR

### 13.1 Ruolo del modulo
Il modulo PR V1 include:
- anagrafica PR del club
- liste PR per serata
- performance PR
- collegamento tra PR e prenotazioni tavolo

### 13.2 Lista PR per serata
Per ogni serata, ogni PR può avere **una sola lista**.

Regola concettuale:

```text
UNIQUE(event_id, pr_id)
```

### 13.3 Invitati lista
Ogni lista contiene invitati/nominativi.
Per ciascun invitato si può registrare almeno:
- nome
- telefono opzionale
- note
- arrived true/false

### 13.4 Performance PR
Il sistema deve calcolare almeno:
- invitati lista
- entrati
- conversione
- tavoli associati
- persone ai tavoli
- valore economico generato dai tavoli associati

### 13.5 PR associato ai tavoli
Il PR non viene associato al tavolo come oggetto statico della piantina.  
Viene associato alla **prenotazione tavolo della serata**.

Quindi il modello corretto è:
- reservation.pr_id

non:
- table.created_by_pr

### 13.6 Regola V1 sui tavoli PR
Ogni prenotazione tavolo può avere **al massimo un PR associato**.

### 13.7 Accesso PR
I PR usano **account Tavò** con ruolo PR, non link pubblici senza account.

---

## 14. Ruoli del club

### 14.1 Ruoli ufficiali V1
I ruoli di club consolidati sono:

```text
owner
manager
pr
cameriere
cambusa
cassa
```

### 14.2 Owner separato da Manager
Owner e Manager **non sono equivalenti**.

- **Owner**: controllo totale del tenant club
- **Manager**: controllo operativo quasi completo, ma non identico al proprietario

### 14.3 Un solo ruolo per club
Per ogni utente e club è ammesso **un solo ruolo**.

Non è previsto multi-ruolo nella V1.

### 14.4 Home del club role-aware
La route base del club:

```text
/app/club/[slug]
```

fa redirect o rendering iniziale diverso a seconda del ruolo.

- Owner/Manager → dashboard club
- PR → area PR / my-list
- Cameriere → area servizio live
- Ordini → area cambusa
- Cassa → area cassa

### 14.5 Tutti possono vedere la serata corrente/prossima
Tutti i ruoli operativi possono visualizzare la serata corrente o, se assente, la prossima.
Cambiano i dettagli e le azioni disponibili, non il fatto che la serata esista nella UI.

---

## 15. Permessi per ruolo

Questa sezione è funzionale e non ancora il disegno finale completo RBAC tecnico, ma fissa le intenzioni corrette.

### 15.1 Owner
Può:
- fare tutto nel club
- gestire impostazioni sensibili
- gestire membri e ruoli
- aprire/chiudere serate
- gestire magazzino
- usare dashboard completa

### 15.2 Manager
Può:
- fare quasi tutto nel club
- aprire/chiudere serate
- usare moduli gestionali
- gestire operatività club
- gestire magazzino

### 15.3 PR
Può:
- vedere la propria lista
- aggiungere/togliere persone dalla propria lista
- vedere la propria performance
- lavorare sulla lista collegata alla cassa

### 15.4 Cameriere
Accesso previsto solo da telefono in ottica operativa.
Può:
- vedere serata corrente o prossima
- vedere piantina live
- vedere tavoli in tempo reale
- segnare arrivo tavolo
- aggiungere comande al tavolo
- vedere stato delle proprie comande

Non può vedere altro.

### 15.5 Ordini
Può:
- vedere menu beverage
- vedere piantina live
- vedere ordini/comande in arrivo
- accettare/rifiutare ordini
- gestire info organizzative beverage
- usare l’area operativa cambusa

Non governa il magazzino strutturale V1.

### 15.6 Cassa
Può:
- segnare arrivi delle persone in lista
- segnare arrivi ai tavoli
- usare gli strumenti di check-in di liste e tavoli

### 15.7 Permission note
Anche se nella V1 i ruoli sono unici per club, il sistema deve nascere con mentalità **ruolo + permission**, non solo ruolo rigido.  
Questo serve a gestire eccezioni future senza rifare tutto.

---

## 16. UI differenziata per ruolo e device

### 16.1 Regola generale
Tavò non deve offrire la stessa UI a tutti i ruoli.

### 16.2 Owner/Manager
Usano la **console gestionale completa**, desktop-first ma responsive.

### 16.3 Ruoli operativi
Le UI di:
- Cameriere
- Ordini
- Cassa
- PR

sono dedicate, snelle e per alcuni ruoli fortemente **mobile-first**.

### 16.4 Cameriere
Interfaccia focalizzata su:
- serata corrente/prossima
- piantina live
- tavoli
- comande

### 16.5 Ordini
Interfaccia focalizzata su:
- comande in arrivo
- stato ordini
- beverage
- area operativa di preparazione

### 16.6 Cassa
Interfaccia focalizzata su:
- liste PR
- arrivi tavoli
- check-in

### 16.7 PR
Interfaccia focalizzata su:
- la mia lista
- aggiunta/rimozione invitati
- performance personale

---

## 17. Dettaglio serata

La pagina dettaglio serata deve avere 5 sezioni principali.

### 17.1 Panoramica
Contiene:
- format
- data
- stato
- piantina selezionata
- genere musicale
- note generali

### 17.2 Tavoli
Contiene:
- piantina della serata
- stato tavoli
- prenotazioni
- pagamenti
- ordini/comande collegate

### 17.3 Liste PR
Contiene:
- PR partecipanti alla serata
- invitati per lista
- check-in lista
- performance

### 17.4 Staff
Contiene:
- personale assegnato alla serata
- ruoli operativi della serata

### 17.5 Note
Contiene:
- note operative
- istruzioni interne
- informazioni specifiche per quella data

---

## 18. Staff e assegnazioni

### 18.1 Concetti distinti
Occorre distinguere:
- persone staff reali
- ruoli operativi
- assegnazioni alla serata

### 18.2 Modello desiderato
Concettualmente servono:
- StaffMember
- StaffRole / mansione operativa
- EventStaffAssignment

### 18.3 Integrazione con i ruoli utente
Nel sistema Tavò esistono sia:
- ruoli di accesso applicativo (owner, manager, pr, cameriere, cambusa, cassa)
- ruoli/assegnazioni operative di una specifica serata

Questa parte andrà raffinata tecnicamente in fase di modellazione dettagliata, ma la distinzione concettuale va mantenuta.

---

## 19. Notifiche push V1

Le notifiche push V1 sono previste per:
- Ordini
- Cameriere
- Manager

### 19.1 Ordini
Riceve push per:
- nuove comande
- aggiornamenti ordini
- richieste da valutare

### 19.2 Cameriere
Riceve push per:
- ordine accettato
- ordine rifiutato
- eventuali stati comanda rilevanti

### 19.3 Manager
Riceve push per:
- eventi operativi importanti
- transizioni critiche
- alert utili, senza abuso notifiche

---

## 20. Magazzino — struttura generale

### 20.1 Modello corretto
Il magazzino V1 non è unico puro.
È composto da:
- magazzino centrale
- bar
- cambusa

### 20.2 Flusso generale
```text
Bolla / fornitore
↓
Carico magazzino centrale
↓
Distribuzione interna manuale
   ├→ Bar
   └→ Ordini
↓
Uso durante la serata
↓
Inventari / statistiche / reintegro
```

### 20.3 Perché servono le tre location
Servono perché il locale lavora realmente con:
- stock centrale
- stock operativo bar
- stock operativo cambusa

E a fine serata viene fatto inventario per reparto.

### 20.4 Locations logiche
Concettualmente il sistema deve prevedere location di stock tipo:
- central
- bar
- cambusa

### 20.5 Movimenti interni
Devono esistere movimenti tracciati tra location.

Esempi:
- centrale → bar
- centrale → cambusa
- rettifica inventario
- reintegro

---

## 21. OCR bolla e carico magazzino

### 21.1 Flusso deciso
Il flusso definitivo è:

```text
Upload bolla
↓
OCR
↓
Bozza prodotti riconosciuti
↓
Conferma manuale Owner/Manager
↓
Carico magazzino centrale
```

### 21.2 Regola importante
L’OCR **non carica direttamente** il magazzino.  
Genera una bozza rivedibile.

### 21.3 Motivazione
Serve a evitare errori di stock dovuti a riconoscimenti OCR errati.

---

## 22. Distribuzione interna stock

### 22.1 Modalità distribuzione
La distribuzione dal centrale a bar e cambusa è **manuale per prodotto**.

Esempio:
- Belvedere 6L → Ordini: 6
- Red Bull → Ordini: 24
- Moët → Bar: 12

### 22.2 Nessun preset iniziale
Nella V1 non sono previsti preset complessi di scarico reparto.

---

## 23. Catalogo prodotti

### 23.1 Catalogo unico per club
Ogni club ha un **catalogo prodotti unico**.

I prodotti non vengono duplicati per reparto.

### 23.2 Uso del catalogo unico
Lo stesso prodotto è usato in:
- magazzino centrale
- bar
- cambusa
- ricette beverage
- ordini/comande
- statistiche

### 23.3 Categorie obbligatorie
Ogni prodotto deve appartenere a una categoria.

Esempi possibili:
- Vodka
- Gin
- Rum
- Whisky
- Champagne
- Energy drink
- Soft drink
- Materiale servizio

### 23.4 Unità di misura singola
Ogni prodotto ha una sola unità di misura.

Esempi:
- bottiglia
- lattina
- pezzo

Nessuna unità multipla nella V1.

---

## 24. Beverage e ricette

### 24.1 Configurazione beverage
Tavò deve poter salvare la struttura beverage di alcuni prodotti complessi.

Esempio:
- Belvedere 6L → 20 Red Bull + 10 Lemon + 25 bicchieri

### 24.2 Ruolo della ricetta
Quando una comanda viene accettata dalla cambusa, il sistema deve poter:
- scalare il prodotto principale
- scalare automaticamente i componenti associati

### 24.3 Uso operativo
Questa logica è fondamentale per:
- consumo reale cambusa
- statistiche prodotto
- reintegro corretto
- visione realistica dei consumi

---

## 25. Comande tavoli

### 25.1 Creazione comande
Il cameriere, dalla piantina live, può aggiungere comande ai tavoli.

### 25.2 Flusso comanda
```text
Cameriere crea comanda
↓
Ordini riceve notifica
↓
Ordini accetta / rifiuta
↓
Cameriere riceve stato
```

### 25.3 Impatto su stock
Le comande accettate generano consumo lato Ordini, non lato Magazzino centrale.

---

## 26. Inventario e statistiche serata

### 26.1 Regola generale
Tutte le statistiche e i consumi devono salvarsi in tempo reale o essere derivabili in modo affidabile dai dati real-time.

### 26.2 Ordini
La cambusa registra il consumo **durante la serata**.

Flusso:
- si parte da stock disponibile nella location cambusa
- le comande generano utilizzo prodotti
- il consumo cresce durante la serata
- alla chiusura i numeri aggiornano automaticamente lo stock

### 26.3 Reintegro cambusa
Dopo la chiusura, l’inventario post-serata mostra il reintegro consigliato rispetto a target/preset configurati.

### 26.4 Bar
Il bar non registra in modo affidabile ogni singolo consumo live.

Quindi per il bar il consumo viene calcolato da:
- stock iniziale
- eventuali trasferimenti
- conteggio reale finale post-serata

### 26.5 Inventario bar post-serata
Per il bar si usa **conteggio reale finale**.

L’utente inserisce quanto è rimasto davvero.  
Il sistema calcola il consumo.

### 26.6 Reintegro bar
Anche per il bar Tavò mostra il reintegro consigliato rispetto a target/preset configurati.

### 26.7 Fonti statistiche della serata
Le statistiche prodotto possono derivare da:
- consumo live cambusa
- inventario finale bar
- movimenti stock
- ricette beverage

Questo permette di generare statistiche utili e realistiche.

---

## 27. Analytics

### 27.1 Modulo presente nella V1
Il modulo Analytics è incluso nella V1.

### 27.2 Distinzione da Serate
Lo storico serate appartiene al modulo **Serate**, non a Analytics.

### 27.3 Analytics serve a mostrare trend aggregati
Esempi:
- andamento serate nel tempo
- tavoli medi per serata
- performance PR
- consumi per categoria prodotto
- indicatori sintetici di andamento club

---

## 28. Area Admin Tavò

La console admin Tavò V1 deve includere i seguenti moduli:

```text
Dashboard
Affiliazioni
Club
Utenti
Piantine richieste
Piantine / Admin editor
```

### 28.1 Dashboard admin
Overview piattaforma con dati sintetici utili al controllo.

### 28.2 Affiliazioni
Gestione richieste club:
- revisione
- approvazione
- rifiuto

### 28.3 Club
Elenco tenant club della piattaforma, con informazioni base e azioni amministrative supportate.

### 28.4 Utenti
Vista globale utenti, utile per supporto, debug, visione piattaforma.

### 28.5 Piantine richieste
Gestione richieste piantina e sopralluogo.

### 28.6 Piantine / Admin editor
Editor Tavò per creazione e modifica piantine lato piattaforma.

---

## 29. Layout system consigliato

Questa sezione non è una decisione nuova, ma una traduzione operativa coerente.

### 29.1 Layout base autenticato
```text
/app/layout.tsx
```

### 29.2 Layout contesto hub/personale
```text
/app/(hub)/layout.tsx
/app/personal/layout.tsx
```

### 29.3 Layout contesto club
```text
/app/club/[clubSlug]/layout.tsx
```

### 29.4 Layout contesto admin Tavò
```text
/app/admin/layout.tsx
```

### 29.5 Filtraggio role-aware
Dentro il contesto club, oltre al layout tenant-based, occorre filtrare sidebar e landing in base al ruolo.

---

## 30. Principi dati e persistenza

### 30.1 Ogni azione importante salva subito
Nessun batch locale differito per i flussi principali.

### 30.2 Storico affidabile
Le serate chiuse devono restare analizzabili senza alterazioni arbitrarie.

### 30.3 Snapshot quando serve, non dappertutto
Le snapshot vanno usate quando servono a separare:
- template master
- stato storico evento

### 30.4 Dati derivati
Alcuni stati possono essere derivati anziché duplicati male.
Esempio: alcuni indicatori di pagamento tavolo possono essere calcolati dalla situazione delle persone collegate alla prenotazione.

---

## 31. Decisioni consolidate — elenco rapido

Questa sezione serve come checklist mentale veloce.

1. `/app` è sempre hub utente  
2. Multi-club attivo  
3. Club identificati via slug  
4. Workspace personale sempre presente  
5. Sidebar diversa per contesto  
6. Workspace personale visibile come spazio reale  
7. Space switcher presente  
8. Space switcher in topbar  
9. Cambio spazio mantiene la pagina se possibile  
10. Topbar standard SaaS  
11. Sidebar club V1 = Dashboard, Serate, Tavoli, PR, Staff, Magazzino, Analytics, Impostazioni  
12. Serate = Format + Serata  
13. Format solo organizzativo  
14. Stati serata = Draft, Scheduled, Open, Closed, Cancelled  
15. Max una serata Open per club  
16. Ogni serata seleziona una piantina  
17. Più piantine per club  
18. Snapshot piantina al momento dell’associazione alla serata, editabile solo nel contesto della serata  
19. Layout serata modificabile da Owner, Manager e staff autorizzato  
20. Tavoli con label flessibile  
21. Capienza e persone serata separate  
22. Stato tavolo semplice + pagamento separato  
23. Prenotazione tavolo intermedia ma con pagamenti per persona  
24. Tavoli walk-in generano prenotazione rapida  
25. Modulo PR completo con liste, performance e tavoli associati  
26. Una sola lista per PR per serata  
27. PR con account Tavò, non link anonimo  
28. Dashboard club ibrida  
29. Calendario serate interattivo  
30. Una sola serata per giorno per club  
31. Dettaglio serata con 5 sezioni: Panoramica, Tavoli, Liste PR, Staff, Note  
32. Owner separato da Manager  
33. Un solo ruolo per club per utente  
34. Home club diversa per ruolo  
35. UI diversa per ruolo e ottimizzata per device  
36. Se non c’è Open, gli operatori vedono la prossima serata  
37. Solo Owner e Manager aprono/chiudono serata  
38. Chiusura serata con warning ma consentita  
39. Dopo Closed, solo modifiche limitate per Owner/Manager  
40. Archivio serate separato  
41. Magazzino = centrale + bar + cambusa  
42. Bolla carica prima nel magazzino centrale  
43. Distribuzione interna manuale per prodotto  
44. Bar con inventario finale a conteggio reale  
45. Reintegro consigliato per bar e cambusa  
46. Magazzino gestito solo da Owner e Manager  
47. OCR + conferma manuale prima del carico  
48. Catalogo prodotti unico per club  
49. Categorie prodotto obbligatorie  
50. Unità di misura singola per prodotto  
51. Modalità Serata Live attiva quando evento è Open  
52. Push V1 per Ordini, Cameriere e Manager  
53. Admin Tavò V1 con Dashboard, Affiliazioni, Club, Utenti, Piantine richieste, Piantine/Admin editor

---

## 32. Cosa deve servire a Cursor

Questo documento deve essere usato da Cursor come base per:
- generare route tree coerente
- progettare DB schema
- costruire servizi e repository
- modellare permessi e role-aware UI
- creare pagine e layout senza introdurre contraddizioni
- evitare di reinventare i flussi già decisi

### 32.1 Regola per i prompt futuri verso Cursor
Ogni prompt implementativo dovrebbe sempre specificare:
- modulo interessato
- contesto (hub / club / admin / ruolo operativo)
- route coinvolte
- dati richiesti
- permessi richiesti
- API da creare/aggiornare
- regole di persistenza real-time
- coerenza con questo documento

### 32.2 Prompt anti-caos
Prima di implementare qualunque modulo, Cursor deve essere istruito a:
- non inventare flussi non presenti qui
- non cambiare naming/route senza motivo
- non unificare UI che qui sono state differenziate
- non introdurre semplificazioni che rompano i casi reali già decisi

---

## 33. Ordine consigliato di implementazione

Per non trasformare lo sviluppo in un sabotaggio elegante, l’ordine consigliato è:

### Fase 1 — Application shell
- layout autenticato
- hub `/app`
- personal workspace
- topbar con switcher
- route base club/admin

### Fase 2 — Role-aware club entry
- landing diversa per ruolo
- sidebar role-aware
- base UI operativa/mobile-first

### Fase 3 — Serate
- format
- CRUD serate
- stati
- calendario interattivo
- archivio
- dettaglio serata base

### Fase 4 — Piantine e tavoli
- gestione floorplans club/admin
- selezione piantina per serata
- snapshot evento
- tavoli live
- prenotazioni

### Fase 5 — PR e cassa
- liste PR
- check-in
- performance base
- tavoli associati al PR

### Fase 6 — Comande e cambusa
- comande tavolo
- push cambusa/cameriere
- gestione beverage
- consumo live cambusa

### Fase 7 — Magazzino
- catalogo prodotti
- categorie e unità
- OCR bolla con bozza e conferma
- magazzino centrale
- movimenti verso bar/cambusa
- inventari finali
- suggerimenti reintegro

### Fase 8 — Analytics
- metriche club
- performance PR
- consumo prodotti
- andamento serate

### Fase 9 — Admin Tavò completo
- affiliazioni
- club
- utenti
- richieste piantina
- editor admin piantine

---

## 34. Conclusione

Tavò V1, secondo questa specifica, non è un semplice pannello admin ma un sistema composto da:
- piattaforma multi-tenant
- console gestionale club
- interfacce operative role-based
- sistema eventi/serate strutturato
- sistema piantine e tavoli live
- modulo PR con performance
- modulo magazzino con OCR, distribuzione e inventari
- console admin piattaforma Tavò

La cosa più importante è questa:
**le decisioni qui dentro vanno considerate vincolanti finché non vengono sostituite esplicitamente.**

---

## 35. Aggiornamento sprint 2026-05-15 (Step 14)

Questa sezione riassume le modifiche strutturali introdotte nello sprint del 2026-05-15. Fa fede su quanto specificato sopra dove c'è discordanza. (Il vecchio `docs/IMPLEMENTATION_ROADMAP.md` citato qui è stato rimosso; i report storici che lo referenziano sono archiviati in `docs/legacy/club/`.)

### 35.1 Nominazione moduli — Cambusa → Ordini
Il modulo storicamente chiamato **Cambusa** è stato rinominato in **Ordini** in tutta la UI e nella documentazione strategica. La voce di sidebar del club, i titoli pagina, i ruoli operativi visualizzati, e i riferimenti nei termini/prezzi mostrano ora "Ordini". I path tecnici interni (`/app/club/[slug]/cambusa/*`, namespace `src/lib/cambusa/*`, funzione `IconCambusa`) restano invariati: non sono visibili all'utente finale.

### 35.2 Regola — 1 sola serata per club per giorno
Vedi §8.6.1. Vincolo enforced lato service con error code `EVENT_DAY_TAKEN`. Configurabile tramite flag `EVENT_RULES.oneEventPerDayPerTenant` per consentire scenari futuri (aperitivi+serate, multi-day, after-party).

### 35.3 Dashboard club — KPI + calendario
La dashboard `/app/club/[clubSlug]/page.tsx` mostra ora:
- 4 KPI gestionali live: **Serate aperte**, **Serate programmate** (tutti gli scheduled), **Iscrizioni da approvare** (pr_list_entries pending), **Staff** (membri non-customer non-revoked).
- **Calendario mensile** delle serate: vista lun-dom 7×6, navigazione mese, chip per ogni serata con **nome + format** (fallback "Nessun Format" quando `format_id` è null). Click: 1 evento → apre dettaglio serata; 2+ → pannello giorno con lista; 0 → no-op.
- Auto-refresh 30s con visibility API (pausa in background).

### 35.4 Customer Area `/app/personal` — dashboard verticale
Pattern shell coerente con `/app/club/[clubSlug]`: header sticky con campanella + avatar, sidebar fissa con grid (nav + Esci in fondo), main scrollabile. Voci sidebar: **Panoramica** + **Liste** + **Esci**.

Sotto "Liste" l'utente può:
- Vedere le proprie iscrizioni alle liste PR di altri club (raggruppate per pr_list_id, con stato Richiesto/Confermata/Rifiutata/...).
- Cliccare **"+ Unisciti ad una lista"** → cercare discoteche affiliate (per nome/città) → vedere le liste pubbliche dei prossimi eventi del club → iscriversi con un click.
- L'iscrizione crea un `pr_list_entries` con `status='REQUESTED'`, in attesa di approvazione PR/staff del club.

### 35.5 Notifiche — centro unificato
**Campanella nell'header** `/app/*` (escluso admin/club/personal che hanno header dedicati con la propria campanella):
- Dot amber quando ci sono unread, polling 30s.
- Dropdown 380px con ultime 8 notifiche + "Segna tutte come lette" + link "Vedi tutte".
- Click su una notifica → `/app/notifiche` (centro completo).

**Distinzione lessicale**:
- **Notifiche** (`/app/notifiche`): inbox completa con filtri Cerca + Stato (3 icone: tutte/non letti/letti) + Data (singola).
- **Preferenze notifiche** (`/app/account/notifiche`): impostazioni dei canali (email/push). Voce dedicata nella sidebar account.

### 35.6 Aree autenticate — palette warm-dark + amber
Tutte le aree autenticate (admin, customer area, area locale) aderiscono ora alla palette v2 warm-dark + amber. Rimossi gradient blu residui in `.dashboardCard`, `.adminHeader`, `.clubToast`, `.inbox`, `.inboxHeader`, `.filterBar`, `.tableFrame`, badge status "scheduled". Tutti i bottoni nell'area autenticata seguono il pattern outline soft + accent (background tint 10%, border 35%, color amber 92%) — niente gradient pieni con box-shadow glow. Vedi `feedback_buttons_style.md` per il pattern.

### 35.7 Sezioni Area Locale — pulizia testi e UX
- **Tavoli**: header essenziale con sub-line dinamica `Serata programmata · NomeSerata` o `Serata aperta · NomeSerata`, niente paragrafi descrittivi.
- **Sedi**: titolo `Sedi` (era "Sedi e piantine"), descrizione lunga rimossa, nessuna gestione piantine in questa pagina.
- **Piantine**: pagina con bottone **"+ Richiedi piantina"** che apre modale (form `locationId` + `noteFromUser` → `POST /api/club/[clubSlug]/floorplan-requests`). Voce dedicata "Richiesta piantina" rimossa dalla sidebar. Pagina `/layout-request` deprecata (redirect).
- **Serate**: empty state `Elenco vuoto → Nessuna serata`, rimosse hint "Usa «Crea serata»...".

### 35.8 Email transazionali — copertura completa flow affiliazione
- Conferma "noreply" al richiedente immediatamente dopo submit di richiesta affiliazione.
- Email di approvazione inviata automaticamente quando admin approva (era definita ma non collegata).
- Helper `resolveRecipient` centrale: in `NODE_ENV !== "production"`, se `EMAIL_DEV_OVERRIDE_TO` è settata, tutte le mail vengono dirottate a quell'indirizzo (per superare il blocco Resend "testing mode"). Variabile documentata in `.env.example`.

### 35.9 Rifinitura dettaglio serata e UX sezioni club (Step 14.K–14.L)
- **Dettaglio serata** `/app/club/[clubSlug]/serate/[eventId]`: rimossi paragrafi descrittivi sulla piantina; banner capability snellito con bottone "Richiedi piantina" (`pageCta` outline soft amber) che porta a `/piantine`; spacing aggiunto tra header serata e card piantina; **card prenotazione** non si muove più al hover (rimosso `translateY(-1px)`); **form Pagamento per pax** allineato in larghezza al form Modifica prenotazione (`min(40rem, 100%)`).
- **Spacing globale** in Area Locale: distanza tra titolo pagina e prima sezione ridotta da ~48px a ~24px (`.dashHead` margin-bottom 16px, `.sectionStack` margin-top 8px).
- **Tavoli**: header con bottone "+ Nuovo tavolo" toggle, form inline collassabile, tabella tavoli in card warm-dark con header dashboard-style, empty state semplificato.
- **Sedi**: bottoni della sezione Zone (Rinomina/Elimina/Aggiungi/Salva/Annulla) e form Nuova sede tutti allineati al pattern Tavò (`pageCta` outline amber soft, `btnGhost` per secondary); form con `autoFocus`.
- **Piantine**: lista riscritta come grid card responsive, empty states snelliti, bottone "Apri" stile `pageCta` (era "Vedi piantina" con `btn primary small`).

### 35.10 Admin "Piantine" unificato + sidebar fissa + email piantina + editor Figma-style (Step 14.M)
- **Email transazionali piantina**: aggiunte 3 funzioni in `src/lib/mailer.ts` (`sendFloorplanRequestReceivedEmail` per submit, `sendFloorplanRequestApprovedEmail` per approvazione admin, `sendFloorplanRequestRejectedEmail` per rifiuto). Invocazione fire-and-forget in `floorplan-requests.service.ts → createRequestForTenant` e `api/admin/floorplan-requests/[id]/route.ts PATCH`. Pattern coerente con email affiliazione: passano per `resolveRecipient`, dev override via `EMAIL_DEV_OVERRIDE_TO`.
- **Voce sidebar admin** "Piantine" unica (era "Richieste piantina" + "Assegnazioni layout"). Path `/app/admin/piantine` con 3 tab orizzontali stile Vercel: **Piantine create** (libreria globale, default), **Assegnazioni**, **Richieste**. Tab via query param `?tab=libreria|assegnazioni|richieste`. Pagine vecchie ridotte a `redirect()` per backward compat. Rename UI "Layout → Piantina" (path tecnici e tabelle DB invariati).
- **"Esamina richiesta"** in tab Richieste apre ora un **modale** invece del form inline. Stato richieste in italiano (`In attesa` / `Approvata` / `Rifiutata`). Colonna "Sede" rimossa dalla tabella.
- **Sidebar admin ancorata**: stesso pattern di `/app/personal` e `/app/club` (`.adminShell` `height: 100vh; overflow: hidden`, scroll solo nel `.main`). La sidebar resta visibile mentre si scrolla nei contenuti.
- **Floorplan editor `/app/admin/floorplan-editor`** ridisegnato Figma-style:
  - Page wrapper svuotato di titoli/descrizioni; canvas full-bleed.
  - Top bar minimal: back icon + input "Nome piantina" inline + badge stato + bottone Salva.
  - Campi avanzati Canvas W/H spostati in `<details>` collapsibile fluttuante.
  - Inspector ripulito (rimossi titoli ridondanti, sezione Canvas W/H readonly, badge background).
  - Hint poligono lungo → pill compatta "Poligono attivo" con tooltip.
  - CSS rewrite completo del `FloorPlanTemplateEditor.module.css`: tutti i blu pre-palette v2 sostituiti con warm-dark + amber.

### 35.11 Regola business — una sede = una piantina (Step 14.N)

- Una `locations` row del club può avere **una sola piantina attiva** alla volta. Vincolo enforced sia lato UI (bottone "Assegna" disabled se la sede ha già una piantina, con tooltip) sia lato service (`requestAssign` blocca con errore se forzato).
- Per cambiare la piantina di una sede, l'admin deve prima rimuovere quella esistente dalla tabella "Piantine assegnate" (bottone Rimuovi per riga). Poi può assegnare la nuova.
- Stati di una sede in `admin-floorplan-assignment.service.ts`:
  - `assigned` — esiste `floorplan_assignments` row attiva (`is_active=1`) che punta al floorplan visibile dal club.
  - `legacy` — non c'è `floorplan_assignments` ma c'è un `floorplans` row residuo, creato via vecchio flusso "richiesta cliente → admin approva → assegna piantina". Lato club resta visibile finché non viene rimosso. Mostrato in UI con badge `LEGACY` per distinguerlo.
  - `not_assigned` — nessuna piantina su quella sede.

### 35.12 Atomicità approvazione richiesta piantina (Step 14.N)

- L'approvazione di una richiesta piantina con assegnazione contestuale (`PATCH /api/admin/floorplan-requests/[id]` con `status='APPROVED'` + `assignedTemplateId`) deve essere **atomic**: o tutto succede (INSERT floorplan + INSERT objects + UPDATE request) o niente (rollback).
- Implementazione: `sqliteDb.transaction(...)` con SQL raw per evitare residui orfani in caso di errore. Le validazioni async (lookup template/layout/location, parse `documentJson`, conversione objects) restano fuori dalla transazione (better-sqlite3 transactions sono sync).
- FK `floorplan_requests.assigned_template_id → floorplan_templates.id`: per i layout del binario nuovo (`global_floorplan_layouts`) la colonna deve restare `NULL` (l'id del layout NON è un template id). La verità di "cosa è stato creato" è `floorplan_requests.created_floorplan_id`.

### 35.13 Rimozione piantina assegnata — gestione FK (Step 14.N)

- Quando l'admin rimuove la piantina da una sede (`DELETE /api/admin/floorplan-assignments`), il service `unassignLayoutFromLocation` deve:
  1. Eseguire lo `unassignAndRemoveSnapshot` standard (disattiva `floorplan_assignments` row, mette `is_active=0` sui floorplan attivi).
  2. Pulizia esplicita (in transazione) per ogni `floorplans` row residua della sede (anche `is_active=0`):
     - `UPDATE venue_tables SET floorplan_id = NULL, floorplan_object_id = NULL` per le righe che la referenziano.
     - **`UPDATE floorplan_requests SET created_floorplan_id = NULL`** per le righe che la referenziano (la FK su `floorplans.id` blocca altrimenti il DELETE con `SQLITE_CONSTRAINT_FOREIGNKEY`).
     - `DELETE FROM floorplan_objects WHERE floorplan_id = ?`.
     - `DELETE FROM floorplans WHERE id = ?`.
- 3 FK conosciute verso `floorplans.id`: `floorplan_objects.floorplan_id`, `venue_tables.floorplan_id`, `floorplan_requests.created_floorplan_id`. Tutte e 3 devono essere gestite prima del DELETE (no cascade declared).

### 35.14 Listing piantine lato club — filtro is_active (Step 14.N)

- L'endpoint `GET /api/club/[clubSlug]/floorplans` filtra `fp.isActive` quando lista le piantine del club. Le piantine "soft-deleted" (`is_active=0`) — tipicamente residui di unassign — non devono apparire all'utente finale del club.
- Coerentemente, anche il viewer `/app/club/[slug]/piantine/[id]` non dovrebbe essere accessibile per piantine `is_active=0`. Caso edge: bookmark a una piantina poi rimossa → la pagina 404 (la query `getByIdAndTenantId` ritorna comunque la row, è il listing nuovo a non includerla; per coerenza piena un futuro fix può aggiungere il check `isActive` anche al server component del viewer).

### 35.15 Tab nav UI pattern — admin Piantine e club Ordini (Step 14.N)

- I tab orizzontali con underline amber sotto il tab attivo usano un **pseudo-elemento `::after`** posizionato in assoluto, NON un `border-bottom`. Questo evita problemi di cascade e overflow clip (es. `overflow-x: auto` sul container).
- Pattern condiviso fra admin (`adminTab` / `adminTabActive` in `admin.module.css`) e club (`clubTab` / `clubTabActive` in `club.module.css`). Stesse misure (`height: 2px`, `bottom: -1px`, `background: var(--accent)` su active).
- Per tab basati su `?query=...` (es. `/admin/piantine?tab=assegnazioni`), la nav deve essere un **client component** che usa `useSearchParams()` per la classe active. Il render server-side con `searchParams` come prop non sempre rerendera al click di un `<Link>`, lasciando l'underline stale. Esempio: `src/app/app/admin/piantine/PiantineTabsNav.tsx`.

Questo serve a evitare che, a ogni nuova implementazione, si torni a discutere da zero cose già chiarite.

