# Tavo System — Roadmap di trasformazione in piattaforma modulare

**Versione:** 1.0.1
**Data:** 14 settembre 2026
**Owner:** Omar (founder, product owner e sviluppatore), con assistenza AI (Claude Code)
**Baseline del codice analizzato:** branch `main`, commit `b06060a` (13 settembre 2026)

**Scopo.** Questo documento descrive come trasformare l'attuale gestionale per discoteche (TavoV2, di fatto il verticale Club) nella piattaforma modulare Tavo System, composta da un Core comune, tre verticali commerciali (Club, Restaurant, Hotel) e un layer AI governato da un AI Gateway.
Definisce la sequenza delle fasi da TS-0 a TS-10, le epiche e i task concreti sul codice reale, i criteri di accettazione verificabili con comandi e le date indicative a partire da settembre 2026.
La strategia adottata è "value-first con fondamenta non rinviabili": il Club resta sempre rilasciabile e comincia a generare ricavi il prima possibile, mentre sicurezza, entitlement, AI Gateway, PostgreSQL e confini modulari vengono costruiti nell'ordine tecnico corretto.

## Tabella di avanzamento

| Fase | Nome | Stato | % | Inizio | Fine prevista | Note |
|---|---|---|---|---|---|---|
| TS-0 | Messa in sicurezza, rete di test, fonte di verità | In corso | 95% | 14/09/2026 | 02/10/2026 | TS-0.1..TS-0.4 completate e mergiate su main (PR #1, #5, #3, #4) il 17/09/2026; tag `club-v1.12.1` e hotfix rilasciato sull'istanza demo locale con revoca di tutte le sessioni; CI attiva e verde. Branch protection BLOCCATA dal piano GitHub Free su repo privato: serve GitHub Pro (~4$/mese) o repo pubblico — decisione di Omar. Resta anche la LOI del pilota (entro 02/10/2026) |
| TS-1 | Core minimo nel monolite: entitlement, stato tenant, gateway in-process, confini | Completata | 100% | 18/09/2026 | 30/10/2026 | Chiusa il 28/09/2026, un mese in anticipo: TS-1.1 e TS-1.2 mergiate (88/89 route sul wrapper, matrice 850 test, p95 −3,9 ms), TS-1.3 su branch `ts-1.3/confini-moduli` (PR in revisione): confini in error, server-only su 85 file, inversioni components→app risolte. Tag `club-v1.13.0` al merge |
| TS-2 | AI Gateway v0 e Club pronto per il pilota | In corso | 95% | 28/09/2026 | 02/12/2026 | TS-2.1, TS-2.2 e TS-2.3 mergiate (PR #11, #12, #13). TS-2.4 completata il 29/09/2026 su branch `ts-2.4/magazzino-intelligente` (PR #14), due mesi in anticipo, con le priorità del triage pilota: standard per zona, distinte di prelievo con spunta idempotente, inventario conta rapida (obiettivo 15 min, PC+telefono), proposte d'ordine per fornitore su 3 orizzonti con testo e PDF brandizzati, par-adjust via gateway. Tag `club-v1.14.0` al merge. Unico aperto di TS-2: eval OCR ≥85% in attesa dei 30 DDT del pilota |
| TS-3 | PostgreSQL: data access async, schema pg con campi standard, ETL | Non iniziata | 0% | 23/11/2026 | 22/01/2027 | 7 settimane di lavoro effettivo; pausa natalizia 21/12/2026–01/01/2027; freeze delle feature Club |
| TS-4 | Cloud UE e go-live pilota Tavo x Club | Non iniziata | 0% | 25/01/2027 | 19/02/2027 | Milestone M1: prima serata reale del pilota il 27/02/2027 |
| TS-5 | Pilota in esercizio: ricavi, RLS, permessi, worker | Non iniziata | 0% | 22/02/2027 | 09/04/2027 | Milestone M2: pilota pagante e almeno 2 club attivi; gate LOI Restaurant e gate di misura "3 club attivi" (o deroga registrata) prima di TS-6 |
| TS-6 | Fondamenta multi-verticale | Non iniziata | 0% | 12/04/2027 | 28/05/2027 | Parte solo con la LOI del design partner Restaurant firmata |
| TS-7 | Tavo x Restaurant MVP | Non iniziata | 0% | 31/05/2027 | 03/09/2027 | Sviluppo 31/05–30/07; pausa estiva 02/08–20/08; pilota dal 23/08; M3 il 03/09/2027 |
| TS-8 | Tavo x Hotel MVP (resort-first) | Non iniziata | 0% | 06/09/2027 | 26/11/2027 | Milestone M4: pilota resort con 3 moduli attivo entro il 17/12/2027 |
| TS-9 | Client nativi, integrazioni estese, AI locale | Non iniziata | 0% | 29/11/2027 | 17/03/2028 | Pausa 20/12–31/12/2027; TS-9.1 e TS-9.2 anticipabili dal 12/04/2027 con un secondo dev |
| TS-10 | Scala: servizi separati (Fase 2) ed enterprise (Fase 3) | Non iniziata | 0% | 20/03/2028 | 09/06/2028 | Solo su trigger misurati; Fase 3 dal secondo semestre 2028 su contratto |

Stati ammessi: *Non iniziata*, *In avvio*, *In corso*, *Bloccata*, *Completata*, *Rinviata*. Le regole di aggiornamento sono descritte nel §0.3.

## Indice

- [0. Come usare questo documento](#0-come-usare-questo-documento)
- [1. Visione e architettura target](#1-visione-e-architettura-target)
- [2. Principi e regole non negoziabili](#2-principi-e-regole-non-negoziabili)
- [3. Stato attuale vs target](#3-stato-attuale-vs-target)
- [4. Strategia di migrazione](#4-strategia-di-migrazione)
- [5. Fasi](#5-fasi)
- [6. Grafo delle dipendenze, milestone e calendario](#6-grafo-delle-dipendenze-milestone-e-calendario)
- [7. Integrazione con la Roadmap Master esistente](#7-integrazione-con-la-roadmap-master-esistente)
- [8. Decisioni aperte](#8-decisioni-aperte)
- [9. Definition of Done di piattaforma](#9-definition-of-done-di-piattaforma)
- [10. Rischi principali e mitigazioni](#10-rischi-principali-e-mitigazioni)
- [Appendice A — Mappatura tabelle attuali → area e nome target](#appendice-a--mappatura-tabelle-attuali--area-e-nome-target)
- [Appendice B — Mappatura cartelle e file attuali → struttura target](#appendice-b--mappatura-cartelle-e-file-attuali--struttura-target)

---

## 0. Come usare questo documento

### 0.1 Rapporto con `Tavo_Roadmap_Master.md`

`Tavo_Roadmap_Master.md` (v1.12 del 5 luglio 2026, con il gemello `.docx`) si dichiara oggi "fonte di verità unica" sullo stato del prodotto. È stata scritta per un prodotto solo nightlife, con fasi F0–F12, stime pensate per 2-3 sviluppatori più designer e QA, e alcune decisioni che contraddicono l'architettura Tavo System: tenant di tipo `club`/`personal`, piani rimandati a fine sviluppo, SQLite fino al primo pilota, modello a "tre mondi", Clienti fuori dalla V1, OCR che chiama Anthropic senza gateway. È inoltre indietro rispetto al repository: la migrazione `drizzle/0065_floorplan_multiroom.sql` non è registrata e alcuni numeri (migrazioni, repository, file con SQL raw) non corrispondono più al codice.

Il rapporto tra i due documenti è il seguente:

1. **Fino al completamento di TS-0.4** la Roadmap Master resta il riferimento per il dettaglio funzionale storico dei moduli Club (tabelle del suo §6), mentre questo documento prevale su tutto ciò che riguarda architettura, sequenza di lavoro, priorità e decisioni tecniche. In caso di conflitto vale questo documento, e il conflitto va annotato nel §7.2.
2. **In TS-0.4** la Roadmap Master v1.12, il suo `.docx` e `Tavo_funzionamento_completo_a_z.md` vengono congelati e spostati in `docs/legacy/club/` con una nota di supersessione. Questo file viene spostato in `docs/TAVO_SYSTEM_ROADMAP.md` e diventa l'unica fonte di verità. `docs/TAVO_SYSTEM_SPEC.md` viene marcata come specifica del verticale Club, e le decisioni superate vengono elencate in `docs/adr/ADR-001-tavo-system.md`.
3. **Nessun lavoro residuo della Roadmap Master va perso.** Ogni voce aperta (F1 residui, F2, F4, F5, F6, F8, F9, F10, F11, F12, decisioni §8.3 e §8.4, voci della colonna "Cosa manca" della tabella dei moduli nel suo §3.1) è rimappata su un'epica TS o sul backlog con triage di TS-5.1 nel §7.1. I principi architetturali della Master che restano validi (separazione front-end/logica, envelope API, concorrenza ottimistica, idempotenza, Definition of Done) sono recepiti nei §2 e §9.

Questo documento, nella sua versione in root, non modifica la Roadmap Master: la sostituzione avviene solo con le PR di TS-0.4.

### 0.2 Struttura del documento

- I §1–§4 spiegano **dove si vuole arrivare** (architettura target), **con quali regole** (guardrail verificabili), **da dove si parte** (gap analysis sul codice reale) e **perché la sequenza è questa**.
- Il §5 è il piano operativo: per ogni fase riporta obiettivo, prerequisiti, epiche con task concreti su file, tabelle e route reali, migrazioni del database, deliverable, criteri di accettazione verificabili con comandi, rischi con mitigazioni e stima.
- I §6–§10 contengono dipendenze e calendario, integrazione con la Roadmap Master, decisioni aperte con scadenza, Definition of Done di piattaforma e registro dei rischi.
- Le appendici A e B mappano tabelle e file attuali sulla struttura target e indicano in quale fase avviene lo spostamento.

### 0.3 Come si aggiorna lo stato

- **Chi aggiorna.** L'owner della roadmap (oggi Omar) aggiorna la tabella di avanzamento; Claude Code può proporre l'aggiornamento nella PR che chiude un'epica, ma la modifica va approvata come qualsiasi altra PR.
- **Quando.** La riga di una fase si aggiorna alla chiusura di ogni epica e a fine fase, non a ogni PR. Una fase passa a *Completata* solo quando tutti i criteri di accettazione delle sue epiche sono verificati e il tag di rilascio indicato (per esempio `club-v1.13.0`) è stato creato. I tag seguono una numerazione semver monotona per verticale (`club-vX.Y.Z`, `restaurant-vX.Y.Z`, `hotel-vX.Y.Z`): una versione successiva non può mai essere minore di una già rilasciata.
- **Come si calcola la percentuale.** La percentuale di una fase è il rapporto tra i task completati e i task totali delle sue epiche, arrotondato al 5%. Un task è completato quando è mergiato su `main` con CI verde; un'epica è completata quando, oltre ai task, sono verificati i suoi criteri di accettazione e l'esito dei comandi è riportato nella descrizione della PR di chiusura.
- **Date.** La colonna "Fine prevista" si modifica solo aggiungendo nella colonna "Note" la causa dello slittamento. Le date originali restano come baseline nel §6.4, così è sempre possibile confrontare piano e realtà.
- **Tracciabilità.** Ogni PR e ogni commit citano l'ID dell'epica (`TS-n.m`) nel titolo. Le decisioni chiuse del §8 vengono trasformate in ADR in `docs/adr/` e la riga della decisione viene aggiornata con il link all'ADR. Nuovi rischi emersi si aggiungono al §10.
- **Formato.** L'unica sorgente è questo file Markdown versionato in git. Il `.docx` si genera solo su richiesta per la condivisione esterna; non esiste più l'obbligo di tenere allineati due file gemelli.
- **Revisione a fine fase.** A ogni chiusura di fase si rilegge il §6 (calendario), il §8 (decisioni in scadenza) e il §10 (rischi), e si incrementa la versione del documento (1.1, 1.2, …) annotandolo nel registro modifiche in fondo.

### 0.4 Convenzioni

- `TS-n` identifica una fase, `TS-n.m` un'epica. Gli ID e i nomi di fasi ed epiche sono stabili e non vanno rinumerati: se un'epica viene abbandonata si marca come *Rinviata* o *Annullata*.
- I percorsi sono relativi alla root del repository. I numeri di riga (per esempio `src/middleware.ts:25`) si riferiscono al commit di baseline `b06060a` e possono spostarsi nel tempo: servono a ritrovare il punto, non come riferimento contrattuale.
- I file o le tabelle indicati come **(nuovo)** non esistono ancora e verranno creati dall'epica indicata.
- Gli script citati nei criteri sono quelli definiti in `package.json`: `pnpm typecheck`, `pnpm lint`, `pnpm test:integration`, `pnpm test:e2e`, `pnpm build`, `pnpm db:migrate`, `pnpm db:verify`, `pnpm db:backup`. I controlli testuali si esprimono con `git grep`. In Git Bash su Windows gli argomenti che iniziano con `/` vengono convertiti in percorsi Windows dal livello MSYS, quindi per esempio `git grep -o "/api/club/" -- src` restituisce 0 righe invece di 289: i controlli si eseguono sempre con `MSYS_NO_PATHCONV=1` (per esempio `MSYS_NO_PATHCONV=1 git grep -n "/app/club/" -- src`), variabile che in CI su Linux non ha alcun effetto.
- Effort: **S** fino a 2 giorni, **M** da 3 a 7 giorni, **L** da 2 a 4 settimane, **XL** oltre un mese. Le stime in settimane sono calcolate per 1 sviluppatore con assistenza AI, salvo dove indicato.

---

## 1. Visione e architettura target

Questa sezione riassume in modo fedele lo schema architetturale "TAVO SYSTEM" fornito come riferimento (nove sezioni). Alcune etichette piccole dell'immagine originale erano poco leggibili; dove il significato è incerto viene indicato esplicitamente.

**Principio guida.** Non si costruiscono tre software separati. Si costruisce una piattaforma unica, Tavo System, con un Core comune e verticali commerciali (Club, Restaurant, Hotel). Il Core evita doppio sviluppo, doppia manutenzione e costi duplicati.

**Formula finale.** `TAVO SYSTEM (piattaforma madre) = TAVO CORE (servizi comuni) + TAVO x CLUB + TAVO x RESTAURANT + TAVO x HOTEL (verticali commerciali) + TAVO AI (AI Gateway, locale + esterna)`.

**Direzione di prodotto.** Non più "Tavo è un gestionale per discoteche", ma "Tavo è una piattaforma per locali e hospitality con verticali commerciali".

### 1.1 Struttura del prodotto (sezione 1 dello schema)

Tavo System è la piattaforma madre. I verticali condividono Core, API, dati, AI e infrastruttura, e ciascuno contiene soltanto la logica specifica del proprio settore.

| Livello | Contenuto |
|---|---|
| **Tavo System** | Piattaforma madre: identità, contratto commerciale, infrastruttura, rilascio. |
| **Tavo Core** (condiviso da tutti i verticali) | Auth, aziende e tenant, ruoli e permessi, pagamenti, CRM, notifiche, file e documenti, AI Gateway, analytics, integrazioni esterne. |
| **Tavo x Club** (discoteche) | Tavoli, eventi, liste PR, biglietti, staff, ingressi, prevendite. |
| **Tavo x Restaurant** (ristoranti) | Tavoli sala, prenotazioni, menu, ordini, cucina, magazzino food, delivery e take away. |
| **Tavo x Hotel** (hotel) | Camere, prenotazioni, check-in e check-out, housekeeping, room service, minibar (etichetta poco leggibile nell'originale), servizi ospiti. |

### 1.2 Disegno generale del sistema (sezione 2 dello schema)

Il flusso tecnico va dall'alto verso il basso: i client parlano solo con l'API Gateway, il gateway applica i controlli trasversali, i servizi Core e i servizi verticali implementano la logica, il data layer conserva i dati, e ogni chiamata a un modello AI passa esclusivamente dall'AI Gateway del Core.

```mermaid
flowchart TB
  C["Frontend / Client<br/>Web App Admin · App Mobile Staff · App Clienti · Desktop App"]
  G["API Gateway<br/>Auth · Tenant Check · Rate Limit · Logging · Permissions · Webhooks"]
  CORE["Tavo Core Services<br/>Auth · Tenant · Ruoli · Billing · Notifiche · File · Audit · Analytics · AI Gateway"]
  VC["Club Services<br/>tavoli · eventi · PR · biglietti · clienti · prenotazioni"]
  VR["Restaurant Services<br/>tavoli sala · prenotazioni · menu · ordini cucina · magazzino food · delivery"]
  VH["Hotel Services<br/>camere · booking · check-in/out · housekeeping · servizi ospiti · minibar"]
  D["Data Layer<br/>Platform DB · Vertical DB · Analytics DB · Vector DB · Audit Log DB · Object Storage · Redis/Cache · Queue · Backup"]
  AI["Modelli AI<br/>AI locale su GPU nostre · GPT · Claude"]
  C --> G --> CORE
  CORE --> VC & VR & VH
  CORE --> D
  VC & VR & VH --> D
  CORE -- "solo tramite AI Gateway" --> AI
```

### 1.3 Divisione del database (sezione 3 dello schema)

Regola: **"Partenza: separazione logica. Crescita: separazione fisica. Evitare 20 database subito."**

**Versione v1.** Un unico database PostgreSQL in produzione, separato logicamente per area:

| Area | Tabelle di esempio nello schema |
|---|---|
| platform | `platform_users`, `tenants`, `user_tenants`, `roles`, `subscriptions`, `payments`, `audit_logs` |
| club | `club_events`, `club_tables`, `club_pr_lists`, `club_tickets` |
| restaurant | `restaurant_tables`, `restaurant_reservations`, `restaurant_orders`, `restaurant_menu_items` |
| hotel | `hotel_rooms`, `hotel_bookings`, `hotel_housekeeping`, `hotel_guest_services` |

**Campi standard obbligatori su ogni tabella importante:** `id`, `tenant_id`, `created_at`, `updated_at`, `created_by`, `updated_by`, `deleted_at`. Il `tenant_id` rappresenta il contesto cliente multi-tenant.

**Evoluzione fisica.** Platform DB (utenti, tenant, abbonamenti) → DB verticali (Club DB, Restaurant DB, Hotel DB) → Analytics DB (report, KPI, BI), Vector DB (memoria AI e RAG), Object Storage (immagini, PDF, file, backup).

| Componente | Contenuto | Quando separarlo |
|---|---|---|
| Platform DB | utenti, tenant, ruoli, abbonamenti, pagamenti | Subito, anche solo logicamente |
| DB verticali | tavoli, eventi, camere, prenotazioni, ordini | In v1 separazione logica; fisica solo se serve |
| Analytics DB | statistiche, report, incassi, KPI | Più avanti |
| Audit Log DB | log modifiche, accessi, azioni utenti | Prima tabella separata, poi DB |
| Vector DB | documenti AI, memoria, conoscenza, RAG | Quando serve AI avanzata |
| Object Storage | immagini, PDF, file, backup | Subito |
| Cache/Redis | sessioni, cache, code veloci | Quando servono performance |
| Queue | job, email, notifiche, AI asincrona | Quando servono job asincroni |

In questa roadmap la separazione logica si realizza con schemi PostgreSQL (`platform`, `core`, `club`, poi `restaurant` e `hotel`) invece che con prefissi nel nome tabella: i confini sono gli stessi, ma gli schemi consentono GRANT e RLS per area ed evolvono naturalmente verso DB fisici separati (vedi decisione "Namespace PG" nel §8).

### 1.4 Cloud, server fisici e AI locale (sezione 4 dello schema)

L'architettura è ibrida:

- **Tavo Cloud:** web app, API, database principale, storage, backup, monitoring, pagamenti, login. Serve per il prodotto SaaS e per l'accesso continuo.
- **Server fisici nostri:** GPU per l'AI locale, LLM open source, RAG privato, backup secondario, elaborazioni pesanti e dati sensibili. Servono per un'AI controllata e per i dati sensibili.
- **AI esterne:** GPT, Claude e altri provider, usati **solo tramite AI Gateway**.

### 1.5 Schema AI (sezione 5 dello schema)

**Regola:** nessun modulo parla direttamente con GPT o Claude. Tutto passa dall'AI Gateway, che si occupa di routing, privacy, costi e log.

| Destinazione | Uso previsto |
|---|---|
| AI locale nostra | Dati sensibili, documenti, report privati, operazioni, RAG privato |
| GPT | Testi generici, social, marketing, assistente rapido |
| Claude | Logica complessa, analisi lunghe, documenti, ragionamento |

**Routing per sensibilità:** dati sensibili operativi (clienti, fatture, incassi) → AI locale o RAG privato; testi generici, copy e bozze non sensibili → GPT o Claude; decisioni importanti → AI più controllo e approvazione umana.

**Processo dell'AI Gateway in 8 passi:** (1) riceve la richiesta; (2) identifica tenant e modulo; (3) controlla permessi e feature AI del tenant; (4) rimuove o anonimizza i dati sensibili se il provider è esterno; (5) sceglie il modello; (6) chiama AI locale, GPT o Claude; (7) salva log e costi; (8) restituisce la risposta.

**Esempi dello schema:** "Fammi il report incassi della serata di ieri" è una richiesta su dati sensibili, quindi va all'AI locale con i dati del DB e produce un report per il manager. "Scrivimi un post Instagram per l'evento anni '90" non è sensibile e può andare a GPT o Claude. "Prevedi quante persone verranno sabato" usa dati storici, meteo, trend ed eventi in un modello previsionale interno; l'AI si limita a spiegare il risultato.

### 1.6 Divisione dei moduli (sezione 6 dello schema)

Il Core è condiviso; i verticali contengono solo la logica specifica del settore.

| Modulo | Capacità |
|---|---|
| **Tavo Core** | Utenti, autenticazione, permessi, SSO (etichetta poco leggibile); tenant, aziende, sedi e locali, gruppi aziendali; ruoli (owner, manager, staff, contabile, cassiere); billing (piani, fatture, abbonamenti, prove gratuite); CRM clienti (tag, storico, consensi privacy); notifiche (email, push, SMS, WhatsApp); file (documenti, immagini, allegati, export); audit log (chi ha fatto cosa e quando); analytics (KPI, report, dashboard base). |
| **Tavo x Club** | Tavoli, prenotazioni, piantina, minimo spesa; eventi, serate, artisti, lineup; liste PR, ingressi, commissioni; biglietti, prevendite, QR code; staff sicurezza, bar, accoglienza; bottiglie, open bar, consumazioni; report serata, incassi, affluenza. |
| **Tavo x Restaurant** | Sala, tavoli, prenotazioni, turni; menu, piatti, allergeni, varianti; ordini, comande, cucina, stato piatti; magazzino food, fornitori, scorte; delivery, takeaway, asporto; recensioni, fidelity, promozioni; costo piatto, margini, food cost. |
| **Tavo x Hotel** | Camere, tipologie, disponibilità, tariffe; booking, check-in, check-out; housekeeping, pulizie, manutenzione; ospiti, documenti, richieste; room service, minibar, servizi extra; channel manager e booking esterni; report occupazione, ADR, RevPAR. |

### 1.7 Multi-tenant, il cuore del sistema (sezione 7 dello schema)

Ogni cliente è un tenant, e un tenant può usare uno o più moduli attivi.

| Tenant di esempio | Moduli attivi |
|---|---|
| Tenant A — Discoteca | Club |
| Tenant B — Gruppo ristorazione | Restaurant (eventualmente anche Club; etichetta poco leggibile) |
| Tenant C — Hotel | Hotel |
| Tenant D — Resort | Hotel + Restaurant + Club per gli eventi |

**Regola commerciale e tecnica:** modulo non venduto = modulo non attivo, cioè API, UI e dati inaccessibili; `tenant_id` su ogni tabella.

Licenze, feature e limiti sono definiti per tenant secondo questa struttura:

```yaml
tenant:
  plan: <codice piano>
  modules: [club, restaurant, hotel]        # moduli attivi
  features_limits:                          # utenti, sedi, staff, prenotazioni, eventi, storage
    users.max: 10
    locations.max: 2
  ai:
    ai_enabled: true
    allowed_models: [gpt_enabled, claude_enabled, local_ai]
    limits: { monthly_budget_cents: 5000 }
```

In TS-1.1 questa struttura diventa concreta con le tabelle `plans`, `plan_modules`, `plan_features`, `tenant_modules`, `tenant_feature_overrides` e con un registro tipizzato di chiavi (`club.floorplan`, `club.ocr_bolle`, `core.analytics.export`, `ai.enabled`, `ai.provider.*`, `users.max`, `locations.max`, `staff.max`, `reservations.monthly_max`, `events.monthly_max`, `storage.max_mb`, `ai.monthly_budget_cents`), che copre tutti i limiti elencati nello schema: utenti, sedi, staff, prenotazioni, eventi e storage.

### 1.8 Struttura backend consigliata (sezione 8 dello schema)

Lo schema propone un monorepo modulare con app separate, pacchetti condivisi e, in futuro, servizi separati:

- `/apps`: `web-admin`, `web-public`, `mobile-app`, `desktop-app`;
- `/packages`: `ui`, `database`, `shared-types`, `validation`, `ai-gateway`, `utils` (più auth e api client, etichette poco leggibili);
- `/modules`: `core`, `club`, `restaurant`, `hotel`, `billing`, `notifications`, `analytics`, `integrations`.

E un'evoluzione in tre fasi:

- **Fase 1 — monolite modulare:** un'unica app backend con Core e moduli ben separati; più veloce e meno costosa.
- **Fase 2 — servizi separati:** si estraggono AI Gateway, notifiche, analytics, billing ecc. quando il carico lo richiede.
- **Fase 3 — infrastruttura enterprise:** cluster, multi-region, repliche, disaster recovery, SLA, monitoring avanzato.

In questa roadmap la Fase 1 si realizza con i moduli in `src/modules/*` dentro l'unica app Next.js (costo minimo, stesso alias `@/*`); `packages/*` e `apps/web-admin`/`apps/web-public` vengono estratti in TS-9.1, quando esiste un secondo consumer reale (l'app mobile). Una cartella `/modules` di primo livello ha senso solo in Fase 2.

La tabella seguente indica dove finisce ciascun nome della sezione 8 dello schema, così nessuna voce resta senza collocazione. I pacchetti che non hanno ancora un secondo consumer restano cartelle interne all'app e diventano pacchetti solo con un ADR (G-23).

| Nome nello schema | Realizzazione in questa roadmap | Epica |
|---|---|---|
| `apps/web-admin`, `apps/web-public` | Stessi nomi | TS-9.1 |
| `apps/mobile-app` | `apps/mobile`, cioè la cartella Expo già esistente, di cui si conserva il nome | TS-9.1, TS-9.2 |
| `apps/desktop-app` | `apps/desktop`, creata solo se l'ADR F10 individua periferiche che la PWA non gestisce | TS-5.5 (ADR), TS-9.3 |
| `packages/shared-types`, `packages/validation`, api client | `packages/shared-types`, `packages/validation`, `packages/api-client`; la gestione dei token bearer sta nell'api client, senza un `packages/auth` separato | TS-9.1 |
| `packages/ui` | `src/ui` in Fase 1; `packages/ui` solo quando `apps/web-admin` e `apps/web-public` condividono davvero i primitivi | TS-6.4, TS-9.1 |
| `packages/database` | `src/db` in Fase 1; `packages/database` quando un servizio separato deve accedere allo stesso schema | TS-3.1, TS-10.1 |
| `packages/ai-gateway` | `src/modules/core/ai` in Fase 1; pacchetto o servizio al momento dell'estrazione | TS-2.1, TS-10.1 |
| `packages/utils` | `src/shared` in Fase 1; pacchetto solo al secondo consumer | TS-6.2, TS-9.1 |
| `/modules/core`, `club`, `restaurant`, `hotel` | `src/modules/core` (da TS-1.1), `src/modules/club` (da TS-1.3, codice esistente in TS-6.2), `src/modules/restaurant` (TS-7), `src/modules/hotel` (TS-8) | TS-1.1..TS-8.1 |
| `/modules/billing`, `notifications`, `analytics`, `integrations` | `src/modules/billing` (TS-5.5), `src/modules/notifications` (TS-5.4, TS-6.2), `src/modules/analytics` (TS-8.3), `src/modules/integrations` (TS-8.4) | TS-5.4..TS-8.4 |

### 1.9 Sintesi strategica (sezione 9 dello schema)

La forma corretta non è un'app ma una piattaforma modulare con verticali commerciali:

- **Tavo System** = piattaforma unica;
- **Core comune** = logiche comuni;
- **Verticali** = Club, Restaurant, Hotel;
- **AI Gateway** = nessun modulo chiama direttamente GPT o Claude;
- **Server locali** = AI privata e dati sensibili;
- **Cloud** = scalabilità e accesso continuo;
- **DB ben diviso** = prima logico, poi fisico.

### 1.10 Dove la roadmap realizza ciascuna parte dello schema

| Parte dello schema | Fasi della roadmap |
|---|---|
| Fase 1 — Monolite modulare | TS-0..TS-9. Un'unica app Next deployabile. Confini ESLint in TS-1.3, codice spostato in `src/modules` in TS-6.2, moduli condivisi in TS-7.1, `packages` e `apps/web-admin`/`web-public` in TS-9.1. PG unico con `pgSchema`: `platform`/`core`/`club` in TS-3.2, `restaurant` in TS-7.2, `hotel` in TS-8.1. |
| Preparazione alla Fase 2 dentro la Fase 1 | Porte già pronte per l'estrazione: provider AI e `ports.ts` (TS-2.1), `StoragePort` (TS-4.2), worker pg-boss con outbox (TS-5.4), `PubSubPort`/`RateLimiterPort` su Redis (TS-6.5), API key e webhook (TS-8.4, TS-9.3). |
| Fase 2 — Servizi separati | TS-10.1 e TS-10.2, attivate da trigger misurati e non prima del 20/03/2028: AI Gateway, notifiche, job, Analytics DB, Audit DB, DB fisici per verticale. |
| Fase 3 — Infrastruttura enterprise | TS-10.3, dal secondo semestre 2028 su contratto: cluster, multi-region, repliche, DR/SLA, monitoring avanzato, SSO, ruoli custom, white-label. |
| Evoluzione dati (sez. 3) | Platform logico: TS-1.1 e TS-3.2. Object Storage: TS-4.2. Audit in tabella unica: TS-5.4. Queue: TS-5.4. Redis: TS-6.5. Vector DB con pgvector: TS-9.4. Analytics DB e separazione fisica: TS-10. |
| Layer AI (sez. 4-5) | Gateway con Anthropic e policy: TS-2. Adapter OpenAI-compatible e task public (post e copy): TS-7.4. AI locale su GPU UE, RAG, task restricted e report incassi della serata su AI locale: TS-9.4. Previsione dell'affluenza: TS-9.4. Estrazione come servizio: TS-10.1. |
| Server fisici nostri (sez. 4) | GPU dedicata a noleggio in UE per l'AI locale e il RAG privato: TS-9.4 (decisione D-14). Backup off-site cifrato su un secondo provider cloud UE: TS-4.3. Server propri in colocation e backup secondario on-premise solo se D-14 li giustifica: TS-10.3. |
| Multi-tenant e licenze (sez. 7) | Entitlement, limiti (utenti, sedi, staff, prenotazioni, eventi; storage applicato in TS-4.2) e stato tenant: TS-1.1. Gateway in-process: TS-1.2. RLS: TS-5.2. Billing: TS-5.5. Routing per tenant e modulo: TS-6.1. Tenant multi-modulo reale: TS-8.5. |
| Moduli Core (sez. 6) | Ruoli e permessi: TS-5.3. Notifiche multicanale e audit: TS-5.4 e TS-9.3. File: TS-4.2. CRM e consensi: TS-6.3. Pagamenti: TS-7.4. Analytics base: TS-8.3. Integrazioni: TS-8.4 e TS-9.3. SSO: TS-10.3. |
| Capacità verticali (sez. 6) | Club: funzioni esistenti, multi-stanza in TS-2.3, ruoli di sicurezza e accoglienza in TS-5.3, il resto nella tabella seguente. Restaurant: TS-7.2–TS-7.4, il resto nella tabella seguente. Hotel: TS-8.1–TS-8.4. |
| Struttura monorepo (sez. 8) | Corrispondenza nome per nome nella tabella del §1.8 e nell'Appendice B.1. |

Le capacità dei verticali elencate nella sezione 6 dello schema che non rientrano negli MVP hanno la collocazione seguente. TS-9.5 è fuori dalle date baseline e la sua posizione nel calendario si decide con D-15 (§8).

| Capacità della sez. 6 | Stato attuale | Collocazione |
|---|---|---|
| Club: artisti e lineup | Assenti | Backlog di TS-5.1 con triage (campi dell'evento); se non anticipati, TS-9.5 |
| Club: commissioni PR | Assenti; esistono liste PR e ingressi | TS-9.5 |
| Club: biglietti, prevendite, QR code (tabella `club_tickets` della sez. 3) | Assenti; esiste solo il QR di check-in delle liste PR | TS-9.5, dopo il ledger `core.payments` di TS-7.4 |
| Club: staff di sicurezza e accoglienza | Solo ruoli generici | Ruoli di modulo `club.security` e `club.host` in TS-5.3 |
| Club: bottiglie, open bar, consumazioni | Consumazioni = ordini esistenti; "bottiglie" solo come categoria libera del prodotto | Pacchetti bottiglia e open bar in TS-9.5 |
| Restaurant: fornitori | Solo `stock_loads.supplier_name` in testo libero | Anagrafica fornitori in TS-9.5 |
| Restaurant: takeaway e asporto | Assenti | Asporto nativo in TS-9.5; piattaforme di delivery esterne in TS-9.3 |
| Restaurant: recensioni, fidelity, promozioni | Assenti | TS-9.5, sul CRM e sui consensi di TS-6.3 |
| Hotel: richieste e servizi ospiti (tabella `hotel_guest_services` della sez. 3) | Verticale non ancora esistente; nella v1.0 del piano solo "richieste degli ospiti" generiche | `hotel.guest_requests` in TS-8.2 |

---

## 2. Principi e regole non negoziabili

Le regole seguenti sono guardrail architetturali. Ognuna è **verificabile**: con un test, una regola di lint, un controllo `git grep` o un passo di CI. Una PR che viola un guardrail già attivo non si mergia, anche se la funzionalità è corretta. La colonna "Attivo da" indica l'epica che rende la regola applicabile e verificabile; prima di quella data la regola vale come indirizzo per il codice nuovo.

Le regole vengono comunicate a Claude Code tramite `CLAUDE.md` e `docs/adr/ADR-001-tavo-system.md` (entrambi creati in TS-0.4), così gli assistenti AI non applicano decisioni legacy della spec V1.

| ID | Regola | Come si verifica | Attivo da |
|---|---|---|---|
| G-01 | **Isolamento tenant da un unico punto.** Ogni route che lavora su dati di un tenant passa da `withTenantRoute`; nessuna route risolve tenant, membership o ruoli a mano. | `git grep -n "tenantsRepo.findBySlug" -- src/app/api/club` non restituisce righe; regola ESLint che impone `withTenantRoute` su ogni `route.ts` sotto `api/club`; `tenant-route-matrix.integration.test.ts` copre tutte le route (401 anonimo, 403 altro tenant, 404 risorsa altrui). | TS-1.2 |
| G-02 | **Modulo non venduto = modulo inaccessibile.** API con 403 `MODULE_NOT_ACTIVE`, UI con pagina "non incluso" e voce di navigazione nascosta, nessun job eseguito per quel modulo. | `entitlements.integration.test.ts`; caso "modulo inattivo" nella matrice delle route; component test della navigazione (TS-6.4). | TS-1.1 (service e layout), TS-1.2 (tutte le API) |
| G-03 | **Tenant sospeso = bloccato.** Un tenant con stato `suspended` riceve 423 `TENANT_SUSPENDED` su tutte le API e una pagina dedicata in UI. | Caso "tenant sospeso" nella matrice delle route. | TS-1.1 (service e layout), TS-1.2 (tutte le API) |
| G-04 | **Il platform admin non è un ruolo di tenant.** L'accesso all'area di piattaforma dipende solo dalla claim `pa`, emessa se l'utente è in `platform_admins` e ricontrollata lato node; non si confronta mai `role === 'admin'`. | `platform-admin-isolation.integration.test.ts`; `git grep -nE "role (===\|!==) ['\"]admin['\"]" -- src` non restituisce righe. | TS-0.1 |
| G-05 | **Sessione fresca ovunque.** La revoca di utenti (`tokens_valid_after`) e dispositivi PIN vale su tutte le API, non solo sulle pagine. | Test: JWT revocato o device revocato → 401 su `/api/club/[slug]/live-tables`. | TS-0.1 |
| G-06 | **AI solo tramite AI Gateway.** Gli SDK AI si importano solo da `src/modules/core/ai/providers/**`; i model ID stanno solo in `config/ai-models.json`. | `git grep -n "@anthropic-ai/sdk" -- src` restituisce solo `anthropic.provider.ts`; regola `no-restricted-imports` in `eslint.config.mjs`. | TS-1.3 (lint, con eccezione temporanea su `src/services/bolla-ocr.service.ts`), TS-2.2 (senza eccezioni) |
| G-07 | **I dati `restricted` non raggiungono mai un provider esterno.** Se il provider locale non è disponibile la funzione fallisce in chiusura (`AI_UNAVAILABLE`), senza fallback esterno. | Policy test con `FakeAiProvider` (TS-2.1, TS-8.3, TS-9.4). | TS-2.1 |
| G-08 | **L'AI suggerisce, una persona decide.** Nessun output AI viene scritto direttamente in tabelle operative: prezzi, allergeni, rettifiche di stock e messaggi ai clienti si applicano solo su azione esplicita, con audit e `ai_request_id`. | Flusso bozza-conferma OCR (TS-2.2); test "traduzione non salvata senza approvazione" (TS-7.4). | TS-2.2 |
| G-09 | **Campi standard sulle tabelle importanti** (`id`, `tenant_id`, `created_at`, `updated_at`, `created_by`, `updated_by`, `deleted_at`), valorizzati dal contesto della richiesta e non a mano. Le tabelle nuove nascono già con questi campi. | `standard-fields.integration.test.ts`; checklist di review dello schema. | TS-1.1 (tabelle nuove), TS-3.2 |
| G-10 | **Nessun accesso diretto al DB fuori da repo e service**, e nessun driver specifico fuori da `src/db`. Le pagine RSC e le route chiamano i service. | `git grep -n "sqliteDb" -- src ":!src/test"` non restituisce righe; lint che vieta `better-sqlite3` e `@/db` fuori dai layer consentiti. | TS-3.1 |
| G-11 | **Confini modulari.** `modules/core` non importa i verticali; `modules/shared` non importa `club`, `restaurant` o `hotel`; `components` e `modules` non importano `src/app`; codice client e `contracts` non importano `@/db`. | `pnpm lint` con regole in error; `scripts/check-import-graph.ts` in CI (core→club = 0). | TS-1.3, TS-6.2 |
| G-12 | **Codice server marcato come tale.** `src/services`, `src/repos` e `src/db/index.ts` importano `server-only`. | `git grep -L "server-only" -- src/services src/repos` non restituisce file; `pnpm build` verde. | TS-1.3 |
| G-13 | **Il backend è la fonte di verità** e il salvataggio è immediato; nessun offline-first sui dati operativi (principio della spec §2.2-2.3, `/api` sempre network-only in `public/sw.js`). | Review; test del service worker sulla regola `/api`. | Già attivo |
| G-14 | **Concorrenza ottimistica** con semantica `applied`/`no_op`/`stale`; su PostgreSQL il lock usa una colonna `version`, non l'uguaglianza di stringa su `updated_at`. | Test esistenti `optimistic-write-*` e `live-table-no-op-*` verdi; `concurrency.integration.test.ts` (TS-3.3). | Già attivo, TS-3.2 |
| G-15 | **Envelope API standard** `{ok, data \| error, requestId}` con `x-request-id` anche in risposta; i messaggi interni dei provider esterni non arrivano mai al client. | La matrice delle route verifica envelope e header; test della route OCR (TS-2.2). | TS-1.2 |
| G-16 | **Idempotenza sulle mutazioni critiche**: ordini, pagamenti, webhook in ingresso, job della coda. | Test `idempotency*` esistenti; webhook Stripe duplicato idempotente (TS-5.5). | Già attivo, esteso in TS-5.4/5.5 |
| G-17 | **Audit da un unico writer.** Tutte le scritture di audit passano da `audit.record()` con contesto automatico. | `git grep -n "insert(auditLog)" -- src ":!src/modules/core/audit"` e `git grep -n "INSERT INTO audit_log" -- src` non restituiscono righe. | TS-5.4 |
| G-18 | **File solo in object storage**, con chiave `tenants/<id>/...` e URL firmati; nessuna scrittura in `public/uploads`. | Regola lint sulle scritture su filesystem; test: immagine del tenant A → 403 per il tenant B. | TS-4.2 |
| G-19 | **Niente I/O lento dentro la request.** Email, push, SMS e AI asincrona passano da outbox e coda. | Test: con SMTP irraggiungibile `POST invites` risponde senza attendere e l'email resta in retry. | TS-5.4 |
| G-20 | **Strangler, mai big-bang.** PR piccole con ID `TS-n.m`; Club sempre rilasciabile; tag `club-vX.Y.Z` monotono a fine fase, anche nelle fasi di altri verticali che modificano codice usato dal Club; cambi di URL solo con redirect 308 (UI) e rewrite (API) coperti da E2E. | CI; `e2e/legacy-urls.spec.ts` (TS-6.1). | TS-0.2 |
| G-21 | **CI verde come gate.** `pnpm typecheck`, `pnpm lint`, `pnpm test:integration` e `pnpm build` a ogni PR; `pnpm test:e2e` a fine epica; branch protection su `main`. | `.github/workflows/ci.yml`; impostazioni del repository GitHub. | TS-0.2 |
| G-22 | **RLS forzata prima del secondo tenant in produzione.** | `rls.integration.test.ts` su Postgres reale; matrice verde con `FORCE ROW LEVEL SECURITY`. | TS-5.2 |
| G-23 | **Si estrae solo al secondo consumer.** Moduli condivisi, pacchetti e servizi separati si creano solo quando esiste un secondo consumer reale o un trigger misurato (p95, costi, carico). | ADR obbligatorio per ogni estrazione, con il consumer o la metrica citati. | Sempre |
| G-24 | **Osservabilità minima.** Log strutturati con `requestId` e `tenantId`; errori tracciati con contesto; `/api/health` per ogni ambiente. | Errore forzato in staging visibile in Sentry con `tenantId` e `requestId` (TS-4.3). | TS-4.3 |

---

## 3. Stato attuale vs target

### 3.1 Il punto di partenza in numeri

| Indicatore (baseline 13/09/2026) | Valore |
|---|---|
| Route API totali / sotto `/api/club/[clubSlug]` | 159 / 75 |
| Pagine `page.tsx` / sotto `/app/club` | 72 / 28 |
| Tabelle DB / con `tenant_id` | 52 (51 in `schema.ts` + `analytics_saved_views` solo in SQL) / 31 |
| Campi standard: `updated_at` / `created_by` in qualche forma / `updated_by` / `deleted_at` | 20/52 · 9/52 · 0/52 · 0/52 |
| File che importano `sqliteDb` / chiamate `.prepare()` / transazioni sincrone | 33 / 183 / 35 in 15 file |
| Route con `requireAuth` senza revoca / con `requireFreshAuth` | 115 / 14 (0 sotto `/api/club`) |
| Occorrenze di `clubSlug` / stringhe `/api/club/` / stringhe `/app/club/` in `src` | 1352 in 189 file / 289 / 96 (di cui 20 in attributi `href`) |
| Array di ruoli scritti a mano / copie di `WRITE_ROLES` | 52 / 25 route + 8 pagine |
| Test integration / unit / component / E2E attivi | 51 / 17 / 1 / 2 (+1 `fixme`) |
| Route club coperte dal test cross-tenant | 8 su 75 |
| Migrazioni SQL / voci nel journal | 67 / 60 (7 orfane) |
| CI, Dockerfile, configurazione hosting | 0 / 0 / 0 |
| File che importano un SDK AI | 1 (`src/services/bolla-ocr.service.ts`) |

I conteggi usati per stimare codemod e refactor sono riproducibili sul commit `b06060a` con i comandi seguenti, eseguiti in Git Bash con `MSYS_NO_PATHCONV=1` (§0.4):

- occorrenze e file con `clubSlug`: `git grep -o clubSlug -- src | wc -l` (1352) e `git grep -l clubSlug -- src | wc -l` (189);
- stringhe di path: `git grep -o "/api/club/" -- src | wc -l` (289) e `git grep -o "/app/club/" -- src | wc -l` (96), di cui `git grep -oE "href=[^>]*/app/club/" -- src | wc -l` (20) in attributi `href`;
- transazioni sincrone: `git grep -o "sqliteDb.transaction" -- src | wc -l` (35) e `git grep -l "sqliteDb.transaction" -- src | wc -l` (15);
- accesso diretto al DB: `git grep -l sqliteDb -- src ":!src/test" | wc -l` (33) e `git grep -o "\.prepare(" -- src ":!src/test" | wc -l` (183);
- route con `requireAuth`: `git grep -l "requireAuth(" -- ":(glob)src/app/**/route.ts" | wc -l` (115);
- route e pagine: `git ls-files ":(glob)src/app/api/**/route.ts" | wc -l` (159) e `git ls-files ":(glob)src/app/**/page.tsx" | wc -l` (72);
- `fetch` scritte a mano nei client component: `for f in $(git grep -lE "^['\"]use client['\"]" -- src); do grep -o "fetch(" "$f"; done | wc -l` (215, in 74 file);
- hard delete: `git grep -nE "\.delete\(|DELETE FROM" -- src/repos src/services | wc -l` (46 corrispondenze, di cui 3 su `Set` in memoria in `floorplan-materialization.service.ts`, quindi circa 43 cancellazioni fisiche).

### 3.2 Falle di sicurezza da chiudere subito

Quattro problemi sono sfruttabili oggi e vengono chiusi in TS-0.1, prima di qualsiasi refactor. Sono stati verificati leggendo il codice, non eseguendo exploit.

1. **Collisione tra ruolo di tenant `admin` e platform admin.** Il login mette nel JWT il ruolo della membership (`src/services/auth.service.ts:281-290, 449-458, 1016-1025`, e l'unlock PIN in `src/services/devices.service.ts:166-172`), `admin` è un ruolo assegnabile nel club (`src/lib/session.ts:70-78`) e l'area di piattaforma controlla solo la stringa (`src/middleware.ts:25`, `src/lib/auth.ts:134-156`). Un admin di club entra quindi in `/app/admin` e `/api/admin`.
2. **Role injection nei join.** `createJoinRequest` non valida `requestedRole` (`src/services/requests.service.ts:78-134`) e l'approvazione non applica `canManageTargetRole` (`:181-187`); inoltre qualunque approver di qualunque tenant può approvare richieste `AFFILIATE_CLUB` (`:538-539`, `src/app/api/staff/requests/[requestId]/approve/route.ts:51-66`).
3. **Bypass della 2FA per il platform admin.** Il ramo `isAdmin` ritorna prima del controllo `totpEnabled` (`src/services/auth.service.ts:202-261`, `941-967`).
4. **Revoca delle sessioni inefficace sulle API club.** Nessuna delle 75 route usa `requireFreshAuth` (`src/lib/auth-guards.ts:53-69`): un JWT revocato o un device PIN revocato resta valido fino a 7-30 giorni. In più le GET finanziarie (`event-revenue`, `event-payments`, `event-analytics`, `warehouse-reports/*`, `tables/summary`) sono leggibili da qualsiasi ruolo, PR compresi.

### 3.3 Tabella dei gap per area

Severità: **bloccante**, **alta**, **media**, **bassa**. Effort secondo il §0.4.

| Area | Target | Stato attuale ed evidenze | Severità | Effort | Fase |
|---|---|---|---|---|---|
| Sicurezza | Platform admin separato dai ruoli di tenant | JWT `role='admin'` condiviso: `src/middleware.ts:25`; `src/lib/auth.ts:136,154`; `src/services/auth.service.ts:287`; `src/lib/session.ts:72` | bloccante | S | TS-0.1 |
| Sicurezza | Onboarding e join con anti-escalation | `requestedRole` libero e AFFILIATE approvabile cross-tenant: `src/services/requests.service.ts:78-134,181-187,538-539`; endpoint orfani `api/staff/requests*`, `api/requests/{join,affiliate}`, `api/clubs/join` | bloccante | S | TS-0.1 |
| Sicurezza | 2FA per gli account privilegiati | Il platform admin salta il TOTP: `src/services/auth.service.ts:202-223` vs `:261` | alta | S | TS-0.1 |
| Sicurezza | Revoca sessione e device su tutte le API | `requireAuth` in 115 route, `requireFreshAuth` in 14: `src/lib/auth-guards.ts:53-69` | alta | M | TS-0.1, TS-1.2 |
| Sicurezza | Dati finanziari solo ai ruoli autorizzati | Nessun controllo di ruolo: `src/app/api/club/[clubSlug]/event-revenue/route.ts:39-56` e simili | alta | S | TS-0.1, TS-5.3 |
| Multi-tenancy | Moduli, piani, feature e limiti per tenant | `tenants.plan` sempre `'default'` e mai letto: `src/db/schema.ts:71-79`, `src/services/requests.service.ts:282`; nessuna tabella di entitlement | bloccante | L | TS-1.1 |
| Multi-tenancy | Stato del tenant applicato (trial, active, past_due, suspended, cancelled) | `status` mai controllato: `src/db/schema.ts:76`, `src/repos/tenants.repo.ts:10-22` | alta | M | TS-1.1 |
| Multi-tenancy | Tenant check centralizzato (API gateway in-process) | Boilerplate ripetuto in 65 route; `resolveClubApprover` (`src/lib/club-route.ts:24-69`) in 9; `withApiErrorHandling` in 3 route su 159 | alta | L | TS-1.2 |
| Multi-tenancy | Ruoli core e di modulo con permessi granulari | 8 costanti in `src/lib/session.ts:24-117`, 52 array letterali, policy separata `src/lib/cambusa/permissions.ts:93-303` usata in 2 route | alta | L | TS-5.3 |
| Multi-tenancy | Routing per tenant indipendente dal verticale | `/app/club/[clubSlug]`, `/api/club/[clubSlug]`, 6 route con `?tenantId=` (`src/app/api/events/route.ts:28` ecc.) | alta | L | TS-6.1 |
| Multi-tenancy | Organizzazioni e `vertical` per sede | Nessuna organizzazione; `locations.kind` testo libero (`src/db/schema.ts:81-99`) | media | M | TS-3.2 |
| Multi-tenancy | Integrità delle membership | Nessun UNIQUE `(tenant_id, user_id)` né CHECK sul ruolo: `drizzle/0000_chunky_catseye.sql:64-75` | media | S | TS-5.3 |
| Multi-tenancy | Nessun tenant `personal`; area clienti su `user_id` | Tenant `personal` creato solo con signup email (`src/services/auth.service.ts:658-710`), non con OAuth (`:894-922`) | media | M | TS-3.2 |
| Data layer | Data access async e indipendente dal driver | 33 file con `sqliteDb`, 35 transazioni sincrone in 15 file, 10 funzioni `*Sync`: `src/db/index.ts:40-41`, `src/services/event-orders.service.ts:451-458` | bloccante | L | TS-3.1 |
| Data layer | Schema riproducibile e DB di test creato dalle migrazioni | Drift (`drizzle/0063_analytics_saved_views.sql`), 7 migrazioni orfane, hack in `src/db/migrate.ts:29-99`, test che clonano `data/sqlite.db` (`src/test/integration/vitest-setup.ts:1-4,39-66`) | bloccante | M | TS-0.2 |
| Data layer | PostgreSQL con separazione logica per area | `drizzle.config.ts:5` dialect sqlite; 51 `sqliteTable` in un file unico | alta | L | TS-3.2 |
| Data layer | Campi standard e soft delete | `updated_by` 0/52, `deleted_at` 0/52, circa 43 hard delete (`src/repos/events.repo.ts:49`, `src/repos/table-reservations.repo.ts:106,207`) | alta | L | TS-3.2, TS-6.3 |
| Data layer | Isolamento in profondità (tenant_id nelle figlie, RLS) | `event_order_items` e `stock_load_items` senza `tenant_id` (`src/db/schema.ts:715-738,836-852`); circa 96 letture by-id senza tenant | alta | L | TS-3.2, TS-5.2 |
| Data layer | Timestamp coerenti e lock robusto | 65 colonne text ISO vs 40 integer epoch; lock su stringa `updated_at` in `src/repos/event-table-live-writes.internal.ts:197-228` | media | M | TS-3.2 |
| Data layer | Migrazione SQLite→PG eseguibile e provata | Nessuno script ETL; stima della Master "1-2 settimane" (`Tavo_Roadmap_Master.md:589,598`) basata su numeri superati ("solo 3 file" con SQL raw, `:580`) | media | M | TS-3.4 |
| Data layer | Schema senza tabelle morte | `table_requests` deprecata, `pending_signups` con repo mai importato; due sistemi di template piantine | media | S | TS-3.2 |
| Core | Object storage per tenant | Immagini in `public/uploads/products` senza tenant: `src/app/api/club/[clubSlug]/products/[productId]/image/route.ts:21-22,100-128`; `logo_asset_id` orfano (`src/db/schema.ts:258`) | alta | M | TS-4.2 |
| Core | Audit da un unico writer con contesto | 22 scritture sparse in 12 file; `src/services/audit-log.service.ts:5-7` solo lettura | media | M | TS-5.4 |
| Core | Notifiche multicanale con outbox | `notifications` senza `tenant_id` (`src/db/schema.ts:1204-1213`); 10 `createTransport` in `src/lib/mailer.ts`; invio SMTP nella request (`src/services/members.service.ts:189`) | alta | L | TS-5.4, TS-9.3 |
| Core | Coda e scheduler | No-show calcolato al caricamento pagina (`src/services/reservations.service.ts:1189-1205`); manutenzione via script manuali | alta | M | TS-5.4 |
| Core | Rate limit e realtime multi-istanza | `Map` in memoria (`src/lib/rate-limit.ts:18`); bus SSE su `globalThis` (`src/lib/serata-sync-bus.ts:14,29-35`) | media | M | TS-6.5 |
| Core | Billing SaaS | Solo testo marketing con prezzi "TBD": `src/app/prezzi/page.tsx:16-58` | alta | L | TS-5.5 |
| Core | Ledger pagamenti riusabile | Cover per-pax in JSON dentro `table_reservations` (`src/db/schema.ts:374-379`, `src/services/reservation-payments.service.ts:1-135`) | media | M | TS-7.4 |
| Core | CRM clienti con consensi | Ospiti come testo libero in 4 tabelle; `users.marketing_opt_in_at` non revocabile (`src/db/schema.ts:34`) | alta | L | TS-6.3 |
| Core | Analytics base riusabile | Tutto calcolato su tabelle club (`src/services/event-analytics.service.ts`) | media | M | TS-8.3 |
| Core | Webhook, API key, integrazioni | Assenti; integrazioni cablate nei service | media | L | TS-8.4, TS-9.3 |
| AI | AI Gateway unico | SDK Anthropic istanziato nel service di dominio: `src/services/bolla-ocr.service.ts:1,172-181,247`; modello hardcoded `:250` | alta | M | TS-2.1 |
| AI | Feature, budget e rate limit AI per tenant; log dei costi | Solo RBAC su `stock-loads/ocr/route.ts:11,59`; `response.usage` mai letto | alta | M | TS-2.1 |
| AI | Conformità privacy dei provider AI | Nessun provider AI in `src/app/(legal)/privacy/page.tsx:148-167` | alta | S | TS-2.2 |
| AI | Chiamate robuste e DDT multipagina | Default SDK (600 s, 2 retry); `max_tokens` 4096 senza controllo di `stop_reason`; solo pagina 1 (`ocrClient.ts:99`) | media | S | TS-2.2 |
| AI | AI locale, RAG, previsioni | Inesistenti | bassa | XL | TS-9.4 |
| Codice | Monolite modulare con confini imposti | Layout per tipo tecnico; 13 file core con vocabolario club; 7 import `components → app` in 2 file | alta | L | TS-1.3, TS-6.2 |
| Codice | Separazione client/server marcata | `server-only` usato 0 volte | media | S | TS-1.3 |
| Codice | UI senza accesso diretto al DB | 8 pagine RSC con `sqliteDb.prepare` (es. `src/app/app/club/[clubSlug]/page.tsx:13-40`) | media | S | TS-3.1 |
| Tooling | Solo pnpm, ambiente fissato | `package.json:36` workspaces npm; `package-lock.json` e `pnpm-lock.yaml` insieme; nessun `packageManager` | media | S | TS-0.3 |
| Infrastruttura | CI/CD con quality gate | Nessun `.github/`; nessuna branch protection | alta | M | TS-0.2, TS-4.1 |
| Infrastruttura | Deploy cloud UE | Nessun Dockerfile; `next.config.mjs:9-12` senza `output: 'standalone'`; SQLite su file | bloccante | L | TS-4.1 |
| Infrastruttura | Monitoring e alerting | `data/errors.log` su file (`src/lib/error-reporter.ts:52-62`); Sentry non installato; nessun `/api/health` | alta | M | TS-4.3 |
| Infrastruttura | Backup off-site e restore provato | Snapshot SQLite locale (`scripts/backup-db.ts:47-49`), off-site solo consigliato (`docs/db-backup.md`) | alta | M | TS-4.3 |
| Infrastruttura | Header di sicurezza, CSRF, CORS | `next.config.mjs:8-11` senza header; solo `SameSite=lax` | media | S | TS-4.3 |
| Client | Posizionamento multi-verticale | "Sistema operativo per la nightlife" in `src/app/layout.tsx:19`, `src/app/page.tsx:47,205`, `src/app/prezzi/page.tsx:179` e `src/app/servizi/page.tsx:67`; "Gestionale serate" e "Gestionale per locali e discoteche" in `public/manifest.webmanifest:2-4`; "Il sistema operativo della tua discoteca" in `src/app/(auth)/components/AuthBrandPanel.tsx:51` | alta | M | TS-4.4, TS-6.4 |
| Client | Shell guidata da moduli e permessi | `ClubNav.tsx:122-138` statica; accesso deciso da `tenant.type` (`[clubSlug]/layout.tsx:23`) | bloccante | L | TS-6.4 |
| Client | Design system condiviso | 23 CSS module (18.530 righe), nessun primitivo, 28 dialog fatti a mano, 15 `window.confirm` | media | L | TS-6.4 |
| Client | API client e contratti condivisi | circa 215 `fetch` a mano in 74 file client; envelope ridefinito in `apps/mobile/src/api/types.ts:4-26` | alta | M | TS-9.1 |
| Client | Auth per client non browser | Solo cookie: `src/lib/auth.ts:97-106` | bloccante per il mobile | M | TS-9.1 |
| Client | App Mobile Staff | `apps/mobile` 621 righe, login disabilitato (`apps/mobile/app/auth/login.tsx:52`) | alta | XL | TS-9.2 |
| Client | Desktop App e sito pubblico unificato | Desktop assente (esiste il kiosk `/dispositivo`); pagine marketing duplicate più il repo separato `TavoSitoVetrina` | media | L | TS-5.5 (ADR), TS-9.1, TS-9.3 |
| Qualità | Test su DB effimero e deterministico | Setup che clona il DB di sviluppo e applica ALTER a mano | bloccante | L | TS-0.2, TS-3.3 |
| Qualità | Copertura cross-tenant e gating completa | 8 route su 75 (`cross-tenant-isolation.integration.test.ts:56-65`) | alta | M | TS-1.2 |
| Qualità | E2E sui flussi pilota in CI | Risolto in TS-2.3 (29/09/2026): 3 test attivi, nessun `fixme`; flusso admin piantina completo. Restano i flussi su build di produzione | media | M | TS-2.3, TS-4.4 |
| Documentazione | Una sola fonte di verità coerente con Tavo System | Roadmap Master v1.12 non allineata (0065 non registrata); spec V1 "vincolante" con decisioni superate | alta | S | TS-0.4 |

---

## 4. Strategia di migrazione

### 4.1 Le tre sequenze valutate

Prima di scegliere la sequenza sono state confrontate tre scalette alternative, valutate separatamente sul piano tecnico e su quello di prodotto (ricavi, tempo al pilota, tempo al secondo verticale).

| Scaletta | Punteggio tecnico | Punteggio prodotto | Punti forti | Debolezze principali |
|---|---|---|---|---|
| **A — core-first** | 8 | 6 | Ordine delle dipendenze corretto (sicurezza, test, confini, entitlement e gateway, servizi Core, codice async con libsql, poi Postgres e cloud); criteri molto verificabili (test nominati, `grep = 0`, snapshot della matrice); moduli condivisi estratti solo al secondo consumer; AI Gateway prima di nuovi casi d'uso. | Go-live cloud del Club a circa 35 settimane (maggio 2027 con 1 dev); entitlement, ruoli e campi standard scritti prima su SQLite e poi riportati in PG (doppio lavoro); spostamento di 180 file prima di consegnare valore; cambio URL nella stessa fase del go-live; Stripe tardi; nessuna pausa né gate commerciale. |
| **B — value-first** | 7 | 8 | Gate commerciali espliciti (LOI del pilota, design partner Restaurant); pilota a circa 19 settimane; entitlement e `withTenantRoute` prima di PG; AI Gateway sottile prima del go-live; permessi, billing e worker costruiti sull'uso reale; miglior tempo al secondo verticale. | Campi standard e CRM rinviati fino a Hotel; RLS assente anche con più tenant; spostamento dei moduli e codemod dopo il go-live, in conflitto con i fix del pilota; nessun piano Redis prima di Restaurant; calendario senza pause. |
| **C — foundation-first** | 7 | 4 | Massima fedeltà alle 9 sezioni (campi standard, RLS, Redis, coda, storage, CRM, billing, notifiche multicanale); cutover PG su dati quasi vuoti; tag `club-vX` e 20% di capacità riservata al Club; tenant `personal` non migrato. | Pilota ad aprile 2027 e Restaurant a dicembre 2027 (7 mesi senza ricavi); infrastruttura multi-istanza e costi ricorrenti prima dei clienti; entitlement e gateway solo dopo il cloud; doppio churn dei path; RLS e campi standard nella stessa fase del cambio di dialetto, con 8 settimane di freeze. |

### 4.2 La scelta: B come base, corretta con il rigore di A e la fedeltà di C

**B è l'unica sequenza che non blocca i ricavi del Club** e porta il secondo verticale in servizio entro circa 12 mesi, rispettando comunque l'ordine tecnico corretto: sicurezza, entitlement e gateway, AI Gateway, codice async, PostgreSQL, cloud. A è scartata come base per il go-live a circa 35 settimane; C per i sette mesi senza ricavi.

Il piano adottato corregge B con tre gruppi di innesti:

- **Dal rigore di A:** passo intermedio con `@libsql/client` per rendere asincrono il codice prima del cambio di dialetto; criteri di accettazione con file di test nominati, controlli `git grep` a zero e snapshot della matrice; resolver di `withTenantRoute` già consapevole del modulo in TS-1 (compatibile con il futuro `/api/t/[tenantSlug]/<modulo>`); moduli condivisi estratti solo al secondo consumer; Fase 2 e Fase 3 dello schema collocate esplicitamente in TS-10.
- **Dalla fedeltà di C:** RLS come difesa in profondità, forzata prima del secondo tenant; CRM, consensi e soft delete prima di Restaurant; tag `club-vX` a fine fase e capacità riservata al Club; tenant `personal` e ruolo `customer` non migrati in PG.
- **Da B stesso:** gate commerciali; hotfix di `FINANCE_READ_ROLES` subito; AI Gateway sottile prima del go-live; permessi, billing e worker tarati sull'uso del pilota; triage dei residui con il pilota; opzione di pilota anticipato con Litestream (vedi §8).
- **Correzioni nuove:** i campi standard nascono direttamente nello schema pg-core e vengono valorizzati dal contesto AsyncLocalStorage (niente doppia migrazione SQLite); `pgSchema` al cutover, con fallback 1:1 se TS-3 slitta; Redis prima del multi-verticale; calendario con pause a Natale e ad agosto; `CLAUDE.md` e ADR-001 come canale delle regole per Claude Code; decisione esplicita sul secondo sviluppatore.

Verifiche fatte sul repository a supporto della scelta: `src/middleware.ts:25` controlla `session.role !== 'admin'`; `ASSIGNABLE_CLUB_ROLES` include `'admin'` (`src/lib/session.ts:72`); `src/test/integration/vitest-setup.ts:12` clona `data/sqlite.db`; non esiste la cartella `.github/`, quindi non c'è alcuna CI.

### 4.3 Perché questa sequenza

1. **TS-0 prima di tutto** perché ci sono falle sfruttabili oggi e perché nessun refactor è sicuro senza una rete di test riproducibile e una CI. La fonte di verità va sostituita subito, altrimenti Claude Code continua ad applicare decisioni legacy.
2. **TS-1 prima dell'AI e di PostgreSQL** perché "modulo non venduto = modulo inaccessibile" è una regola tecnica, non commerciale: senza entitlement il gateway AI non sa se un tenant può usare l'AI, e senza un punto d'ingresso unico (`withTenantRoute`) non esiste il contesto richiesta (AsyncLocalStorage) su cui si appoggeranno campi standard e RLS in PG.
3. **TS-2 prima del go-live** perché l'unica chiamata AI esistente viola già la regola del gateway, invia dati riservati a un provider extra-UE non dichiarato e genera costi senza limiti: non si può andare in produzione con clienti reali in queste condizioni.
4. **TS-3 prima del cloud e dei dati reali** perché il cutover su dati quasi vuoti costa poco, mentre dopo il pilota richiede freeze, ETL su dati sporchi e rischio. Il passo libsql separa il problema "codice sincrono" dal problema "dialetto", così ogni passo è verificabile da solo.
5. **TS-4** porta il Club in produzione single-instance: la configurazione più semplice che regge un pilota, con PITR, backup e monitoring.
6. **TS-5** costruisce il Core che l'uso reale richiede (RLS prima del secondo tenant, permessi, worker, billing) mentre il pilota genera ricavi e feedback.
7. **TS-6** trasforma il Club in un modulo su un Core indipendente dal verticale solo quando esiste un design partner Restaurant: prima non ci sono requisiti reali per disegnare i confini.
8. **TS-7 e TS-8** validano le astrazioni con un secondo e un terzo verticale; i moduli condivisi si estraggono in TS-7.1, cioè quando esiste il secondo consumer.
9. **TS-9 e TS-10** completano client, integrazioni e AI locale, e rimandano servizi separati e infrastruttura enterprise a trigger misurati o contratti.

### 4.4 Cosa NON fare

| Da evitare | Perché |
|---|---|
| **Riscrittura big-bang** (nuovo repo, nuovo stack, "Tavo System da zero") | Il Club funziona, ha principi solidi e un pilota in arrivo. Una riscrittura azzera i ricavi per mesi, perde il comportamento già verificato e moltiplica i bug. Si procede per strangolamento, PR piccole e Club sempre rilasciabile. |
| **Spostare 180 file in `src/modules` prima di consegnare valore** | Lo spostamento non cambia nulla per l'utente, entra in conflitto con lo sviluppo attivo e con i fix del pilota, e rompe `vi.mock` e le regole ESLint basate su path. Si spostano i file in TS-6.2, un sotto-modulo per PR, dopo che confini e gateway esistono. |
| **Cambiare gli URL senza compatibilità** | Bookmark, PWA installate, landing dei device PIN, SSE `serata-stream` e test E2E dipendono dai path attuali. Il cambio avviene solo in TS-6.1 con redirect 308 per la UI e rewrite per le API. |
| **Rinominare fisicamente le tabelle su SQLite** | Richiede rebuild con `foreign_keys=OFF`, storicamente fonte di drift e di hack sul journal. La rinomina si fa gratis al cutover PG creando lo schema nuovo. |
| **Aggiungere campi standard, ruoli o RLS su SQLite e poi riportarli in PG** | Doppia migrazione. I campi standard nascono nello schema pg-core (TS-3.2); RLS esiste solo su PG (TS-5.2). |
| **Aggiungere nuovi casi d'uso AI prima del gateway** | Ogni chiamata diretta a un SDK è debito di sicurezza, privacy e costi. Prima TS-2.1, poi qualsiasi nuovo task. |
| **Estrarre moduli condivisi, pacchetti o microservizi "per il futuro"** | Astrazione prematura senza requisiti reali. Catalogo, magazzino e piantina diventano `modules/shared` in TS-7.1; i servizi separati solo in TS-10 su trigger misurati. |
| **Costruire infrastruttura multi-istanza prima dei clienti** | Costi ricorrenti e complessità ops senza beneficio. Single-instance fino a TS-6.5, con PITR e runbook. |
| **Portare in PG il tenant `personal` e il ruolo `customer`** | Non contengono dati di dominio, sono incoerenti (OAuth non li crea) e confondono il modello "tenant = cliente commerciale". |
| **Mescolare migrazione DB e nuove feature Club** | Durante TS-3 vale un freeze delle feature Club: solo hotfix. |
| **Rilasciare nel weekend o durante le serate** | Il pilota lavora di notte e nel fine settimana; i deploy di produzione avvengono in orario diurno feriale. |

### 4.5 Regole operative per ogni PR

- Il titolo cita l'ID dell'epica (`TS-n.m`), anche nei commit.
- Devono passare `pnpm typecheck`, `pnpm lint`, `pnpm test:integration` e `pnpm build`; `pnpm test:e2e` è obbligatorio alla PR che chiude un'epica.
- Ogni nuova route tenant entra nella matrice di sicurezza (`tenant-route-matrix.integration.test.ts`) nella stessa PR.
- Nessun SDK AI fuori da `src/modules/core/ai/providers`.
- La checklist della Definition of Done (§9) è copiata nella descrizione della PR.
- A fine fase si crea il tag `club-vX.Y.Z` (e, quando previsto, `restaurant-vX.Y.Z` o `hotel-vX.Y.Z`) indicato nella scheda della fase, senza mai regredire di versione.

### 4.6 Capacità e scenario con un secondo sviluppatore

Le date sono calcolate su **1 sviluppatore con assistenza AI**, con pause a Natale (21/12/2026–01/01/2027 e 20/12–31/12/2027) e ad agosto (02/08–20/08/2027). **Dal go-live del pilota (M1, 27/02/2027), cioè da TS-5 in poi, il 20-30% della capacità è riservato al supporto del Club in produzione** (triage, fix, onboarding); in TS-4 non c'è ancora una produzione da supportare e l'onboarding del pilota è già un task di TS-4.4.

Le stime del §5 sono **effort netto** e non contengono questa riserva: la somma delle epiche coincide con le settimane di calendario di ogni fase (per esempio TS-6: 1,5 + 2 + 1,5 + 1 + 1 = 7 settimane su 7). Le date del §6.4 restano quindi una baseline a capacità piena. Con una riserva del 25% la durata di calendario diventa circa effort / 0,75 e le fini di fase si proiettano come segue:

| Fase | Effort netto | Durata con riserva | Fine baseline | Fine proiettata con riserva |
|---|---|---|---|---|
| TS-5 | 7 settimane | circa 9,5 settimane | 09/04/2027 | circa 30/04/2027 |
| TS-6 | 7 settimane | circa 9,5 settimane | 28/05/2027 | circa 09/07/2027 |
| TS-7 | 11 settimane | circa 14,5 settimane | 03/09/2027 | circa 12/11/2027 (pausa estiva inclusa) |
| TS-8 | 12 settimane | circa 16 settimane | 26/11/2027 | circa 17/03/2028 (pausa natalizia inclusa) |
| TS-9 | 14 settimane | circa 18,5 settimane | 17/03/2028 | circa 28/07/2028 |

Questa proiezione non sostituisce la baseline, ma rende esplicito lo scarto atteso: a ogni chiusura di fase (§0.3) le date delle fasi successive si ripianificano nella tabella di avanzamento usando la durata con riserva, e le milestone e i gate che dipendono dal calendario (M2–M4, LOI Restaurant, design partner resort) si confermano o si spostano in quel momento. La leva principale per recuperare lo scarto è il secondo sviluppatore (D-04).

Con un secondo sviluppatore (decisione entro il 30/10/2026, §8):

- TS-2 può procedere in parallelo a TS-3.1, con un risparmio di circa 3 settimane;
- TS-6.1 e TS-6.2 possono procedere in parallelo a TS-5, con un risparmio di circa 4 settimane: il pilota Restaurant si sposta verso l'inizio di luglio 2027, prima della pausa estiva;
- TS-9.1 e TS-9.2 possono partire dal 12/04/2027 in parallelo a TS-6.

---

## 5. Fasi

Ogni fase è descritta con la stessa struttura: una scheda riassuntiva, l'obiettivo, i prerequisiti, le epiche con i task concreti (file, tabelle e route reali; **(nuovo)** indica ciò che ancora non esiste), le migrazioni del database, i deliverable, i criteri di accettazione verificabili (come checklist da spuntare), lo stato di rilascio del Club, i rischi con le mitigazioni e la stima.

### TS-0 — Messa in sicurezza, rete di test, fonte di verità

| Scheda | |
|---|---|
| Durata stimata | 3 settimane |
| Periodo | 14/09/2026 → 02/10/2026 (hotfix entro il 18/09/2026) |
| Prerequisiti | Nessuno |
| Tag di rilascio | `club-v1.12.1` (hotfix TS-0.1) |
| Gate commerciale | LOI del locale pilota entro il 02/10/2026 |

**Obiettivo.** Chiudere le falle sfruttabili oggi con un hotfix rilasciato entro il 18/09/2026 sull'ambiente attualmente in uso (l'istanza demo o locale usata con il futuro pilota, da identificare per nome nella descrizione della PR: produzione, CI e hosting non esistono ancora, §3.1), rendere test e CI riproducibili da un checkout pulito, sostituire la fonte di verità documentale e firmare la LOI del pilota.

**Prerequisiti.** Nessuno. TS-0.1 viene fatta per prima e da sola, prima di CI e igiene, perché riguarda falle attive; i test di regressione girano con il setup attuale e vengono poi riportati sul setup nuovo di TS-0.2.

#### TS-0.1 — Hotfix privilegi e sessioni (rilascio entro 18/09/2026)

1. **Claim di piattaforma dedicata.** Aggiungere al payload di sessione (`src/lib/session.ts:5-19`) una claim `pa` emessa solo quando `src/repos/platformAdmins.repo.ts` conferma che l'utente è in `platform_admins`. La claim va gestita in tutti i punti che oggi emettono il JWT, cioè le 9 chiamate a `createSessionToken` in `src/services/auth.service.ts`: i rami platform admin del login (`:205`), della verifica 2FA (`:396`) e di `buildLoginResultForUser` (`:944`) emettono `pa`; i rami senza membership (`:236`, `:427`, `:995`) e quelli con il ruolo della membership scelta (`:281`, `:449`, `:1016`) non la emettono mai. Anche `src/app/api/auth/password/change/route.ts:56`, che dopo il cambio password riemette il token copiando `session.role`, va aggiornata: riemette `pa` solo se l'utente è ancora in `platform_admins`, altrimenti il platform admin perderebbe l'accesso subito dopo aver cambiato la password. L'unlock PIN (`src/services/devices.service.ts:166`) non emette mai la claim, qualunque sia il ruolo della membership.
2. **Guard di piattaforma sulla claim.** `src/middleware.ts:24-28` controlla `session.pa` (all'edge, senza DB); `requireAdmin` e `requireAdminSession` (`src/lib/auth.ts:134-156`) controllano la claim e ricontrollano `platform_admins` lato node; `me()` (`src/services/auth.service.ts:489`) sceglie il ramo admin in base alla claim e non più a `session.role === 'admin'`. `src/app/app/admin/layout.tsx` e tutte le route in `src/app/api/admin/**` usano solo questi guard. Si aggiornano anche i commenti che descrivono il vecchio controllo (`src/app/app/admin/layout.tsx:7`, `src/middleware.ts:7`, `src/lib/auth.ts:151`), che altrimenti farebbero fallire il controllo `git grep` di G-04.
3. **Invalidazione dei token esistenti.** Uno script una tantum **(nuovo)** `scripts/revoke-all-sessions.ts` imposta `users.tokens_valid_after` all'istante del rilascio per tutti gli utenti, così i JWT emessi con la vecchia logica smettono di valere. Gli utenti dell'ambiente in uso, compreso il futuro pilota se lo usa, vanno avvisati prima: tutti devono rifare il login e gli operatori PIN devono sbloccare di nuovo i dispositivi.
4. **Join e affiliazioni sicuri.** In `createJoinRequest` (`src/services/requests.service.ts:78-134`) `requestedRole` viene validato con `isAssignableClubRole`; in approvazione (`:167-200`) si applica `canManageTargetRole(approver, requestedRole)` e si rispetta lo scope richiesto invece di forzare `ALL`. Le richieste `AFFILIATE_CLUB` diventano approvabili solo dal platform admin (si elimina il ramo `:538-539`). Si eliminano le route senza client UI `src/app/api/staff/requests/**`, `src/app/api/requests/join`, `src/app/api/requests/affiliate` e `src/app/api/clubs/join`, dopo aver verificato con `git grep` che nessun client le chiama. Restano `POST /api/affiliations/request` (usata da `src/app/app/affiliazione/page.tsx:70`) e `POST /api/admin/affiliations/[id]/approve`.
5. **2FA per il platform admin.** Il ramo `isAdmin` viene spostato dopo il controllo `totpEnabled` sia nel login (`src/services/auth.service.ts:202-261`) sia in `buildLoginResultForUser` (`:941-967`). Dopo lo spostamento il platform admin con TOTP attivo ottiene la sessione dal ramo admin della verifica 2FA (`:396`), che emette `pa` come previsto al punto 1.
6. **Sessione fresca sulle API club.** Sulle 75 route `src/app/api/club/[clubSlug]/**` `requireAuth` viene sostituito da `requireFreshAuth` (`src/lib/auth-guards.ts:53-69`), che verifica `tokens_valid_after` e la revoca del device. `serata-stream` controlla la sessione alla connessione. È una sostituzione meccanica: il wrapper definitivo arriva in TS-1.2. Si misura la latenza aggiunta su `live-tables` e sullo stream SSE.
7. **Dati finanziari solo ai ruoli autorizzati.** Nuova costante `FINANCE_READ_ROLES` in `src/lib/session.ts` (proposta iniziale: `owner`, `admin`, `manager`; l'inclusione di `cassa` si valida col pilota dopo il rilascio, entro la firma della LOI, perché il pilota non è ancora contrattualizzato), applicata con `requireTenantRole` a `event-revenue`, `event-payments`, `event-analytics`, `warehouse-reports/{consumption,inventory-value,slow-movers}` e `tables/summary`.
8. **Test di regressione (nuovi)** in `src/test/integration/`: `platform-admin-isolation.integration.test.ts`, `join-role-injection.integration.test.ts` e un test di revoca e ruoli sulle API club (per esempio `club-api-fresh-auth.integration.test.ts`).

Criteri di accettazione:

- [x] `platform-admin-isolation.integration.test.ts`: un membro con ruolo `admin` di un club e un operatore PIN con ruolo `admin` ricevono 403 su `/api/admin/*` e vengono rediretti da `/app/admin`; un platform admin con TOTP attivo, dopo la verifica 2FA, e lo stesso utente dopo un cambio password mantengono l'accesso a `/api/admin/*`.
- [x] `git grep -nE "role (===|!==) ['\"]admin['\"]" -- src` non restituisce righe.
- [x] `join-role-injection.integration.test.ts`: `requestedRole: 'owner'` → 400; un approver di un altro tenant che approva una richiesta `AFFILIATE_CLUB` → 403.
- [x] Un JWT revocato (`tokens_valid_after` successivo all'emissione, oppure device revocato) → 401 su `/api/club/[slug]/live-tables`; un utente con ruolo `pr` → 403 su `event-revenue`.
- [x] `pnpm typecheck && pnpm lint && pnpm test:integration` verdi (430 test); tag `club-v1.12.1` creato e hotfix rilasciato sull'istanza demo locale il 17/09/2026 (entro la scadenza del 18/09).

#### TS-0.2 — CI e DB di test riproducibile

1. **Allineare `src/db/schema.ts` al database reale.** Aggiungere `analytics_saved_views` (oggi solo in `drizzle/0063_analytics_saved_views.sql`, usata via SQL raw da `src/services/analytics-saved-views.service.ts`); dichiarare con `check()` di Drizzle i CHECK delle 11 tabelle che li hanno solo nel SQL (per esempio `products.default_price_cents >= 0`, `menu_items.price_cents >= 0`, `warehouse_stock.qty_reserved <= quantity`, `stock_load_items.quantity >= 1`, `event_order_items.quantity >= 1`, il vincolo TABLE↔`reservation_id` su `event_orders`); dichiarare gli indici parziali `menus_unique_name_per_tenant` e `menus_one_active_per_tenant`, l'indice `formats_tenant_name_unique`, i predicati parziali di `warehouse_stock_threshold_idx` e `products_menu_visible_idx`, e `venue_tables_floorplan_id_idx`.
2. **Migrazioni orfane.** Le 7 migrazioni fuori dal journal (`0003_auth_email_2fa`, `0006_fix_pending_defaults`, `0021`–`0025`) vengono archiviate in **(nuovo)** `drizzle-legacy/` dopo aver verificato quali loro effetti sono già presenti (per esempio l'indice "una sola richiesta PENDING per tenant" di `0021` non è nel DB). Si tolgono da `src/db/migrate.ts:29-99` gli inserimenti manuali in `__drizzle_migrations`. Se la migrazione da DB vuoto non si ricostruisce in modo pulito si crea una baseline squash documentata.
3. **DB di test dalle migrazioni.** `src/test/integration/vitest-setup.ts` crea un DB temporaneo applicando le migrazioni (stessa logica di `pnpm db:migrate`) e un seed di fixture in TypeScript **(nuovo)** `src/test/fixtures/seed.ts`. Si eliminano il clone di `data/sqlite.db` (`:39-66`), il blocco di `ALTER TABLE` e `CREATE TABLE` correttivi (`:70-201`, con gli `ALTER` alle righe 81-179) e l'utente di fallback (`:203-220`).
4. **DB E2E dedicato.** `e2e/global-setup.ts` lavora su `data/e2e.db` creato dalle migrazioni, con un seed TypeScript che sostituisce `scripts/seed-smoke-user.cjs` e `scripts/seed-smoke-event.cjs`; `playwright.config.ts` passa `DATABASE_URL` al `webServer`.
5. **CI.** **(nuovo)** `.github/workflows/ci.yml` con: `pnpm install --frozen-lockfile`, `pnpm typecheck` sul `tsconfig.json` completo (non `tsconfig.dx.json`, che esclude `src/components/floor-plan/**`; gli eventuali errori emersi si correggono qui), `pnpm lint`, `pnpm test:integration`, `pnpm build`, `pnpm test:e2e` limitato allo smoke. Un job separato controlla il drift, perché `drizzle-kit check` (versione 0.28.1 in uso) verifica solo la coerenza e le collisioni della storia delle migrazioni e non confronta `schema.ts` con il database: (a) su un checkout pulito esegue `pnpm db:generate` e fallisce se nascono file nuovi o modificati (`git status --porcelain -- drizzle` non vuoto); (b) **(nuovo)** `scripts/check-schema-drift.ts` applica le migrazioni a un DB vuoto, crea un secondo DB vuoto con `drizzle-kit push` a partire da `schema.ts` e confronta i due schemi letti da `sqlite_master` e `PRAGMA table_info`/`index_list` (tabelle, colonne, indici anche parziali, CHECK normalizzati), fallendo su qualunque differenza. Branch protection su `main` del repository `Sbaisider/TavoV2` con questi check obbligatori.

Criteri di accettazione:

- [ ] La CI è verde partendo da un clone pulito, senza `data/sqlite.db` (run verdi sulle PR #2/#5, #3, #4) ✅; branch protection su `main` NON attivabile: repo privato su piano GitHub Free (richiede GitHub Pro oppure repo pubblico — decisione di Omar, vedi Note della riga TS-0).
- [x] Il job di drift è verde: `pnpm db:generate` non produce file in `drizzle/` e `scripts/check-schema-drift.ts` non rileva differenze; sensibilità provata (colonna solo in `schema.ts` → exit 1 e `db:generate` sporco).

#### TS-0.3 — Igiene repo e tooling

1. **Solo pnpm.** Rimuovere `package-lock.json` e il campo `workspaces` (`package.json:36`); aggiungere `packageManager` ed `engines` con le versioni effettivamente in uso e un file `.nvmrc`; allineare a pnpm gli script `check:all` e `check:all:full` (`package.json:16-17`), `scripts/backup-db.ps1` (oggi usa `npm.cmd`) e `.claude/launch.json`.
2. **Codice morto e file spuri.** Eliminare i 7 file senza importer (`src/lib/access.ts`, `src/lib/dev/assert.ts`, `src/lib/dev/log.ts`, `src/lib/floorplan-types.ts`, `src/repos/pendingSignups.repo.ts`, `src/services/table-availability.service.ts`, `src/components/floor-plan/floorplanValidPlacement.ts`) e i 2 backup `src/app/page.tsx.bak` e `src/app/home.module.css.bak`; togliere `tsconfig.tsbuildinfo` dal tracking con `git rm --cached`; aggiungere `public/uploads` a `.gitignore`; sostituire in `.env.example` l'indirizzo email personale (usato in `EMAIL_DEV_OVERRIDE_TO` e nel subject VAPID) con un segnaposto.

Criteri di accettazione:

- [x] `git ls-files` non contiene `package-lock.json`, file `*.bak` né `tsconfig.tsbuildinfo`.
- [x] `pnpm install --frozen-lockfile && pnpm build` verdi.

#### TS-0.4 — Fonte di verità, DoD, pilota

1. **Archiviazione dei documenti legacy.** `Tavo_Roadmap_Master.md` v1.12 con il suo `.docx` e `Tavo_funzionamento_completo_a_z.md` vengono spostati in **(nuovo)** `docs/legacy/club/`, con un'intestazione che dichiara il superamento e rimanda alla nuova roadmap. Nella stessa cartella finiscono i report storici che citano ancora `IMPLEMENTATION_ROADMAP.md` come riferimento attivo: `docs/ARCHITECTURE_AUDIT_STEPS_1-5.md`, `docs/FINAL_AUDIT_STEPS_1-6.md`, `docs/STEP7_ACTIVE_EVENT_IMPLEMENTATION_REPORT.md` e `docs/STEP7_TECHNICAL_REVIEW_REPORT.md`.
2. **Nuova fonte di verità.** Questo documento viene spostato in `docs/TAVO_SYSTEM_ROADMAP.md`. Si crea **(nuovo)** `docs/adr/ADR-001-tavo-system.md` con l'elenco delle decisioni superate (§7.2).
3. **Spec V1 come spec del verticale.** `docs/TAVO_SYSTEM_SPEC.md` viene marcata come specifica del verticale Club (con rimando ad ADR-001 per i §3, §7.1, §14, §32, §34 e §35.11 superati). Si correggono i rimandi a `docs/IMPLEMENTATION_ROADMAP.md`, file rimosso (per esempio `docs/TAVO_SYSTEM_SPEC.md:1349`).
4. **Regole per Claude Code.** **(nuovo)** `CLAUDE.md` in root con: ID `TS-n.m` in commit e PR; guardrail del §2 (confini, AI solo via gateway, matrice di test obbligatoria per ogni route tenant, niente SQL raw nuovo); divieto di applicare le decisioni legacy (tre mondi, tenant `club`/`personal`, SQLite in produzione); comandi di verifica.
5. **Definition of Done estesa.** Il §9 di questo documento diventa la DoD di piattaforma; si crea **(nuovo)** `.github/pull_request_template.md` con la checklist (tenant_id e campi standard, modulo inattivo = 403, matrice cross-tenant, AI via gateway, CI verde, log con `requestId` e `tenantId`).
6. **README.** `README.md` rimanda alla nuova roadmap e corregge la sezione Auth, che dichiara un supporto `Authorization: Bearer` inesistente (il backend oggi accetta solo il cookie, `src/lib/auth.ts:97-106`).
7. **LOI con il locale pilota.** Perimetro: serate, tavoli, ordini, magazzino, OCR bolle. Data target della prima serata: 27/02/2027. Canone pilot concordato (vedi decisione "Modello commerciale del pilota", §8).

Criteri di accettazione:

- [x] `README.md` e `CLAUDE.md` puntano a `docs/TAVO_SYSTEM_ROADMAP.md`; `git grep -n "IMPLEMENTATION_ROADMAP" -- docs README.md` non restituisce rimandi attivi fuori da `docs/legacy/`.
- [ ] LOI firmata entro il 02/10/2026, oppure spostamento del gate registrato nella tabella di avanzamento con la nuova data.

**Migrazioni DB.** Nessuna migrazione funzionale. `schema.ts` viene allineato al DB esistente; se necessario si produce una baseline squash delle migrazioni SQLite, verificata dal job di drift.

**Deliverable.** Hotfix `club-v1.12.1`; quattro test di regressione di sicurezza; CI su GitHub Actions con branch protection; DB di test ed E2E creati dalle migrazioni; repository solo pnpm e senza file morti; `CLAUDE.md`, ADR-001, template PR con DoD; documenti legacy archiviati; LOI del pilota.

**Club rilasciabile.** Sì: stesso prodotto e stessi URL, tranne 4 endpoint orfani senza UI. L'escalation di privilegi è chiusa, la revoca di sessioni e device è attiva, i dati finanziari non sono più leggibili da PR e staff. Tutti gli utenti devono rifare il login una volta.

**Rischi e mitigazioni.**

| Rischio | Mitigazione |
|---|---|
| Il bump di `tokens_valid_after` disconnette utenti e device PIN | Rilascio in orario diurno feriale, comunicazione preventiva agli utenti dell'ambiente in uso, istruzioni per ri-sbloccare i dispositivi. |
| `requireFreshAuth` aggiunge una query per richiesta su `live-tables` e SSE | Misura prima/dopo; se serve, cache per richiesta (poi integrata nel resolver di TS-1.2). |
| La migrazione da DB vuoto può richiedere una baseline squash | Squash documentato in PR, con confronto dello schema risultante con il DB di sviluppo. |
| `FINANCE_READ_ROLES` può togliere accesso alla cassa | Rilascio con la proposta iniziale, validazione col pilota come follow-up entro la LOI (02/10/2026); il set è una costante facile da ampliare con un hotfix. |

**Stima.** 3 settimane: TS-0.1 circa 4 giorni, TS-0.2 circa 6 giorni, TS-0.3 circa 1 giorno, TS-0.4 circa 3 giorni (la LOI procede in parallelo).

---

### TS-1 — Core minimo nel monolite: entitlement, stato tenant, gateway in-process, confini

| Scheda | |
|---|---|
| Durata stimata | 4 settimane |
| Periodo | 05/10/2026 → 30/10/2026 |
| Prerequisiti | TS-0 con CI verde; decisione sullo schema URL (05/10/2026) |
| Tag di rilascio | `club-v1.13.0` |

**Obiettivo.** Rendere tecnica la regola "modulo non venduto = inaccessibile", applicare lo stato del tenant e far passare tutte le API tenant da un unico punto, con confini imposti dal lint e un contesto di richiesta pronto per campi standard e RLS. Nessun cambio di URL.

**Prerequisiti.** CI verde e DB di test riproducibile (TS-0.2), perché il codemod sulle 75 route si appoggia alla matrice di test. La decisione sullo schema URL serve già ora: il resolver del modulo va progettato per `/api/t/[tenantSlug]/<modulo>` anche se gli URL cambiano solo in TS-6.1.

#### TS-1.1 — Entitlement e ciclo di vita del tenant

1. **Migrazione additiva** (prossima disponibile, indicativamente `drizzle/0066_entitlements.sql`) con le tabelle **(nuove)** `plans` (`code` univoco, `name`, `active`), `plan_modules` (`plan_id`, `module_key`), `plan_features` (`plan_id`, `feature_key`, `enabled`, `limit_value`), `tenant_modules` (`tenant_id`, `module_key`, `status` active/trial/suspended/disabled, `activated_at`, `expires_at`, `source`; univoco su `tenant_id` + `module_key`) e `tenant_feature_overrides` (`tenant_id`, `feature_key`, `enabled`, `limit_value`, `reason`, `expires_at`). Tutte nascono con i campi standard. In v1 `source` vale sempre `manual`: niente billing finché non c'è Stripe (TS-5.5).
2. **Registro e servizio.** **(nuovo)** `src/modules/core/entitlements/registry.ts` definisce in modo tipizzato i moduli (`core`, `club`; `restaurant` e `hotel` riservati), le FEATURES `club.floorplan`, `club.ocr_bolle`, `core.analytics.export`, `ai.enabled`, `ai.provider.*` e i LIMITS `users.max`, `locations.max`, `staff.max`, `reservations.monthly_max`, `events.monthly_max`, `storage.max_mb`, `ai.monthly_budget_cents`. **(nuovo)** `entitlements.service.ts` espone `getForTenant(tenantId)` con cache per richiesta, `requireModule`, `requireFeature` e `checkLimit`, con gli errori `MODULE_NOT_ACTIVE` (403), `FEATURE_NOT_INCLUDED` (403), `LIMIT_REACHED` (409) e `TENANT_SUSPENDED` (423).
3. **Stato del tenant.** L'enum `tenants.status` (`src/db/schema.ts:76`) si estende a `trial`, `active`, `past_due`, `suspended`, `cancelled`; `findBySlug` e `findById` in `src/repos/tenants.repo.ts:10-22` restituiscono anche `status` e `plan`. Backfill: ogni tenant `type='club'` riceve il modulo `club` attivo e il piano `pilot`; `tenants.plan` diventa un riferimento logico a `plans.code` (da `default` a `pilot`). I tenant `personal` non ricevono moduli. Il seed di `plan_modules` e `plan_features` per il piano `pilot` abilita tutte le funzioni club oggi disponibili (`club.floorplan`, `club.ocr_bolle`, `core.analytics.export`) e lascia i limiti senza valore, cioè illimitati: senza questo seed i tenant esistenti perderebbero piantine e OCR al primo controllo di feature.
4. **Enforcement nei punti esistenti.** `checkLimit('locations.max')` su `POST /api/locations` (`src/app/api/locations/route.ts:70`); `users.max` e `staff.max` su inviti e operatori (`src/services/members.service.ts:135-206`); `events.monthly_max` in `createEvent` (`src/services/event.service.ts:158`) e `reservations.monthly_max` in `createReservation` (`src/services/reservations.service.ts:491`); `storage.max_mb` si dichiara ora e si applica nella `StoragePort` di TS-4.2; `requireFeature('club.floorplan')` in `src/services/floorplan-capabilities.service.ts:38-116`, in aggiunta al controllo sulla presenza della piantina; `club.ocr_bolle` su `src/app/api/club/[clubSlug]/stock-loads/ocr/route.ts`. Il layout `src/app/app/club/[clubSlug]/layout.tsx:16-35` chiama `requireModule('club')` e mostra le pagine **(nuove)** "modulo non incluso nel piano" e "account sospeso".
5. **Console di piattaforma.** **(nuove)** `src/app/app/admin/tenants/` (lista con stato, piano e moduli; dettaglio con override) al posto della vista in sola lettura `src/app/app/admin/clubs/`, e `src/app/api/admin/tenants/[id]/route.ts` per modificare stato, piano, moduli e override, sempre con audit. La voce di menu va in `src/app/app/admin/AdminNav.tsx`. L'approvazione dell'affiliazione (`src/services/requests.service.ts:203-403`) assegna piano `pilot` e modulo `club`.
6. **Verifica dati.** `scripts/verify-db.ts` (`pnpm db:verify`) controlla che ogni tenant club abbia il modulo `club` attivo e le feature `club.floorplan` e `club.ocr_bolle` abilitate dal piano.

Criteri di accettazione (l'enforcement su tutte le API arriva con il codemod di TS-1.2, quindi qui si verificano servizio, layout e i punti già collegati):

- [x] **(nuovo)** `src/test/integration/entitlements.integration.test.ts`: con il modulo `club` disattivato `requireModule('club')` restituisce `MODULE_NOT_ACTIVE` e il layout `src/app/app/club/[clubSlug]/layout.tsx` mostra la pagina "non incluso"; con tenant `suspended` il servizio restituisce `TENANT_SUSPENDED` e il layout mostra la pagina "account sospeso".
- [x] Con `locations.max` raggiunto, `POST /api/locations` risponde 409 `LIMIT_REACHED`.
- [x] `pnpm db:verify` conferma che ogni tenant club ha il modulo `club` attivo e le feature `club.floorplan` e `club.ocr_bolle` abilitate; le suite integration ed E2E esistenti restano verdi senza modifiche ai test.

#### TS-1.2 — withTenantRoute e matrice di sicurezza

1. **Wrapper unico.** **(nuovo)** `src/modules/core/tenancy/with-tenant-route.ts` espone `withTenantRoute({ module, feature, roles, rateLimit, idempotency, tenantFrom }, handler)`. In ordine: genera o propaga il request id (`src/lib/request-id.ts:9-14`) e lo restituisce nell'header `x-request-id`; applica `requireFreshAuth` e il controllo del device; risolve il tenant dallo slug o dal `tenantId` e ne verifica lo stato; verifica membership e scope sede (`src/lib/rbac.ts`, `src/lib/location-scope.ts`, `src/lib/club-scope-guard.ts`); applica `requireModule` e `requireFeature`; controlla i ruoli con le costanti attuali di `src/lib/session.ts` (sostituite dai permessi in TS-5.3); applica rate limit (`src/lib/rate-limit.ts`), idempotenza (`src/lib/idempotency.ts`) e mappatura degli errori (`src/lib/api-handler.ts`). All'handler arriva un `ctx` tipizzato con tenant, membership, sessione e request id. `resolveClubApprover` (`src/lib/club-route.ts:24-69`) viene assorbito.
2. **Contesto di richiesta.** **(nuovo)** `src/modules/core/tenancy/request-context.ts` con AsyncLocalStorage `{requestId, tenantId, userId, via, module}`. Il modulo si ricava dal path (`/api/club/...` → `club`), in modo già compatibile con `/api/t/[tenantSlug]/<modulo>`. Lo stesso contesto alimenterà `created_by`/`updated_by` (TS-3.2), `SET LOCAL` della RLS (TS-5.2) e i log (TS-4.3).
3. **Codemod in 4 ondate** sulle 75 route `src/app/api/club/[clubSlug]/**`, ciascuna preceduta dalla sua porzione di matrice: (1) live e stream: `live-tables`, `serata-stream`, `reservations`, `tables`; (2) ordini: `event-orders/**`, walk-in, check-in PR; (3) magazzino e menu: `menus`, `products`, `warehouse-*`, `stock-loads`; (4) team e analytics: `members`, `invites`, `operators`, `devices`, `audit-log`, `analytics`, `event-revenue`, `event-payments`, `event-analytics`. Con `tenantFrom: 'query' | 'body'` il wrapper copre anche `src/app/api/{events,formats,locations,tables,floorplans,floorplan-requests}`. Per `serata-stream` si preserva il comportamento attuale: autenticazione alla connessione.
4. **Matrice generata.** **(nuovo)** `scripts/list-tenant-routes.ts` enumera route e metodi; **(nuovo)** `src/test/integration/tenant-route-matrix.integration.test.ts` genera per ognuno i casi 401 anonimo, 403 altro tenant, 403 modulo inattivo, 423 tenant sospeso e 404 risorsa di un altro tenant, ed estende l'attuale `cross-tenant-isolation.integration.test.ts` (8 handler).
5. **Regola di lint.** Una regola locale in `eslint.config.mjs` fallisce se un `route.ts` sotto `src/app/api/club/**` esporta handler non avvolti da `withTenantRoute`.

Criteri di accettazione:

- [x] `git grep -n "tenantsRepo.findBySlug" -- src/app/api/club` restituisce la sola eccezione documentata `floorplans/[id]/duplicate` (route platform-admin con claim `pa`, senza membership: incompatibile col wrapper, trasloca sotto `/api/admin` in TS-2.3, in allowlist della regola di lint); la regola `tenant-route/require-with-tenant-route` è attiva in error su tutte le altre.
- [x] La matrice copre 74 route club su 75 (esclusa la sola eccezione sopra) più le 6 route base con `tenantId` in query/body; le route-figlie `tenantId` con tenant derivato dalla risorsa (`tenantFrom: "resolver"`) sono coperte dai loro test dedicati. Per ogni route in matrice: 401 anonimo, 403 altro tenant, 403 `MODULE_NOT_ACTIVE` a modulo disattivato, 423 `TENANT_SUSPENDED` a tenant sospeso, envelope + `x-request-id`. Suite 845/845.
- [x] p95 di `GET /api/club/[slug]/live-tables` (stesso script `pnpm bench:live-tables`, prima/dopo): baseline 11,166 ms → finale 7,286 ms (−3,88 ms, budget +15 ms) — vedi `docs/perf/ts-1.2-live-tables.md`; `pnpm test:e2e` verde.

#### TS-1.3 — Confini modulari per il codice nuovo

1. **Cartelle dei moduli.** `src/modules/core` e `src/modules/club` vengono usate solo dal codice nuovo (entitlements, tenancy, ai). L'alias `@/*` resta invariato, quindi `tsconfig.json` e `vitest.config.mjs` non cambiano.
2. **Regole `no-restricted-imports`** in `eslint.config.mjs`, con override per glob: `src/modules/core/**` non importa codice club; `src/components/**` e `src/modules/**` non importano `@/app/**`; codice client (`src/lib/client/**`, cartelle `contracts/`) non importa `@/db`; gli SDK AI (`@anthropic-ai/sdk`, `openai`, `@google/genai`, `ollama`, `@mistralai/*`, `groq-sdk`) sono ammessi solo in `src/modules/core/ai/providers/**`. Fino a TS-2.2 l'unica eccezione ammessa è `src/services/bolla-ocr.service.ts`, che oggi importa `@anthropic-ai/sdk` (`:1`): l'eccezione è dichiarata con un override commentato in `eslint.config.mjs` e si rimuove in TS-2.2, altrimenti la regola in error bloccherebbe `pnpm lint` e quindi ogni PR in CI.
3. **Server-only e plugin esistente.** `import "server-only"` in `src/services/*`, `src/repos/*` e `src/db/index.ts`. Il plugin `event-table-live-boundary` (`eslint.config.mjs:15-21`) passa da `endsWith` su path esatti a glob, così continua a funzionare quando i file verranno spostati.
4. **Inversioni `components → app`.** `SerataReservationFormBody.tsx`, `serataReservationFormShared.ts` e le parti condivise di `club.module.css` e `SerateList.module.css`, oggi importati da `src/components/floor-plan/LiveTableEditPanel.tsx:9-12` e `UnifiedVenueTableModal.tsx:6-12,42`, vengono spostati in **(nuovo)** `src/modules/club/reservations/ui/`.
5. **Test delle regole.** **(nuovo)** `src/test/unit/lint-boundaries.test.ts` esegue ESLint via API su fixture di violazione tenute fuori dal lint principale e verifica che producano errori.

Criteri di accettazione:

- [x] `pnpm lint` termina con 0 errori con le nuove regole in error (le due inversioni components→app reali sono state risolte spostando `SerataReservationFormBody`, `serataReservationFormShared`, `SerateList.module.css` e `club.module.css` in `src/modules/club/{reservations/ui,ui}`); le 4 fixture di violazione in `__lint-fixtures__` fanno scattare `no-restricted-imports` nel test `lint-boundaries.test.ts` (5/5, incluso il controllo che provider AI ed eccezione bolla-ocr restino leciti).
- [x] `pnpm build` verde con `import "server-only"` su 85 file (`src/services/*`, `src/repos/*`, `src/db/index.ts`); Vitest e gli script CLI usano lo stub `src/test/stubs/server-only.ts` (alias in `vitest.config.mjs`, `tsconfig.scripts.json` per tsx). Suite 850/850, E2E verde.

**Migrazioni DB.** `0066_entitlements` (additiva, con campi standard e backfill dei moduli per i tenant club). Estensione dell'enum `tenants.status` (solo a livello applicativo su SQLite, perché la colonna non ha CHECK).

**Deliverable.** Entitlement con console admin; stato tenant applicato; `withTenantRoute` su tutte le route tenant; contesto AsyncLocalStorage; matrice di sicurezza generata; regole di confine in error.

**Club rilasciabile.** Sì: nessun cambiamento visibile per gli utenti dei tenant club attivi; si aggiunge la console admin per tenant, piani e moduli. Tag `club-v1.13.0`.

**Rischi e mitigazioni.**

| Rischio | Mitigazione |
|---|---|
| Codemod su 75 route con E2E ancora sottile | Ondate piccole; la porzione di matrice di ogni ondata viene scritta prima del codemod. |
| `serata-stream` sotto il wrapper | Autenticazione solo alla connessione, preservata e coperta da `serata-stream*.integration.test.ts`. |
| Latenza del resolver su SQLite | Cache per richiesta di tenant, membership ed entitlement; misura p95 come criterio. |
| Entitlement disegnati prima del billing | `source = manual` e override gestiti dall'admin; `tenant_subscriptions` arriva solo con Stripe. |

**Stima.** 4 settimane: TS-1.1 circa 7 giorni, TS-1.2 circa 9 giorni, TS-1.3 circa 4 giorni.

---

### TS-2 — AI Gateway v0 e Club pronto per il pilota

| Scheda | |
|---|---|
| Durata stimata | 3 settimane |
| Periodo | 02/11/2026 → 20/11/2026 |
| Prerequisiti | TS-1.1 (feature `ai.*`); TS-1.3 (lint sugli SDK); decisione sull'OCR con provider esterno (02/11/2026) |
| Tag di rilascio | `club-v1.14.0` |

**Obiettivo.** Nessun modulo chiama più Claude direttamente: l'OCR delle bolle (F4 della Roadmap Master) passa dal gateway, con costi, budget, consenso e log per tenant. Si chiudono solo i residui Club che il pilota giudica bloccanti.

**Prerequisiti.** Le feature `ai.*` e il contesto tenant di TS-1 servono al gating; la regola di lint sugli SDK garantisce che la migrazione sia completa. La decisione sull'uso di un provider esterno per dati `confidential` stabilisce se l'OCR resta attivo prima dell'AI locale.

#### TS-2.1 — AI Gateway v0

1. **Struttura del gateway.** **(nuovo)** `src/modules/core/ai/` con `gateway.ts`, `task-registry.ts`, `policy.ts`, `budget.ts`, `pricing.ts`, `ports.ts` (`AiLogSink`, `TenantAiPolicyStore`, `ModelCatalog`), `errors.ts`, `providers/anthropic.provider.ts` e `providers/fake.provider.ts`. L'interfaccia è `aiGateway.run({ tenantId, userId, module, task, input, outputSchema, sensitivity, requestId, idempotencyKey })` e restituisce `{ ok: true, data, aiRequestId, provider, model, usage, costMicros }` oppure `{ ok: false, code, message, aiRequestId }` con codici `AI_DISABLED`, `TASK_NOT_ALLOWED`, `BUDGET_EXCEEDED`, `RATE_LIMITED`, `INPUT_INVALID`, `PROVIDER_UNAVAILABLE`, `TIMEOUT`, `REFUSED`, `OUTPUT_INVALID`, `OUTPUT_TRUNCATED`. Il registro dei task contiene versione del prompt, system prompt, sensibilità di default, tipo di input, limiti di input e output, timeout, catena di chiavi logiche del modello e flag di approvazione umana.
2. **Pipeline in 8 passi (sez. 5 dello schema).** Apertura del log su `ai_requests`; identificazione di tenant e modulo dal contesto; controllo di `tenant_ai_settings`, entitlement `ai.enabled` e del modulo, rate limit e stato del tenant; anonimizzazione del testo se il provider è esterno (in v0 regex per email, telefoni, codice fiscale, P.IVA, IBAN; per le immagini decide il consenso); scelta del modello secondo la policy di sensibilità; chiamata con timeout; validazione zod dell'output; chiusura del log con token, costo, latenza ed esito.
3. **Modelli in configurazione.** **(nuovo)** `config/ai-models.json` mappa chiavi logiche (per esempio `vision.extract.standard`) su provider, model ID, prezzi per milione di token e capacità (`maxImageBytes`, `supportsPdf`); è validato con zod all'avvio da `src/modules/core/ai/model-catalog.ts`, con override tramite `AI_MODELS_CONFIG`. Nessun model ID nel codice. Kill switch globale `AI_GATEWAY_DISABLED`; `.env.example` aggiornato.
4. **Tabelle.** **(nuove)** `ai_requests` (tenant, user, module, task, prompt_version, sensitivity, provider, model, status, error_code, input_hash sha256, input_bytes, token in/out e cache, `cost_micros`, `latency_ms`, attempt, request_id, idempotency_key, output o solo hash secondo la sensibilità, campi standard; indici `(tenant_id, created_at)` e `(tenant_id, task, created_at)`) e `tenant_ai_settings` (`ai_enabled`, `allow_external_confidential` con data e autore del consenso, `monthly_budget_cents`, `budget_mode` soft/hard). L'input non viene mai salvato in chiaro.
5. **Budget, limiti, robustezza.** Prima della chiamata si somma il costo del mese e la stima del caso peggiore: con budget hard si risponde `BUDGET_EXCEEDED`, al superamento dell'80% parte una notifica all'owner tramite `src/services/notifications.service.ts`. Nuovo preset `RATE_LIMITS.aiPerTenantTask` in `src/lib/rate-limit.ts:88-105`. L'adapter imposta timeout di 60 s e `maxRetries: 1` (oggi valgono i default dell'SDK, 600 s e 2 retry) e gestisce `stop_reason`.
6. **Test (nuovi)** `src/test/unit/ai-gateway/{gateway,policy,budget}.test.ts` con `FakeAiProvider` iniettato come già si fa per `@/lib/mailer` e `@/lib/push`.

Criteri di accettazione:

- [x] Unit test con `FakeAiProvider` (28 casi in `src/test/unit/ai-gateway/`): AI disattivata → `AI_DISABLED`; budget hard superato → `BUDGET_EXCEEDED`; 529 del provider → `PROVIDER_UNAVAILABLE`; `stop_reason = max_tokens` → `OUTPUT_TRUNCATED`; più consenso (`AI_CONSENT_REQUIRED`), restricted fail-closed, anonimizzazione, replay idempotente, rate limit, soglia budget 80% con notifica owner; ogni chiamata scrive apertura+chiusura su `ai_requests` con costo in micro-dollari.
- [x] `git grep -n "@anthropic-ai/sdk" -- src` restituisce solo `src/modules/core/ai/providers/anthropic.provider.ts`, `src/services/bolla-ocr.service.ts` (migra in TS-2.2) e la fixture di violazione `__lint-fixtures__/club-importa-sdk.ts` che tiene viva la regola lint.

#### TS-2.2 — OCR bolle (F4) via gateway

1. **Task e service.** **(nuovo)** `src/modules/core/ai/tasks/inventory-ddt-extract.task.ts` definisce il task `inventory.ddt_extract` con sensibilità `confidential`, il prompt versionato ricavato da `SYSTEM_PROMPT` (`src/services/bolla-ocr.service.ts:111-165`) e lo schema `BollaPreviewSchema` (`:93-104`). `bolla-ocr.service.ts` non importa più l'SDK (`:1`, `:172-181`, `:247`): chiama `aiGateway.run` e mappa i codici del gateway sui codici di dominio. `@anthropic-ai/sdk` viene aggiornato dalla 0.32.1 (`package.json:40`) a una versione con structured outputs, confinata nell'adapter; il parsing manuale (`:291-303`, `:336-343`) lascia il posto all'output vincolato, con zod come seconda validazione, e `max_tokens` viene dimensionato sulle 200 righe ammesse dallo schema.
2. **Route.** `src/app/api/club/[clubSlug]/stock-loads/ocr/route.ts` passa sotto `withTenantRoute({ module: 'club', feature: 'club.ocr_bolle', rateLimit: 'aiPerTenantTask' })`; il messaggio d'errore del provider (`:99-103`) non viene più inoltrato al client ma a `reportError`; il MIME type viene verificato lato server. Nuova colonna nullable `stock_loads.ai_request_id`: `StockListClient.tsx` (`applyOcrToForm`, `:431-494`) la invia al `POST /api/club/[clubSlug]/stock-loads` e l'audit `stock_load.created` (`src/services/stock-loads.service.ts:426-440`) la registra.
3. **Client OCR.** `src/app/app/club/[clubSlug]/magazzino/stock/ocrClient.ts` elabora fino a 5 pagine del PDF (oggi solo `getPage(1)`, `:99`) e ridimensiona le immagini a un lato lungo di circa 1568 px, riducendo token e costi.
4. **Consenso e privacy.** Impostazione `allow_external_confidential` nelle impostazioni del tenant (**(nuova)** pagina `src/app/app/club/[clubSlug]/impostazioni/ai/`); `src/app/(legal)/privacy/page.tsx:148-167` elenca il provider AI e i trasferimenti extra-UE; DPA con il provider e opzione di non utilizzo dei dati per l'addestramento.
5. **Eval set.** **(nuovo)** `evals/ddt/` con 30 DDT reali anonimizzati forniti dal pilota e risultati attesi, più uno script offline (fuori CI, perché ha un costo) che misura l'accuratezza per riga su quantità, unità di misura e prezzo per ciascun modello candidato. L'esito va in `evals/ddt/REPORT.md` e guida la scelta del modello in `config/ai-models.json`. L'abbinamento ai prodotti resta deterministico (`src/services/bolla-product-match.service.ts`) e fuori dal gateway.

Criteri di accettazione:

- [x] `stock-loads-ocr-route.integration.test.ts`: successo con `aiRequestId` nella risposta (e `suggestedCategory` per riga), senza consenso → 403 `AI_CONSENT_REQUIRED`, budget → 429 `BUDGET_EXCEEDED`. Suite 886/886.
- [ ] `evals/ddt/REPORT.md` ≥ 85%: **in attesa dei 30 DDT reali dal pilota** (rischio previsto dalla scheda). Script, formato campioni e atteso del DDT di sviluppo 2568 pronti in `evals/ddt/`; l'estrazione manuale della stessa bolla ha dato 37/37 righe corrette. La scelta del modello resta provvisoria (Sonnet standard, Haiku economy in catena).
- [x] Eccezione rimossa da `eslint.config.mjs`, lint verde; `git grep "@anthropic-ai/sdk" -- src` restituisce SOLO l'adapter (`anthropic.provider.ts` + suo import helper) e la fixture lint: `bolla-ocr.service.ts` non importa più l'SDK.

#### TS-2.3 — Residui Club bloccanti per il pilota

1. **Triage con il pilota** dei residui della Roadmap Master: F1 (B.10 UI tavoli extra, B.11 dettaglio serata a 5 sezioni, B.13 filtri archivio), F2, F5 (editor menu avanzato), F6 (G.3 una lista per evento, G.8 storico ingressi del cliente). Ogni voce riceve l'etichetta "bloccante" o "non bloccante", registrata nel §7.1.
2. **F2 multi-piantina.** UI della serata multi-stanza basata sul modello già introdotto da `drizzle/0065_floorplan_multiroom.sql`, con selettore della stanza nella vista live (`src/app/app/club/[clubSlug]/serate/[eventId]/`, `src/components/floor-plan/LiveFloorplanView.tsx`). Seed del platform admin nel seed E2E e `data-testid` stabili sul flusso admin piantina; rimozione del `test.fixme` in `e2e/floorplan-flow.spec.ts:43`.
3. **Solo i bloccanti, con un tetto.** Si implementano soltanto i residui F1, F5 e F6 etichettati bloccanti, al massimo 2 oltre alla serata multi-stanza, nei 4 giorni dell'epica; gli altri entrano nel backlog di TS-5.1. Se il pilota ne indica di più, prima di iniziare si registra lo slittamento nella tabella di avanzamento con la nuova data di fine di TS-2 e l'effetto sul go-live.

**Esito del triage (29/09/2026, per iscritto dal pilota).** Nessuna delle voci F1/F5/F6 è stata indicata come bloccante: vanno nel backlog di TS-5.1 (G.8 in TS-6.3), vedi §7.1. Il pilota ha invece dichiarato bloccante l'esperienza magazzino nel suo complesso: «è lenta poco intuitiva e non funziona come dovrebbe», inventario in 1h30 contro l'ora del foglio Excel e un obiettivo di 15 minuti, e «gli ordini non sono presenti anche se ho caricato le bolle» (le bolle stavano sotto Magazzino → tab "Stock", mentre la voce "Ordini" della sidebar sono gli ordini ai tavoli della serata). Conseguenze: (a) i 2 bloccanti implementati in TS-2.3 sono i fix di wayfinding — voce sidebar "Ordini serata", tab magazzino rinominata "Bolle e carichi", rimando incrociato dalla pagina Ordini serata; (b) la sostanza (conta rapida, distinta, proposte d'ordine per fornitore) è TS-2.4, che parte subito con priorità sul punto 3 (inventario conta rapida, obiettivo 15 minuti).

Criteri di accettazione:

- [x] `pnpm test:e2e` verde con il flusso admin piantina e la serata multi-stanza, senza alcun `test.fixme`. *(29/09/2026: 3/3 verdi, `test.fixme` rimosso)*
- [x] Lista dei residui approvata per iscritto dal pilota. *(29/09/2026, esito registrato sopra e nel §7.1)*

#### TS-2.4 — Magazzino intelligente (standard bar, distinta di prelievo, proposte d'ordine)

Origine: requisiti raccolti dal pilota il 23/09/2026 (Bohemia): zero configurazione manuale, rifornimento dei bar sugli standard, proposte d'ordine multi-orizzonte, tutto con export brandizzati. I punti 1-5 sono deterministici (medie di consumo, niente AI); solo l'aggiustamento degli standard (punto 6) passa dall'AI Gateway, nel rispetto di G-08.

1. **Standard per zona.** **(nuova)** tabella `zone_product_standards` (campi standard, `tenant_id`, `zone_id`, `product_id`, `standard_qty`; unique parziale su `zone_id, product_id` WHERE `deleted_at IS NULL`, indici tenant-first). UI in Magazzino → Zone: quantità standard per prodotto per ogni bar. La cambusa è zona sorgente per i tavoli e resta esclusa dal rifornimento automatico.
2. **Distinta di prelievo.** **(nuove)** `pick_lists` e `pick_list_items` (stato per riga). Dopo un carico o un inventario: delta = standard − giacenza della zona, arrotondato al pack. Il magazziniere spunta ogni riga e solo alla spunta si registra il movimento magazzino→zona (transazione, idempotenza per riga): le giacenze riflettono sempre la realtà fisica, mai il piano.
3. **Inventario conta rapida.** Flusso di conta per zona utilizzabile da PC e telefono: un prodotto per riga, tastierino numerico, avanti/indietro, riepilogo delle differenze prima della conferma; gli scostamenti diventano movimenti di rettifica con motivo `inventory`. Progettata per personale non tecnico a fine serata.
4. **Proposte d'ordine.** Dopo l'inventario: consumo medio per prodotto sul periodo scelto (settimana, mese, bimestre) meno la giacenza totale → proposta raggruppata per fornitore (dedotto dallo storico `stock_loads.supplier_name` per prodotto). L'utente modifica e conferma; nessun invio automatico (G-08).
5. **Export brandizzati.** PDF di distinte e ordini con logo del tenant e logo Tavò, dicitura "Generato da Tavò" (base `src/lib/reports/pdf-builder.ts`); testo pronto da incollare per l'invio al fornitore.
6. **Aggiustamento standard via AI (dopo TS-2.1).** Task `inventory.par_adjust` sul gateway: dopo un numero minimo di serate propone nuovi standard dai consumi reali; applicazione solo su conferma esplicita, con audit e `ai_request_id`.

Criteri di accettazione:

- [x] **(nuovo)** test di integrazione `pick-lists`: delta corretto (pack incluso), spunta → movimento registrato, doppia spunta idempotente, cambusa mai destinataria automatica. *(29/09/2026: `magazzino-intelligente.integration.test.ts`)*
- [x] Inventario con scostamenti → rettifiche registrate e visibili nei movimenti. *(29/09/2026: conta rapida per zona con conferma tutto-o-niente; rettifiche ADJUSTMENT reason INVENTARIO in Movimenti)*
- [x] Con 2 carichi e 1 inventario nello storico, la proposta d'ordine produce quantità coerenti col consumo medio, raggruppate per fornitore, sui 3 orizzonti. *(29/09/2026: il consumo include anche gli scostamenti d'inventario, rotture e omaggi — il pilota oggi non usa gli ordini ai tavoli e le sole ORDER_CONSUMED sottostimerebbero; ERRORE_CARICO escluso)*
- [x] PDF di distinta e ordine con entrambi i loghi. *(29/09/2026 con deviazione registrata: il pdf-builder è solo testo, quindi wordmark TAVÒ + nome del locale + «Generato da Tavò» in testa, tra le sezioni e in coda; il logo grafico del tenant richiede l'upload file di TS-4.2 — oggi non esiste nemmeno il campo)*

Nota di attuazione (29/09/2026): punto 6 realizzato come task `inventory.par_adjust` (confidential, `text.standard`, requiresHumanApproval) con guardia «almeno 3 serate con consumi» (giorni distinti con uscite negli ultimi 60 giorni), proposta filtrata sui soli prodotti reali e applicazione via PUT standards con `aiRequestId` in audit (`zone_standards.ai_applied`). L'ordine delle tab Magazzino è stato rivisto: Catalogo, Zone, Bolle e carichi, Inventario, Distinte, Ordini fornitori, Movimenti, Alert, Report, Categorie, Litraggi.

**Migrazioni DB.** Tabelle `ai_requests` e `tenant_ai_settings` (additive, con campi standard); colonna `stock_loads.ai_request_id`; tabelle `zone_product_standards`, `pick_lists` e `pick_list_items` (additive, con campi standard).

**Deliverable.** AI Gateway v0 con adapter Anthropic e provider fake; catalogo modelli in configurazione; OCR bolle via gateway con consenso, budget e log; informativa privacy aggiornata; eval set DDT con report; UI serata multi-stanza; E2E senza `fixme`; standard per zona, distinte di prelievo, inventario conta rapida e proposte d'ordine con export brandizzati (TS-2.4).

**Club rilasciabile.** Sì: l'OCR è attivo solo per i tenant con la feature e il consenso, gli altri compilano il carico a mano come oggi; la serata supporta più stanze. Tag `club-v1.14.0`.

**Rischi e mitigazioni.**

| Rischio | Mitigazione |
|---|---|
| I DDT reali arrivano in ritardo dal pilota | Richiesta dei documenti già nella LOI (TS-0.4); in attesa si usa l'eval con i DDT di sviluppo e la scelta del modello resta provvisoria. |
| Breaking change nell'upgrade dell'SDK da 0.32.1 | Cambiamenti confinati nell'adapter e coperti dai test con provider fake. |
| Accuratezza sotto soglia, con minore valore commerciale | Conferma umana già nel flusso; parser per fornitore in TS-5.1; modello cambiabile da configurazione. |
| Il triage allunga la fase | Timebox di 2 giorni per il triage e massimo 2 residui bloccanti implementati; ciò che non è bloccante va in TS-5.1 senza discussione, e ogni residuo bloccante in più comporta uno slittamento registrato prima di iniziare. |

**Stima.** 4 settimane e mezza: TS-2.1 circa 6 giorni, TS-2.2 circa 5 giorni, TS-2.3 circa 4 giorni, TS-2.4 circa 7 giorni. Con un secondo sviluppatore TS-2 procede in parallelo a TS-3.1.

---

### TS-3 — PostgreSQL: data access async, schema pg con campi standard, ETL

| Scheda | |
|---|---|
| Durata stimata | 7 settimane di lavoro effettivo |
| Periodo | 23/11/2026 → 22/01/2027 (lavoro 23/11–18/12 e 04/01–22/01; pausa natalizia 21/12/2026–01/01/2027) |
| Prerequisiti | TS-0.2; TS-1.2 (contesto AsyncLocalStorage); decisioni su provider PG e naming (23/11/2026) |
| Tag di rilascio | `club-v1.15.0` (Club su PostgreSQL) |
| Vincolo | Freeze delle feature Club per tutta la fase: solo hotfix |

**Obiettivo.** Portare il Club su PostgreSQL prima che arrivino i dati reali del pilota: codice asincrono e indipendente dal driver, schema pg-core con separazione logica per area (sez. 3 dello schema) e campi standard nati nello schema nuovo, test su PostgreSQL, ETL e cutover provati su un PostgreSQL gestito di staging predisposto in questa fase (l'ambiente applicativo completo di staging e produzione nasce solo in TS-4.1).

**Prerequisiti.** Il DB di test creato dalle migrazioni (TS-0.2) è la rete di sicurezza del refactor; il contesto AsyncLocalStorage (TS-1.2) serve a valorizzare `created_by` e `updated_by` senza cambiare la firma dei repository. Le decisioni su provider PostgreSQL e namespace delle tabelle vanno prese entro l'inizio della fase.

#### TS-3.1 — Data access async

1. **Client unico.** **(nuovo)** `src/db/client.ts` con una factory unica del client, un helper `runInTransaction(async (tx) => …)` e `mapDbError()` che traduce sia i codici SQLite (`SQLITE_CONSTRAINT_*`) sia quelli PostgreSQL (23505 unique, 23503 foreign key, 23514 check) in errori di dominio. `mapDbError` sostituisce i 5 controlli sparsi su `SQLITE_CONSTRAINT`: `src/lib/idempotency.ts:57`, `src/services/event.service.ts:101`, `src/app/api/formats/route.ts:123`, `src/app/api/locations/route.ts:150` e `src/services/auth.service.ts:727`. Una regola di lint vieta `sqliteDb` e `better-sqlite3` fuori da `src/db`.
2. **Passo intermedio con `@libsql/client`.** Il driver asincrono su file SQLite permette di rendere tutto il codice async prima del cambio di dialetto. Si riscrivono le 35 `sqliteDb.transaction` sincrone in 15 file (8 in `src/services/event-orders.service.ts`, 5 in `event.service.ts`, 4 in `requests.service.ts`, 3 in `stock-loads.service.ts`, poi `src/repos/menu-items.repo.ts`, `src/repos/warehouse-stock.repo.ts`, `global-floorplan-materialization.service.ts` e altri) e le 183 chiamate `.prepare()` con il query builder Drizzle; si eliminano le 10 funzioni `*Sync` (`event-order-items.repo.ts`, `event-orders.repo.ts`, `menus.repo.ts`, `stock-movements.repo.ts`); si usa `returning` al posto di `result.changes` e `lastInsertRowid`.
3. **Pagine RSC senza SQL.** Le query delle 8 pagine che oggi usano `sqliteDb.prepare` passano nei service: `src/app/app/club/[clubSlug]/page.tsx:13-40`, `src/app/app/admin/page.tsx`, `admin/clubs/page.tsx`, `admin/users/page.tsx`, `src/app/app/personal/page.tsx`, `personal/liste/page.tsx`, `personal/liste/unisciti/page.tsx`, `personal/liste/unisciti/[clubSlug]/page.tsx`.
4. **Portabilità del SQL.** `strftime` in `src/services/warehouse-reports.service.ts:80-83` diventa un'espressione portabile (poi `date_trunc`/`to_char`); `COLLATE NOCASE` (`personal/liste/unisciti/page.tsx:26`) diventa confronto su `lower()`; si eliminano i circa 21 letterali booleani `=0`/`=1` e il `PRAGMA table_info` a runtime in `global-floorplan-materialization.service.ts:11`.

Criteri di accettazione:

- [ ] `git grep -nE "sqliteDb|\.prepare\(" -- src ":!src/test" ":!src/db"` non restituisce righe.
- [ ] `pnpm test:integration` e `pnpm test:e2e` verdi sul driver libsql.

#### TS-3.2 — Schema pg-core e modello dati target

1. **Schema per area.** **(nuovo)** `src/db/schema/{platform,core,club}/*.ts` in `drizzle-orm/pg-core` con `pgSchema('platform' | 'core' | 'club')` e `drizzle.config.ts` con dialect `postgresql`. Mappature: timestamp → `timestamptz` tramite un `customType` che restituisce stringhe ISO (così i contratti TypeScript e i circa 135 usi di `toISOString()` non cambiano); colonne `*_json` → `jsonb`; le 20 colonne boolean → `boolean` nativo; enum applicativi → CHECK; indici con `tenant_id` come prima colonna e indici espliciti sulle foreign key; indice parziale `is_main_warehouse = true` al posto di `= 1` (`src/db/schema.ts:590`). La collocazione di ogni tabella è in Appendice A.
2. **Campi standard nativi.** Colonne nullable `created_by`, `updated_by`, `updated_at` e `deleted_at` sulle tabelle importanti, valorizzate da `$defaultFn` e `$onUpdate` leggendo il contesto AsyncLocalStorage. Sono esclusi i ledger append-only (`stock_movements`, `audit_log`, `login_history`) e i token con scadenza. Il comportamento di soft delete (filtri e unique parziali) arriva in TS-6.3.
3. **Correzioni del modello.** `tenant_id` aggiunto a `event_order_items` e `stock_load_items` (backfill dal padre); colonna `version` intera su `event_table_live` al posto del lock ottimistico basato sull'uguaglianza di stringa di `updated_at` (`src/repos/event-table-live-writes.internal.ts:197-228`), come già fa `event_orders.version`.
4. **Organizzazioni e verticali.** **(nuova)** tabella `platform.organizations` (`name`, `legal_name`, `vat_number`, `billing_email`), `tenants.organization_id` nullable, `locations.vertical` (club, restaurant, hotel o null) al posto di `kind` testuale. `table_requests` (deprecata, 0 usi) e `pending_signups` (repo mai importato) non vengono portate. Prima di scrivere le tabelle delle piantine si decide quale tra `floorplan_templates` e `global_floorplan_layouts` resta.
5. **Niente tenant `personal` né ruolo `customer`.** L'area personale lavora su `user_id`. Si riscrivono i fallback di login e di `me()` (`src/services/auth.service.ts:234-253`, `499-507`), la verifica email che oggi crea il tenant personal (`:658-710`), il signup OAuth (`:894-922`) in modo che i due percorsi producano lo stesso stato, `src/lib/space-switch.ts` e `src/app/app/page.tsx:53-61`.

Criteri di accettazione:

- [ ] **(nuovo)** `src/test/integration/standard-fields.integration.test.ts`: create e update eseguiti via API valorizzano `created_by` e `updated_by` con l'utente della sessione.
- [ ] **(nuovo)** test di parità del signup: registrazione via email e via OAuth producono lo stesso stato utente, senza tenant `personal`.
- [ ] Le migrazioni PostgreSQL applicate a un DB vuoto sono verdi in CI.

#### TS-3.3 — Test su Postgres e concorrenza

1. **Test su PGlite.** `src/test/integration/vitest-setup.ts` usa PGlite in-process con le migrazioni PostgreSQL applicate da zero e il seed TypeScript di TS-0.2. Un job CI settimanale **(nuovo)** esegue la stessa suite su Postgres reale in un service container, per verificare le differenze con PGlite.
2. **Invarianti di concorrenza.** Con SQLite c'era un solo writer seriale; su PostgreSQL in `READ COMMITTED` la riserva di stock (`quantity - qty_reserved` in `src/repos/warehouse-stock.repo.ts` e `src/services/event-orders.service.ts`) e il vincolo "una sola serata aperta per tenant" (`events`) usano `UPDATE` condizionali o `SELECT … FOR UPDATE`. **(nuovo)** `src/test/integration/concurrency.integration.test.ts`.

Criteri di accettazione:

- [ ] `pnpm test:integration` verde su PGlite e, nel job settimanale, su Postgres reale.
- [ ] 20 ordini paralleli sullo stesso prodotto non portano `warehouse_stock` sotto zero.

#### TS-3.4 — ETL e cutover provati

1. **Script ETL.** **(nuovi)** `scripts/etl-sqlite-to-pg.ts` e `scripts/etl-verify.ts`: lettura SQLite in sola lettura; caricamento in ordine topologico delle foreign key; conversione di epoch ms e stringhe ISO in `timestamptz`; gestione dei JSON non validi e degli id non UUID (per esempio `integration-fallback-user`) e del `tenant_id = ''` in `idempotency_keys`; backfill di `updated_at = created_at` e di `created_by` da `created_by_user_id`, `actor_user_id` o `requested_by_user_id`; mappatura dei vecchi nomi tabella sui nuovi; verifica di conteggi e checksum per tabella.
2. **Runbook.** **(nuovo)** `docs/ops/cutover-pg.md`: due dry-run sul PostgreSQL di staging (punto 4), freeze delle scritture, backup SQLite, ETL, smoke test ed E2E su PG, switch di `DATABASE_URL`, piano di rollback con il file SQLite intatto.
3. **Script operativi.** `scripts/verify-db.ts`, `scripts/cleanup-users.ts` (`:92-105`), `scripts/wipe-discoteche.ts` (`:88-98`) e `scripts/backup-db.ts` vengono riscritti su `information_schema`, `pg_constraint` e `pg_dump`.
4. **Staging dati minimo, da predisporre prima dei dry-run.** Un'istanza PostgreSQL gestita in UE presso il provider scelto con D-06, separata da quella futura di produzione e con segreti solo nell'ambiente, su cui girano ETL e dry-run. L'app si avvia contro questo database in locale o in un job CI (`pnpm build` + `next start` con `DATABASE_URL` di staging) per smoke ed E2E; il Dockerfile e l'ambiente applicativo di staging arrivano in TS-4.1, che riusa la stessa istanza.

Criteri di accettazione:

- [ ] `scripts/etl-verify.ts` non rileva differenze su 2 dry-run consecutivi eseguiti sul PostgreSQL gestito di staging; smoke ed E2E verdi con l'app avviata contro quel database.
- [ ] Rollback a SQLite provato e completato in meno di 15 minuti.

**Migrazioni DB.** Nuova baseline PostgreSQL (in una cartella di migrazioni dedicata al dialetto) con schemi `platform`, `core`, `club`, campi standard, `tenant_id` nelle tabelle figlie, `event_table_live.version`, `organizations`, `locations.vertical`; senza `table_requests`, `pending_signups` e dati `personal`/`customer`. Le migrazioni SQLite restano in archivio in sola lettura come riferimento per l'ETL.

**Deliverable.** Codice interamente asincrono; schema pg-core per area; suite su PGlite e job su Postgres reale; script ETL con verifica; runbook di cutover e rollback provato; script operativi portati.

**Club rilasciabile.** Sì: fino a fine fase il Club resta su SQLite con codice già async; a fine fase gira su PostgreSQL (istanza gestita di staging, con l'app avviata in locale o in CI), e il cutover di produzione avviene in TS-4.1. Tag `club-v1.15.0`.

**Rischi e mitigazioni.**

| Rischio | Mitigazione |
|---|---|
| Il lavoro reale è di 5-8 settimane | Freeze delle feature Club (solo hotfix); passo libsql per spezzare il rischio. Se si sfora il 22/01/2027, fallback 1:1 senza `pgSchema` (rinomina con `ALTER TABLE … SET SCHEMA` in TS-6) e go-live spostato al massimo di 2 settimane. |
| Invarianti di concorrenza da rivedere con `READ COMMITTED` | `concurrency.integration.test.ts` e revisione mirata di stock, versioni e serata aperta. |
| Differenze tra PGlite e Postgres reale | Job CI settimanale su Postgres reale; RLS ed estensioni verificate solo lì. |
| Pausa natalizia a metà fase | TS-3.1 e buona parte di TS-3.2 prima della pausa; i dry-run ETL dopo. |

**Stima.** 7 settimane: TS-3.1 circa 2,5 settimane, TS-3.2 circa 2 settimane, TS-3.3 circa 1 settimana, TS-3.4 circa 1,5 settimane.

---

### TS-4 — Cloud UE e go-live pilota Tavo x Club

| Scheda | |
|---|---|
| Durata stimata | 4 settimane |
| Periodo | 25/01/2027 → 19/02/2027; prima serata reale (M1) il 27/02/2027 |
| Prerequisiti | TS-3; LOI del pilota; dominio canonico deciso (04/01/2027) |
| Tag di rilascio | `club-v2.0.0` (go-live del pilota; la major segnala il passaggio a PostgreSQL e cloud) |

**Obiettivo.** Mettere il Club in produzione su cloud UE in configurazione single-instance, con PostgreSQL gestito, object storage, osservabilità, backup off-site, security review e i requisiti F9 necessari al pilota.

**Prerequisiti.** Codice su PostgreSQL con ETL provato (TS-3); LOI firmata con perimetro e data; dominio canonico deciso prima di configurare OAuth e SMTP di produzione.

#### TS-4.1 — Deploy e CD

1. **Container.** **(nuovo)** `Dockerfile` con build `output: 'standalone'` (da aggiungere in `next.config.mjs`) e runtime Node persistente, necessario per lo stream SSE e, da TS-5.4, per il worker. Deploy su PaaS a container in regione UE con ambienti `staging` e `prod` separati e segreti gestiti per ambiente.
2. **Database.** PostgreSQL gestito in UE con PITR: l'istanza di staging esiste già da TS-3.4 e si aggiunge quella di produzione; cutover di produzione eseguito secondo `docs/ops/cutover-pg.md` (TS-3.4).
3. **Continuous delivery.** **(nuovi)** workflow in `.github/workflows/`: deploy automatico su staging a ogni merge su `main`, deploy in produzione da tag `club-v*`, `restaurant-v*` o `hotel-v*` (l'immagine del monolite è una sola: il prefisso indica il verticale che motiva il rilascio), migrazioni applicate nello step di release prima dello switch del traffico.
4. **Dominio e servizi esterni (J.6).** Dominio canonico con SSL; redirect URI OAuth di produzione per i provider di `src/lib/oauth/providers.ts`; SMTP di produzione in `src/lib/mailer.ts`.

Criteri di accettazione:

- [ ] Un tag `club-vX.Y.Z` esegue il deploy in produzione con migrazioni applicate e `GET /api/health` → 200; un tag con un prefisso non previsto non avvia alcun deploy.
- [ ] Restore PITR su un'istanza nuova provato e cronometrato, con il tempo registrato nel runbook.

#### TS-4.2 — Object storage

1. **Porta e tabella.** **(nuovo)** `src/modules/core/files/storage-port.ts` con driver `local` (sviluppo e test) e S3-compatibile (produzione); **(nuova)** tabella `core.files` (`tenant_id`, `module`, `entity_type`, `entity_id`, chiave `tenants/<tenantId>/...`, `mime`, `size`, `checksum`, `visibility`, campi standard). Prima di ogni scrittura la porta applica `checkLimit('storage.max_mb')` sulla somma di `size` del tenant (TS-1.1).
2. **Migrazione degli usi esistenti.** La route `src/app/api/club/[clubSlug]/products/[productId]/image/route.ts` (`:21-22`, `:100-128`) scrive tramite la porta invece che in `public/uploads/products`; `products.image_url` (`src/db/schema.ts:416`) diventa `file_id`; `public_club_profiles.logo_asset_id` (`:258`) e `floorplans.background_image` (`:181`) puntano a `core.files`. I file sono serviti con URL firmati o da una route proxy che verifica la membership. Script di migrazione dei file già presenti in `public/uploads/products`.

Criteri di accettazione:

- [ ] Un'immagine del tenant A richiesta con la sessione del tenant B → 403; nessuna scrittura in `public/uploads` (regola di lint attiva).
- [ ] Le immagini sopravvivono a un redeploy in staging; un upload che supera `storage.max_mb` riceve 409 `LIMIT_REACHED`.

#### TS-4.3 — Osservabilità, backup, sicurezza (F8)

1. **Errori e log.** `@sentry/nextjs` collegato a `src/instrumentation.ts` e `src/lib/error-reporter.ts` (rimuovendo il sink su `data/errors.log`, `:52-62`); logger strutturato (pino) su stdout con `requestId`, `tenantId` e `userId` presi dal contesto AsyncLocalStorage; **(nuovo)** `src/app/api/health/route.ts` con controllo di DB e storage; uptime monitor e status page (J.10).
2. **Backup e DR (I.9).** `pg_dump` cifrato ogni notte verso un bucket di object storage UE di un secondo provider (o almeno di una regione diversa da quella del database), come backup off-site secondario in aggiunta al PITR del provider; restore drill mensile schedulato con verifica automatica; backup dell'object storage. Server propri non esistono in questa fase: un backup secondario on-premise si valuta solo in TS-10.3, se la decisione D-14 porta a infrastruttura propria.
3. **Hardening HTTP.** CSP, HSTS, `frame-ancestors` e `Referrer-Policy` tramite `headers()` in `next.config.mjs`; verifica di `Origin`/`Sec-Fetch-Site` sulle mutazioni autenticate da cookie dentro `withTenantRoute`; IP del client letto solo da un proxy fidato in `src/lib/rate-limit.ts:81-85`.
4. **Review e profiling.** Security review cross-tenant e JWT basata sulla matrice di TS-1.2 (I.7), con report **(nuovo)** in `docs/security/`; profiling di `live-tables`, `event-orders` e SSE (I.11) su una serata realistica.

Criteri di accettazione:

- [ ] Un errore forzato in staging compare in Sentry con `tenantId` e `requestId`.
- [ ] Il report della security review non ha finding high o critical aperti.

#### TS-4.4 — Release pilota (F9)

1. **E2E su build di produzione.** Playwright avviato su `pnpm build` + `next start` con i flussi: login; serata completa (prenotazione → live → ordine → chiusura → analytics); OCR con `FakeAiProvider`; modulo inattivo; onboarding assistito del tenant.
2. **Requisiti di release.** Performance budget J.5 (LCP < 2,5 s, CLS < 0,1) misurato su una serata realistica e registrato in `docs/PWA_PERFORMANCE_BUDGET.md`; cookie banner J.7; privacy e termini definitivi (`src/app/(legal)/`); template email comuni J.9.
3. **Testi neutri di piattaforma (minimo).** Il titolo in `src/app/layout.tsx:19` ("Sistema operativo per la nightlife") e nome e descrizione in `public/manifest.webmanifest:2-4` ("Gestionale serate", "Gestionale per locali e discoteche") passano a un posizionamento di piattaforma; la PWA staff resta installabile e fa da ponte verso F11.
4. **Onboarding e operatività.** Configurazione del tenant pilota (sedi, staff, device PIN su `/dispositivo`, menu, magazzino); **(nuovo)** `docs/ops/runbook-serata.md` con reperibilità notturna, contatti, procedura di escalation e fallback cartaceo.

Criteri di accettazione:

- [ ] Almeno 5 flussi E2E verdi in CI contro la build di produzione.
- [ ] `git grep -niE "nightlife|gestionale serate|locali e discoteche" -- src/app/layout.tsx public/manifest.webmanifest` non restituisce righe.
- [ ] Prima serata reale (27/02/2027) chiusa senza incidenti Sev1.

**Migrazioni DB.** Tabella `core.files`; `products.image_url` → `file_id` (con migrazione dei file); riferimenti di `logo_asset_id` e `background_image` a `core.files`. Cutover dei dati di produzione da SQLite a PostgreSQL.

**Deliverable.** Ambienti staging e prod su cloud UE; CD da tag; PostgreSQL gestito con PITR e backup off-site; object storage; Sentry, log strutturati, health check, uptime e status page; header di sicurezza; report di security review; runbook di serata; tenant pilota configurato.

**Club rilasciabile.** Tavo x Club in produzione su cloud UE per il locale pilota (release pilota), con PITR, backup off-site e monitoring. Tag `club-v2.0.0`.

**Rischi e mitigazioni.**

| Rischio | Mitigazione |
|---|---|
| Prima esperienza ops del team, con possibili incidenti di notte | Runbook di serata, reperibilità definita, fallback cartaceo, deploy mai nel weekend. |
| Single-instance fino a TS-6.5 (bus SSE e rate limit in memoria) | Healthcheck con restart automatico, PITR e restore drill, deploy fuori dall'orario delle serate. |
| Lock-in sul PaaS | Solo Docker e variabili d'ambiente standard; nessun servizio proprietario nel codice applicativo. |
| Il go-live a fine febbraio perde parte della stagione invernale | Decisione sul pilota anticipato entro il 02/10/2026 (§8). |

**Stima.** 4 settimane: TS-4.1 circa 6 giorni, TS-4.2 circa 4 giorni, TS-4.3 circa 5 giorni, TS-4.4 circa 5 giorni.

---

### TS-5 — Pilota in esercizio: ricavi, RLS, permessi, worker

| Scheda | |
|---|---|
| Durata stimata | 7 settimane di effort netto; circa 9,5 settimane di calendario con la riserva del 20-30% per il supporto del pilota (§4.6) |
| Periodo | 22/02/2027 → 09/04/2027; milestone M2 il 09/04/2027 |
| Prerequisiti | TS-4 con il pilota in produzione |
| Tag di rilascio | `club-v2.1.0` |
| Ordine interno | TS-5.2 (RLS) precede l'attivazione del secondo tenant prevista in TS-5.1 |

**Obiettivo.** Trasformare il pilota in un cliente pagante e attivare 2-3 club, costruendo il Core che l'uso reale richiede: RLS prima del secondo tenant, permessi granulari, billing, notifiche e audit affidabili.

**Prerequisiti.** Pilota attivo in produzione, da cui arrivano le priorità del triage e la validazione dei cambi di ruolo e permessi.

#### TS-5.1 — Loop pilota e crescita Club

1. **Triage settimanale** con il pilota. Backlog dei residui non bloccanti di F1, F5 e F6 (TS-2.3); report PDF del magazzino a fine serata basato su `src/lib/reports/pdf-builder.ts` e `src/services/warehouse-reports.service.ts`; parser OCR per i fornitori più frequenti.
2. **Onboarding self-service (J.8).** Il percorso `src/app/app/affiliazione/page.tsx` → `POST /api/affiliations/request` crea direttamente un tenant in stato `trial` con piano e modulo `club`, senza passaggi manuali; il platform admin mantiene la possibilità di sospendere dalla console di TS-1.1.
3. **Metriche di adozione** per feature, aggregate per tenant e prive di dati personali, per decidere le priorità. Il 20-30% della capacità è riservato al supporto.

Criteri di accettazione:

- [ ] Almeno 1 tenant club in più del pilota attivato in produzione tramite self-service (dopo la chiusura di TS-5.2); il terzo club attivo è il gate di misura per l'avvio di TS-6 (§6.3) e non blocca la chiusura di questa epica.
- [ ] Rilasci settimanali, tutti con CI verde.

#### TS-5.2 — RLS prima del secondo tenant

1. **Ruoli database.** Ruolo applicativo non owner e senza `BYPASSRLS`; policy `tenant_id = current_setting('app.tenant_id')` su tutte le tabelle con `tenant_id`.
2. **Contesto per transazione.** `runInTransaction` (`src/db/client.ts`) esegue `SET LOCAL app.tenant_id` e `SET LOCAL app.user_id` (o l'equivalente `set_config(..., true)`) leggendo il contesto AsyncLocalStorage. Un ruolo di servizio separato, con policy dedicate, copre platform admin, worker, directory pubblica `/discoteche` (`src/services/public.service.ts`) e area personale basata su `user_id`.
3. **Handle del database per richiesta.** Con `FORCE ROW LEVEL SECURITY` ogni query su tabelle tenant eseguita fuori da una transazione con `SET LOCAL` restituisce 0 righe, quindi anche le letture devono passare dal contesto: `withTenantRoute` apre la transazione con `SET LOCAL` e la espone ai repository tramite AsyncLocalStorage, e i repository usano sempre l'handle del contesto invece del client globale. Per le connessioni SSE lunghe (`serata-stream`) si apre una transazione breve per ogni lettura, mai una transazione tenuta aperta per tutta la durata dello stream. Una regola di lint (o un controllo `git grep` in CI) vieta l'import del client globale del database nelle route e nei service tenant, con eccezioni esplicite per il ruolo di servizio.
4. **Attivazione graduale.** Prima in modalità permissiva in staging con log delle violazioni, poi `FORCE ROW LEVEL SECURITY` in produzione, prima di attivare il secondo tenant.

Criteri di accettazione:

- [ ] **(nuovo)** `src/test/integration/rls.integration.test.ts`, eseguito su Postgres reale: senza `SET LOCAL` una query sulle tabelle tenant restituisce 0 righe; con `app.tenant_id = B` le righe del tenant A non sono visibili.
- [ ] `tenant-route-matrix.integration.test.ts` verde con `FORCE ROW LEVEL SECURITY` attivo.
- [ ] L'intera suite `pnpm test:integration` è verde su Postgres reale con `FORCE ROW LEVEL SECURITY` attivo e con il ruolo applicativo non owner, a dimostrazione che nessuna lettura passa fuori dall'handle per richiesta.

#### TS-5.3 — Registro permessi e ruoli core

1. **Registro in codice.** **(nuovo)** `src/modules/core/permissions/` con chiavi `modulo.risorsa.azione` (`core.members.manage`, `core.audit.read`, `club.events.operate`, `club.live_tables.edit`, `club.orders.send`, `club.revenue.read`, `club.inventory.write`, …) e mappa ruolo → permessi; la parte utilizzabile dai client component (etichette, ruoli assegnabili, oggi importati da `TeamClient` e `TeamOperators`) sta in un file separato senza `server-only`.
2. **Sostituzione dei controlli sparsi.** `withTenantRoute({ permission })` sostituisce i 52 array di ruoli letterali, le copie di `WRITE_ROLES` (25 route e 8 pagine), `FINANCE_READ_ROLES` e le costanti di `src/lib/session.ts:24-117`; la policy degli ordini `src/lib/cambusa/permissions.ts:93-303` viene assorbita come permessi con condizioni di stato, e si aggiunge il controllo di ruolo mancante sulle route `event-orders/*/send|cancel|mark-done`.
3. **Ruoli core e di modulo.** Ruoli core `owner`, `manager`, `accountant`, `cashier`, `staff`; ruoli di modulo `club.pr`, `club.bar`, `club.waiter` e, per lo staff di sicurezza e accoglienza previsto dalla sez. 6 dello schema, `club.security` (porta e check-in) e `club.host` (accoglienza e assegnazione tavoli), che non hanno un equivalente nei ruoli attuali e quindi nascono senza migrazione. Migrazione proposta: `owner → owner`, `manager → manager`, `admin → manager` (da validare col pilota), `cassa → cashier`, `staff → staff + club.waiter`, `cambusa → staff + club.bar`, `pr → staff + club.pr`. Indice univoco parziale `(tenant_id, user_id) WHERE revoked_at IS NULL` sulle membership.
4. **Matrice visibile.** Nella pagina Team (`src/app/app/club/[clubSlug]/team/`) si mostra la matrice dei permessi per ruolo (residuo "multi-tenancy 98%" della Roadmap Master).

Criteri di accettazione:

- [ ] **(nuovo)** `src/test/unit/permission-matrix.snapshot.test.ts`: lo snapshot ruolo × route cambia solo per le differenze elencate nella descrizione della PR.
- [ ] `git grep -n "WRITE_ROLES" -- src/app` e la ricerca di array di ruoli letterali in `src/app` non restituiscono righe.

#### TS-5.4 — Worker, notifiche, audit

1. **Worker e coda.** pg-boss su PostgreSQL con un processo worker separato **(nuovo)** (stessa immagine Docker, comando diverso). Job iniziali: consegna di `notification_outbox` con retry; no-show schedulato per le serate aperte, che sostituisce il calcolo al caricamento pagina (`src/services/reservations.service.ts:1189-1205`, invocato da `serate/[eventId]/page.tsx:90`); prune delle chiavi di idempotenza (oggi `scripts/prune-idempotency-keys.ts` e `src/services/event.service.ts:415-418`); verifica dei backup; retention di `ai_requests`.
2. **Notifiche.** `src/lib/mailer.ts` (10 funzioni con `createTransport` duplicato e template HTML inline) viene diviso in trasporto (**(nuovo)** `src/modules/notifications/email/transport.ts`) e template per modulo; `notifications` (`src/db/schema.ts:1204-1213`) riceve `tenant_id` e `module`; nessun invio SMTP dentro la richiesta (oggi `await sendInviteEmail` in `src/services/members.service.ts:189`).
3. **Audit unico.** **(nuovo)** `src/modules/core/audit/audit.ts` con `audit.record({ action, entity, before, after, meta })` che aggiunge automaticamente `requestId`, `tenantId`, attore, `via` (pin/device), IP, user agent e modulo. Sostituisce le 22 scritture sparse (`pr.service.ts` 5, `products` 3, `requests` 3, `event-orders` 2, `reservations` 2, `event`, `floorplan-requests`, `invites`, `members`, `menus`, `stock-loads`, `auditLog.repo.ts`) e `recordTenantEvent` (`src/services/members.service.ts:76-98`). Gli errori di scrittura non vengono più ingoiati ma inviati a `reportError`.

Criteri di accettazione:

- [ ] Con SMTP irraggiungibile l'email resta in retry e parte al ripristino; `POST` degli inviti risponde senza attendere l'SMTP.
- [ ] `git grep -n "insert(auditLog)" -- src ":!src/modules/core/audit"` e `git grep -n "INSERT INTO audit_log" -- src` non restituiscono righe.

#### TS-5.5 — Billing v1 (F12) e ADR client

1. **Abbonamenti.** Il codice nasce in **(nuovo)** `src/modules/billing/` (modulo `billing` della sez. 8 dello schema), con **(nuova)** tabella `platform.tenant_subscriptions` (stato `trial`, `active`, `past_due`, `canceled`; `source` `manual` o `stripe`; periodo; fine trial) collegata agli entitlement; `src/app/prezzi/page.tsx` legge i piani da `plans` invece del testo statico.
2. **Stripe Billing.** Checkout, portale cliente e **(nuova)** route `src/app/api/webhooks/stripe/route.ts` con verifica della firma e idempotenza sugli eventi; dunning `past_due → suspended`; fattura elettronica SDI tramite provider italiano collegato via webhook.
3. **ADR sui client.** **(nuovi)** ADR F10 (PWA kiosk contro bridge locale o Electron per le stampanti) e ADR F11 (Expo Staff contro PWA) in `docs/adr/`, basati sull'uso reale del pilota.

Criteri di accettazione:

- [ ] Test del webhook: firma non valida → 400; evento duplicato gestito in modo idempotente; `invoice.payment_failed` → tenant `past_due`.
- [ ] Il pilota ha un abbonamento attivo e la prima fattura emessa; ADR F10 e F11 presenti in `docs/adr/`.

**Migrazioni DB.** Policy RLS e ruoli DB; `memberships` con ruolo core e ruoli di modulo (tabella **(nuova)** `membership_module_roles` o colonna dedicata) e indice univoco parziale; `notification_outbox`; `notifications.tenant_id` e `module`; colonne `ip`, `user_agent`, `request_id`, `before`/`after` in `jsonb` su `audit_log`; schema di pg-boss; `tenant_subscriptions`.

**Deliverable.** RLS forzata; registro permessi con snapshot della matrice; worker con outbox e job schedulati; audit unico; Stripe Billing con fatturazione SDI; ADR F10 e F11; onboarding self-service; almeno 2 club attivi (3 come gate di misura per TS-6).

**Club rilasciabile.** Sì: Club in produzione con rilasci incrementali, abbonamento attivo, almeno 2 club e RLS forzata. Tag `club-v2.1.0`.

**Rischi e mitigazioni.**

| Rischio | Mitigazione |
|---|---|
| Il supporto al pilota assorbe capacità | Quota del 20-30% esplicita; ciò che eccede sposta date annotate nella tabella di avanzamento. |
| La migrazione dei ruoli è visibile agli utenti | Snapshot della matrice prima/dopo, comunicazione preventiva, validazione col pilota del passaggio `admin → manager`. |
| RLS con pool di connessioni: `SET LOCAL` dimenticato, oppure letture fuori transazione che restituiscono 0 righe | `SET LOCAL` solo dentro `runInTransaction`; handle del database per richiesta esposto da `withTenantRoute` e divieto del client globale nelle route tenant; ruolo applicativo non owner; `rls.integration.test.ts` e suite completa su Postgres reale con RLS forzata. |
| Permessi e billing tarati su pochi locali | Almeno 3 club prima di TS-6; ruoli custom rimandati a TS-10.3. |

**Stima.** 7 settimane di effort netto: TS-5.1 continuo (circa 1,5 settimane nette), TS-5.2 circa 1 settimana, TS-5.3 circa 1,5 settimane, TS-5.4 circa 1,5 settimane, TS-5.5 circa 1,5 settimane. Con la riserva di supporto la durata di calendario è circa 9,5 settimane (§4.6).

---

### TS-6 — Fondamenta multi-verticale

| Scheda | |
|---|---|
| Durata stimata | 7 settimane |
| Periodo | 12/04/2027 → 28/05/2027 |
| Prerequisiti | TS-5.3; LOI del design partner Restaurant (09/04/2027); gate di misura "3 club attivi" o deroga registrata (R-08) |
| Tag di rilascio | `club-v2.2.0` |

**Obiettivo.** Trasformare il Club in un modulo montato su un Core indipendente dal verticale: routing per tenant, shell guidata dai manifest dei moduli, codice in `src/modules`, CRM con consensi, soft delete, multi-istanza. La fase parte solo con la LOI Restaurant firmata.

**Prerequisiti.** Il registro permessi (TS-5.3) serve ai manifest di navigazione; la LOI Restaurant fornisce i requisiti reali per disegnare i confini. Senza LOI si prolunga TS-5.1 e si rivaluta la data (gate registrato nella tabella di avanzamento). Allo stesso modo, se al momento dell'avvio i club attivi in produzione sono meno di 3, TS-6 parte solo con una deroga motivata registrata nella tabella di avanzamento, perché permessi e billing sarebbero tarati su troppo pochi locali (R-08).

#### TS-6.1 — Routing per tenant

1. **Nuova radice UI.** **(nuovo)** `src/app/app/t/[tenantSlug]/layout.tsx` (layout core: risoluzione del tenant, stato, shell) con le pagine core `team`, `sedi`, `audit`, `dispositivi`, `impostazioni`, `moduli`, `billing`; il verticale Club va sotto `src/app/app/t/[tenantSlug]/club/*` (serate, tavoli, liste, ordini, menu, magazzino, analytics, piantine) con un layout che chiama `requireModule('club')`.
2. **Nuove API e compatibilità.** Route sotto `/api/t/[tenantSlug]/{core,club}/*`. In `next.config.mjs`: **rewrite** (non redirect) da `/api/club/:slug/*` verso i nuovi path, così POST, SSE `serata-stream` e PWA installate continuano a funzionare, con header `Deprecation` e log di utilizzo per 6 mesi; **redirect 308** da `/app/club/:slug/*` alle nuove pagine, con mappa per segmento (team, sedi e audit verso le pagine core). Anche le 6 route con `tenantId` in query o body (`src/app/api/{events,formats,locations,tables,floorplans,floorplan-requests}`) ricevono il nuovo path con alias.
3. **Codemod e punti hardcoded.** Codemod `clubSlug → tenantSlug` (circa 1350 occorrenze in 189 file di `src` alla baseline, da ricontare all'avvio con il comando del §3.1) in una PR dedicata; `src/lib/space-switch.ts:6-34`, `src/app/app/AppSpaceSwitcher.tsx` e la landing dei device PIN (`src/services/devices.service.ts:26-30`) ricevono i path dal manifest del modulo invece che da prefissi `/app/club/` scritti nel codice.

Criteri di accettazione:

- [ ] **(nuovo)** `e2e/legacy-urls.spec.ts`: il bookmark `/app/club/x/serate` riceve 308 verso la nuova pagina; una `POST` sul vecchio `/api/club/x/event-orders` funziona; lo stream SSE sul vecchio path resta connesso.
- [ ] `git grep -n "/app/club/" -- src` non restituisce righe, esclusa la configurazione dei redirect.

#### TS-6.2 — Core de-clubbato e spostamento in src/modules

1. **Registry per modulo.** I ruoli club (`src/lib/session.ts:38-83`) e i tipi di notifica club (`src/services/notifications.service.ts:42-66`) vengono registrati dal modulo club in registry del Core; **(nuovo)** hook `onTenantProvisioned` con cui il modulo club crea la sede iniziale e `public_club_profiles`, togliendo questa logica da `src/services/requests.service.ts:281-302`. Si rimuovono dal Core anche i riferimenti club in `src/repos/tenants.repo.ts:25-36` (`listClubs`), `src/services/auth.service.ts:217,231` (ordinamento club-first) e `src/services/invites.service.ts:35` (`validRoles`).
2. **Spostamento con codemod.** **(nuovo)** `scripts/codemods/move-module.ts` sposta i file e riscrive gli import; una PR per sotto-modulo verso `src/modules/core`, `src/modules/notifications` e `src/modules/club` secondo l'Appendice B. I `vi.mock` vengono aggiornati insieme ai file, senza shim di re-export (un mock sullo shim non intercetta il modulo reale).
3. **Anagrafiche condivisibili ferme.** Catalogo, menu, magazzino, tavoli e piantina restano dove sono, con una regola di lint che vieta loro di importare eventi, live e prenotazioni; si spostano direttamente in `src/modules/shared` in TS-7.1.
4. **Confine imposto.** La regola `modules/core → modules/club` passa in error; **(nuovo)** `scripts/check-import-graph.ts` gira in CI.

Criteri di accettazione:

- [ ] Il grafo degli import core → club è vuoto; `git grep -nE "cambusa|serata|public_club_profiles" -- src/modules/core` non restituisce righe.
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm test:integration`, `pnpm test:e2e` e `pnpm build` verdi a ogni PR di spostamento.

#### TS-6.3 — CRM base, consensi, soft delete

1. **Anagrafica clienti.** **(nuove)** tabelle `core.customers` (`tenant_id`, `display_name`, `phone_e164`, `email`, `user_id` nullable, `tags`, `notes`, primo e ultimo contatto, campi standard) e `core.customer_consents` (canale, finalità, fonte, data, revoca). `customer_id` nullable su `club.table_reservations` e `club.pr_list_entries`, con deduplica per telefono ed email; `guest_name` resta come testo di visualizzazione.
2. **Consensi e GDPR.** Opt-in marketing revocabile (oggi `users.marketing_opt_in_at`, `src/db/schema.ts:34`, viene scritto solo alla verifica email e non è modificabile); export e cancellazione GDPR per singolo cliente del tenant e per l'account utente di piattaforma; retention policy dei dati personali documentata e applicata da un job del worker (I.8 della Roadmap Master); G.8 "storico ingressi del cliente" costruito su `customers`.
3. **Soft delete.** `deleted_at` applicato sulle entità di business con filtro centralizzato nei repository e indici univoci parziali `WHERE deleted_at IS NULL` (per esempio nome del format e nome del menu per tenant); sostituzione, dove l'entità è di business, dei circa 43 hard delete presenti alla baseline (tra cui `src/repos/events.repo.ts:49`, `src/repos/table-reservations.repo.ts:106,207`, `src/repos/location-zones.repo.ts:39`, eliminazioni di `venue_tables`, `stock_loads`, `floorplans`). I flag di dominio `active`, `archived_at` e `revoked_at` restano, perché hanno un significato diverso.

Criteri di accettazione:

- [ ] Con consenso revocato nessuna notifica marketing viene inviata; la matrice cross-tenant su `customers` è verde.
- [ ] Un evento cancellato ha `deleted_at` valorizzato, non compare nelle GET e il suo nome è riutilizzabile.

#### TS-6.4 — Shell, posizionamento, scope Restaurant

**Feedback pilota (02/10/2026, per iscritto).** «Tavò… non è intuitivo, funziona male, mi pare una cosa degli anni 2000»: il redesign di questa epica non è cosmetico ma un requisito del pilota. Benchmark indicato dal pilota: **Plateform** (plateform.app) — SaaS italiano per ristoranti, ~5.600 clienti: prenotazioni online con anti no-show, CRM con marketing automation (email/SMS/WhatsApp), recensioni, menu digitale, posizionamento «zero commissioni». Da copiare: la semplicità dei flussi guidati e la comunicazione automatica col cliente (rilevante anche per TS-6.3 CRM e per Tavo x Restaurant in TS-7). Primo soccorso già applicato il 02/10/2026 fuori epica (branch `fix/dashboard-operativa`): dashboard operativa con «adesso» + azioni rapide + badge sottoscorta, pagina Guida in-app, correzione dei link KPI sbagliati (Iscrizioni→Liste, Staff→Team).

1. **Shell da manifest.** **(nuovi)** `src/modules/club/nav-manifest.ts` (voci con `requiredModule`, `permission`, `feature`) e `src/modules/core/shell/TenantNav.tsx`, risolti lato server nel layout del tenant, al posto della navigazione statica `src/app/app/club/ClubNav.tsx:122-138`. Componente `FeatureGate` con messaggio "non incluso nel piano". `error.tsx`, `loading.tsx` e `not-found.tsx` per area (oggi rispettivamente 0, 1 e 0: esiste solo `src/app/app/club/[clubSlug]/loading.tsx`). Primi primitivi in `src/ui`: `Button`, `ConfirmDialog` (al posto delle 15 chiamate `window.confirm`), `PageHeader`, `EmptyState`.
2. **Posizionamento hospitality.** Home (`src/app/page.tsx:47,205`), pagine `src/app/prezzi/page.tsx` e `src/app/servizi/page.tsx`, `src/app/(auth)/components/AuthBrandPanel.tsx:51` ("Il sistema operativo della tua discoteca") e termini (`src/app/(legal)/termini/page.tsx`) con testi di piattaforma; `/discoteche` resta la directory pubblica del Club, con i suoi testi e i link che la raggiungono; **(nuovo)** dizionario del vocabolario per modulo (serata/evento, tavolo/camera) invece di sostituzioni globali.
3. **Scope Restaurant.** **(nuovi)** `docs/verticals/restaurant/MVP.md` firmato col design partner e ADR su moduli condivisi e modello ordini.

Criteri di accettazione:

- [ ] Component test: un utente con ruolo `club.pr` non vede Analytics né Magazzino; un tenant senza `club.floorplan` vede il `FeatureGate`.
- [ ] `git grep -niE "nightlife|della tua discoteca|gestionale serate|locali e discoteche" -- src/app/page.tsx src/app/prezzi/page.tsx src/app/servizi/page.tsx "src/app/(auth)/components/AuthBrandPanel.tsx"` non restituisce righe (layout e manifest sono già verificati in TS-4.4; la directory `/discoteche` è esclusa); `MVP.md` e ADR approvati.

#### TS-6.5 — Multi-istanza

1. **Porte con driver intercambiabili.** `RateLimiterPort` e `PubSubPort` con driver `memory` (sviluppo e test) e Redis gestito (produzione), applicati a `src/lib/rate-limit.ts` e `src/lib/serata-sync-bus.ts`; canali generici `tenant:module:resource`; ricontrollo periodico dell'autenticazione sugli stream SSE lunghi (`src/app/api/club/[clubSlug]/serata-stream/route.ts`).
2. **Staging multi-istanza.** Due istanze dietro load balancer in staging, con lo stesso Redis.

Criteri di accettazione:

- [ ] E2E: una mutazione eseguita sull'istanza A arriva entro 2 s al client SSE collegato all'istanza B.
- [ ] Il rate limit del login è condiviso tra le istanze.

**Migrazioni DB.** `core.customers`, `core.customer_consents`, `customer_id` su prenotazioni e liste PR; indici univoci parziali per il soft delete; eventuale `ALTER TABLE … SET SCHEMA` se in TS-3 è stato usato il fallback 1:1.

**Deliverable.** Routing `/app/t/[tenantSlug]` e `/api/t/[tenantSlug]` con compatibilità completa; Core senza vocabolario club; codice in `src/modules`; CRM con consensi; soft delete; shell da manifest e primi primitivi UI; posizionamento hospitality; MVP Restaurant firmato; produzione pronta per più istanze.

**Club rilasciabile.** Sì: nuovi URL con compatibilità completa (308 per la UI, rewrite per le API), nessuna feature rimossa, Club multi-istanza. Tag `club-v2.2.0`.

**Rischi e mitigazioni.**

| Rischio | Mitigazione |
|---|---|
| Bookmark, PWA o device PIN rotti per rewrite incompleti | `e2e/legacy-urls.spec.ts`, log d'uso dei vecchi path per 6 mesi, comunicazione ai club. |
| Conflitti tra spostamenti di codice e fix di produzione | Freeze brevi per gruppo di file, una PR per sotto-modulo, codemod ripetibile. |
| Record cancellati che riappaiono per unique parziali incompleti | Checklist delle tabelle con unique per tenant; test "nome riutilizzabile" per ciascuna. |

**Stima.** 7 settimane di effort netto: TS-6.1 circa 1,5 settimane, TS-6.2 circa 2 settimane, TS-6.3 circa 1,5 settimane, TS-6.4 circa 1 settimana, TS-6.5 circa 1 settimana. Con la riserva di supporto la durata di calendario è circa 9,5 settimane (§4.6).

---

### TS-7 — Tavo x Restaurant MVP

| Scheda | |
|---|---|
| Durata stimata | 11 settimane |
| Periodo | 31/05/2027 → 03/09/2027 (sviluppo 31/05–30/07; pausa estiva 02/08–20/08; pilota dal 23/08; M3 il 03/09/2027) |
| Prerequisiti | TS-6; design partner Restaurant disponibile |
| Tag di rilascio | `club-v2.3.0` e `restaurant-v0.9.0` |

**Obiettivo.** Portare in servizio un secondo verticale reale, costruito sul Core e sui moduli condivisi estratti solo ora, per validare le astrazioni e mettere un ristorante in esercizio.

**Prerequisiti.** Fondamenta multi-verticale complete (TS-6); `docs/verticals/restaurant/MVP.md` firmato; design partner disponibile per affiancamento e test.

#### TS-7.1 — Estrazione moduli condivisi

1. **Catalogo.** **(nuovo)** `src/modules/shared/catalog/` con prodotti, categorie, unità (`product_volumes`), menu e voci di menu (`src/services/products.service.ts`, `product-taxonomies.service.ts`, `menus.service.ts`, `menu-items.service.ts` e relativi repo), montato sotto `club` e `restaurant`.
2. **Magazzino.** **(nuovo)** `src/modules/shared/inventory/` con `warehouse_*`, `stock_*`, `stock_loads` e il task OCR `inventory.ddt_extract`; `stock_movements.source_type` (oggi con il valore club `event_order`, `src/db/schema.ts:656`) diventa la coppia `source_module` + `source_id`, con backfill.
3. **Venue.** **(nuovo)** `src/modules/shared/venue/` con `location_zones`, `venue_tables` come anagrafica core (i campi solo club `table_kind = live_event` e `created_for_event_id` passano in un'estensione club) e l'editor di piantina (`src/components/floor-plan/**`, parte non live). Si aggiungono i tipi di oggetto semantici di F2: zona, bancone, sala, dancefloor.
4. **Confine.** Regola di lint: `src/modules/shared/**` non importa `modules/club` né `modules/restaurant`.

Criteri di accettazione:

- [ ] Suite del Club (integration ed E2E) invariata e verde.
- [ ] Test del magazzino con `source_module = 'restaurant'` verde.

#### TS-7.2 — Sala e prenotazioni

1. **Schema.** `pgSchema('restaurant')` con **(nuove)** tabelle `service_shifts` (turni e durata media del tavolo) e `reservations` (coperti, stato, `customer_id`) sul venue condiviso; gestione dei walk-in.
2. **Prenotazione pubblica.** **(nuova)** pagina `/r/[slug]/prenota` con rate limit e conferma inviata tramite `notification_outbox`.
3. **UI e ruoli.** **(nuove)** pagine `/app/t/[tenantSlug]/restaurant/{sala,prenotazioni}` con `nav-manifest` del modulo; ruoli di modulo `restaurant.waiter`, `restaurant.chef`, `restaurant.host`; API sotto `/api/t/[tenantSlug]/restaurant/*` con `withTenantRoute({ module: 'restaurant' })`.

Criteri di accettazione:

- [ ] Due prenotazioni sullo stesso tavolo e nello stesso turno → la seconda riceve 409.
- [ ] Un tenant con solo il modulo Club riceve 403 su `/api/t/x/restaurant/*`; la matrice di sicurezza include le route restaurant.

#### TS-7.3 — Comande, cucina, magazzino food

1. **Comande.** **(nuove)** `restaurant.orders` e `restaurant.order_items` (varianti, stato del piatto), tabelle separate da `club.event_orders` secondo la decisione "Modello ordini per Restaurant" (§8).
2. **Cucina.** **(nuova)** vista KDS `/app/t/[tenantSlug]/restaurant/cucina` aggiornata tramite `PubSubPort` sul canale `tenant:restaurant:kitchen`.
3. **Ricette e food cost.** **(nuove)** ricette con scarico del magazzino condiviso alla chiusura della comanda; food cost di base (costo piatto, margine).
4. **Stampa comande** tramite il bridge scelto dall'ADR di TS-5.5.

Criteri di accettazione:

- [ ] **(nuovo)** `e2e/restaurant-service.spec.ts`: comanda → KDS → piatto pronto → stato aggiornato in sala in meno di 3 s.
- [ ] La chiusura della comanda scarica lo stock atteso e il food cost è corretto sulle fixture.

#### TS-7.4 — Menu, conto, pagamenti core, AI-1

1. **Allergeni e varianti** in `shared/catalog`: i 14 allergeni UE e le varianti di prodotto; gli allergeni si inseriscono solo a mano (l'AI non li propone in questa fase).
2. **Pagamenti core.** **(nuove)** `core.payments` e `core.payment_transactions` (`source_module`, `source_type`, `source_id`, `method`, `amount_cents`, `currency`, `status`, `collected_by`, campi standard); conto del tavolo con ricevuta generata da `src/lib/reports/pdf-builder.ts`; migrazione dei cover per-pax del Club, oggi in JSON dentro `table_reservations` (`src/db/schema.ts:374-379`, `src/services/reservation-payments.service.ts:1-135`).
3. **AI-1.** **(nuovo)** adapter `src/modules/core/ai/providers/openai-compatible.provider.ts` nel gateway; task `public` `menu.translate` e copy per gli eventi; **(nuova)** tabella `core.ai_suggestions` (proposta, stato pending/accepted/edited/rejected, chi ha deciso e quando): i suggerimenti si applicano solo dopo accettazione, con audit `ai.suggestion.accepted` e `ai_request_id`.

Criteri di accettazione:

- [ ] Regressione: l'incasso a pavimento delle serate già chiuse è invariato dopo la migrazione dei pagamenti.
- [ ] Il conto non si chiude se la somma dei pagamenti non coincide col totale; una traduzione AI non viene salvata senza approvazione.

#### TS-7.5 — Rilascio pilota Restaurant

1. **Commerciale e onboarding.** Modulo `restaurant` inserito nei `plans`; onboarding di tenant solo restaurant e di tenant misti club+restaurant.
2. **Rilascio.** E2E del servizio completo su build di produzione; deploy e affiancamento al primo servizio a partire dal 23/08/2027.

Criteri di accettazione:

- [ ] Un tenant club+restaurant vede entrambi i moduli; un tenant solo restaurant riceve 403 su `/api/t/x/club/*`.
- [ ] Primo servizio reale entro il 03/09/2027 senza incidenti Sev1.

**Migrazioni DB.** Estensione club di `venue_tables`; `stock_movements.source_module` e `source_id` con backfill; schema `restaurant` (`service_shifts`, `reservations`, `orders`, `order_items`, ricette); allergeni e varianti; `core.payments`, `core.payment_transactions` con migrazione dei dati JSON; `core.ai_suggestions`.

**Deliverable.** Moduli `shared/catalog`, `shared/inventory`, `shared/venue`; Restaurant MVP con sala, prenotazioni pubbliche, comande, KDS, ricette e food cost; ledger pagamenti core; adapter OpenAI-compatible e primi task AI `public`; pilota Restaurant in servizio.

**Club rilasciabile.** Sì: per l'utente il Club non cambia (la sua suite è gate di ogni PR), ma poggia sui moduli condivisi. Tag `club-v2.3.0` e `restaurant-v0.9.0`.

**Rischi e mitigazioni.**

| Rischio | Mitigazione |
|---|---|
| L'estrazione dei moduli condivisi rompe il Club | Suite Club come gate di ogni PR; estrazione per modulo, non in blocco. |
| Astrazione prematura | Si estrae solo ciò che Restaurant usa davvero; il resto resta nel modulo club. |
| Hardware di cucina e stampanti fuori dal controllo del team | Bridge definito dall'ADR TS-5.5; test con l'hardware del partner prima del go-live. |
| Asporto, delivery, recensioni, fidelity, promozioni e anagrafica fornitori non inclusi | Rinviati esplicitamente a TS-9.5 (asporto nativo, fidelity, promozioni, recensioni, fornitori) e a TS-9.3 (piattaforme di delivery esterne), e comunicati nell'MVP firmato. |

**Stima.** 11 settimane di effort netto: TS-7.1 circa 2 settimane, TS-7.2 circa 2 settimane, TS-7.3 circa 2,5 settimane, TS-7.4 circa 2,5 settimane, TS-7.5 circa 2 settimane (inclusi pilota e affiancamento dopo la pausa estiva). Con la riserva di supporto la durata di calendario è circa 14,5 settimane (§4.6).

---

### TS-8 — Tavo x Hotel MVP (resort-first)

| Scheda | |
|---|---|
| Durata stimata | 12 settimane |
| Periodo | 06/09/2027 → 26/11/2027; M4 (pilota resort con 3 moduli) entro il 17/12/2027 |
| Prerequisiti | TS-7 stabile; design partner resort (06/08/2027); DPIA sui documenti degli ospiti |
| Tag di rilascio | `hotel-v0.9.0` e `club-v2.4.0` (TS-8.3 generalizza l'analytics usata dal Club; i rilasci Club restano indipendenti) |

**Obiettivo.** Terzo verticale, che tratta i dati personali degli ospiti, costruito su Core, CRM, pagamenti e moduli condivisi; valida il tenant multi-modulo (Resort con Hotel, Restaurant e Club).

**Prerequisiti.** Restaurant stabile in esercizio; design partner resort individuato; DPIA completata prima di trattare i documenti d'identità.

#### TS-8.1 — Camere, tariffe, booking

1. **Schema.** `pgSchema('hotel')` con **(nuove)** tabelle `room_types`, `rooms`, `rates` e `bookings`; su `bookings` un vincolo `EXCLUDE USING gist` su `daterange` per impedire sovrapposizioni sulla stessa camera. Gli ospiti sono record di `core.customers`.
2. **Check-in e check-out** con stato della camera; documenti degli ospiti salvati come file privati in `core.files` con retention definita.
3. **UI e ruoli.** **(nuove)** pagine `/app/t/[tenantSlug]/hotel/{camere,planning,booking,arrivi}`; ruoli di modulo `hotel.receptionist` e `hotel.housekeeper`.

Criteri di accettazione:

- [ ] **(nuovo)** `overbooking.integration.test.ts` su Postgres reale: due booking concorrenti sulla stessa camera e periodo → uno riesce e l'altro riceve un conflitto.
- [ ] La matrice tenant-modulo include le route hotel.

#### TS-8.2 — Housekeeping e servizi ospiti

1. **Housekeeping.** **(nuove)** `hotel.housekeeping_tasks` e attività di manutenzione, con interfaccia PWA mobile-first per il personale.
2. **Servizi.** Room service sul modello degli ordini di Restaurant; minibar sul magazzino condiviso (`shared/inventory`); folio dell'ospite su `core.payments`; richieste e servizi degli ospiti nella **(nuova)** tabella `hotel.guest_requests` (tipo, stato, camera, booking, addebito facoltativo sul folio), con notifiche al personale tramite outbox.

Criteri di accettazione:

- [ ] E2E: check-out → task di pulizia creato → camera di nuovo disponibile.
- [ ] Il consumo del minibar scala lo stock e compare nel folio.

#### TS-8.3 — Report e obblighi

1. **Analytics base.** **(nuovo)** `src/modules/analytics` con registro dei report e filtri per periodo e sede, ricavato da `src/services/analytics-saved-views.service.ts` (viste salvate con filtri generici al posto di `serata_id`); report di occupazione, ADR e RevPAR.
2. **Obblighi normativi italiani.** MVP di Alloggiati Web e imposta di soggiorno, validato con un consulente.
3. **OCR dei documenti d'identità** definito come task `restricted`: solo provider locale, disattivato fino a TS-9.4 (fail-closed).

Criteri di accettazione:

- [ ] ADR e RevPAR corretti sulle fixture.
- [ ] Policy test: un task `restricted` non raggiunge mai un provider esterno, nemmeno quello fake.

#### TS-8.4 — Integrazioni in ingresso e channel manager

1. **Modulo integrazioni.** **(nuovo)** `src/modules/integrations` con webhook in ingresso verificati tramite firma HMAC; **(nuova)** gestione delle API key per tenant (hash, scope, rate limit applicato nel gateway).
2. **Channel manager.** Adapter per il channel manager scelto con il partner: sincronizzazione di disponibilità e booking in modo idempotente.

Criteri di accettazione:

- [ ] Firma errata → 401; un booking esterno ricevuto due volte viene gestito in modo idempotente.
- [ ] Sincronizzazione verificata sul sandbox del provider.

#### TS-8.5 — Pilota resort

1. Onboarding del tenant multi-modulo (Hotel, Restaurant, Club), runbook operativo dedicato e affiancamento nei primi giorni.

Criteri di accettazione:

- [ ] Resort attivo con 3 moduli entro il 17/12/2027; suite Club e Restaurant verdi.

**Migrazioni DB.** Estensione `btree_gist`; schema `hotel` (`room_types`, `rooms`, `rates`, `bookings`, `housekeeping_tasks`, `guest_requests`); tabelle per API key e webhook in ingresso; viste salvate generiche per l'analytics base.

**Deliverable.** Hotel MVP con booking senza overbooking, check-in/out, housekeeping, room service, minibar e folio; analytics base con report hotel; MVP degli obblighi normativi; modulo integrazioni con API key e channel manager; pilota resort multi-modulo.

**Club rilasciabile.** Sì: il Club resta invariato per l'utente e si rilascia in modo indipendente; a fine fase si crea comunque `club-v2.4.0`, perché TS-8.3 generalizza l'analytics che il Club usa.

**Rischi e mitigazioni.**

| Rischio | Mitigazione |
|---|---|
| Obblighi normativi degli hotel | Consulente coinvolto da inizio fase; MVP limitato agli obblighi indispensabili al pilota. |
| Complessità e costi del channel manager | Un solo provider scelto col partner; adapter dietro un'interfaccia, idempotente. |
| GDPR sui documenti d'identità | DPIA come prerequisito; file privati con retention; OCR solo locale e disattivato fino a TS-9.4. |
| Tre verticali da supportare con 1-2 sviluppatori | Quota di supporto esplicita; decisione sul secondo dev; niente nuove feature Club non richieste da clienti paganti. |

**Stima.** 12 settimane di effort netto: TS-8.1 circa 3 settimane, TS-8.2 circa 2,5 settimane, TS-8.3 circa 2 settimane, TS-8.4 circa 2,5 settimane, TS-8.5 circa 2 settimane. Con la riserva di supporto la durata di calendario è circa 16 settimane (§4.6).

---

### TS-9 — Client nativi, integrazioni estese, AI locale

| Scheda | |
|---|---|
| Durata stimata | 14 settimane |
| Periodo | 29/11/2027 → 17/03/2028 (pausa 20/12–31/12/2027); TS-9.1 e TS-9.2 anticipabili dal 12/04/2027 con un secondo dev |
| Prerequisiti | TS-5 per TS-9.1 e TS-9.2; TS-8 per TS-9.4 |
| Tag di rilascio | `club-v2.5.0`, `staff-app-v0.1.0-beta` |

**Obiettivo.** Completare i client target (App Mobile Staff, web-public, Desktop se serve, App Clienti), le integrazioni F12, l'AI locale con RAG e le capacità di crescita dei verticali rimaste fuori dagli MVP (TS-9.5), ancora dentro la Fase 1 dello schema. Il perimetro è ampio e va ripianificato ogni trimestre.

**Prerequisiti.** Auth e permessi stabili (TS-5); per l'AI locale, i task `restricted` già definiti dal verticale Hotel (TS-8.3); per TS-9.5, il ledger `core.payments` (TS-7.4), il CRM con consensi (TS-6.3) e la decisione D-15.

#### TS-9.1 — Monorepo e auth nativa

1. **Pacchetti e app.** **(nuovi)** `packages/shared-types`, `packages/validation` e `packages/api-client`, che raccolgono l'envelope (`src/lib/api-response.ts`), i codici `stale`/`no_op` (`src/lib/optimistic-write-codes.ts`, `src/lib/optimistic-conflict-client.ts`) e la gestione dell'idempotenza (`src/lib/client/use-idempotency-key.ts`). L'app web si divide in **(nuove)** `apps/web-admin` e `apps/web-public`; quest'ultima assorbe il repository separato `TavoSitoVetrina` e le pagine `/`, `/prezzi`, `/servizi`. Turborepo come orchestratore; `pnpm-workspace.yaml` esteso a `packages/*`; `transpilePackages` in `next.config.mjs` e `outputFileTracingRoot` (già presente in `next.config.mjs:10`, oggi puntato alla cartella dell'app) spostato sulla root del monorepo; `DATABASE_URL` risolto in modo assoluto (oggi `src/db/index.ts:9-18` usa `process.cwd()`). I pacchetti condivisi non dipendono da React, perché nel workspace convivono React 18 (mobile) e React 19 (web).
2. **Auth per client nativi.** Access JWT di breve durata più **(nuova)** tabella `platform.sessions` con refresh token e revoca immediata, anche per gli operatori PIN; token bearer con CORS esplicito solo per i client nativi; magic link e passkeys opzionali (residui Auth della Roadmap Master).

Criteri di accettazione:

- [ ] `apps/mobile` compila contro `@tavo/api-client`; `pnpm -r typecheck` verde.
- [ ] **(nuovo)** `bearer-auth.integration.test.ts`: refresh token revocato → 401; device revocato → 401 immediato.

#### TS-9.2 — App Mobile Staff (F11)

1. **App Expo aggiornata** (oggi SDK 52, 621 righe, login disabilitato in `apps/mobile/app/auth/login.tsx:52`): login con `expo-secure-store`; navigazione per ruolo e modulo; check-in QR; ordini per bar e cucina; housekeeping; push tramite outbox; realtime con polyfill SSE oppure polling.
2. **Distribuzione.** Build EAS interna e beta con i piloti club, restaurant e resort; `apps/mobile` incluso in lint e typecheck (oggi escluso da `tsconfig.json` e da `eslint.config.mjs`).

Criteri di accettazione:

- [ ] Build EAS verde in CI; test Maestro su login e check-in QR.
- [ ] `apps/mobile` incluso in `pnpm lint` e nel typecheck del workspace.

#### TS-9.3 — Desktop, App Clienti, integrazioni in uscita (F10/F12)

1. **Desktop solo se l'ADR lo richiede.** **(nuova)** `apps/desktop` (la `desktop-app` dello schema) con Electron o Tauri che incapsula il kiosk `/dispositivo` (`src/app/dispositivo/page.tsx`), con auto-update e firma del codice, solo se l'ADR F10 di TS-5.5 ha individuato periferiche che la PWA non gestisce.
2. **Integrazioni in uscita.** **(nuovi)** endpoint webhook per tenant e registro delle consegne, con firma HMAC e retry sulla coda; integrazioni con POS e piattaforme di delivery; SMS e WhatsApp come canali di notifica vincolati ai consensi CRM (`core.customer_consents`).
3. **App Clienti web-first** basata sul CRM: prenotazioni, liste, storico; sostituisce progressivamente l'area `src/app/app/personal`.

Criteri di accettazione:

- [ ] Consegna dei webhook: firma verificabile dal destinatario; retry sulle risposte 5xx.
- [ ] Un SMS verso un cliente senza consenso viene rifiutato.

#### TS-9.4 — AI locale e RAG

1. **Provider locale.** GPU dedicata in UE con vLLM dietro VPN, esposta con API OpenAI-compatibile e registrata nel gateway come provider `local` (`LOCAL_LLM_BASE_URL`); **(nuovo)** `src/modules/core/ai/redaction.ts` completo per i provider esterni; routing per sensibilità completo come nella sez. 5 dello schema.
2. **RAG.** `pgvector` nello stesso cluster PostgreSQL, con `tenant_id` su ogni chunk; task `core.rag.embed` e `core.rag.answer` con citazioni.
3. **Previsioni.** **(nuovo)** `src/modules/club/forecast/attendance-forecast.service.ts`: modello interno deterministico (baseline per format e giorno della settimana a partire dagli aggregati di `src/services/event-analytics.service.ts`) e task `club.forecast.explain` che si limita a spiegare il numero.
4. **OCR documenti ospiti.** Riattivazione del task `restricted` di TS-8.3, esclusivamente sul provider locale.
5. **Report incassi su AI locale (esempio della sez. 5 dello schema).** **(nuovo)** task `club.revenue.report` con sensibilità `restricted`: i numeri della serata arrivano in modo deterministico da `src/services/event-revenue-reconciliation.service.ts` e dalle query di `event-revenue`, e il modello locale scrive soltanto il commento per il manager, senza calcolare importi; il report si genera su richiesta di un ruolo con permesso `club.revenue.read`.

Criteri di accettazione:

- [ ] Con il provider locale non raggiungibile il task risponde `AI_UNAVAILABLE`, senza fallback esterno.
- [ ] Test di isolamento vettoriale per tenant verde; errore della previsione (MAPE) registrato serata per serata.
- [ ] Policy test: `club.revenue.report` raggiunge solo il provider `local`; gli importi del report coincidono con quelli di `event-revenue` sulle fixture.

#### TS-9.5 — Crescita dei verticali: biglietti e prevendite Club, asporto e fidelity Restaurant

Epica aggiunta per coprire le capacità della sez. 6 dello schema rimaste fuori dagli MVP (tabella del §1.10). Non è inclusa nelle 14 settimane della baseline: la sua collocazione nel calendario si decide con D-15 e si registra nella tabella di avanzamento.

1. **Biglietti e prevendite Club.** **(nuove)** tabelle `club.ticket_types` (evento, nome, prezzo, quantità, finestra di vendita) e `club.tickets` (stato, codice QR univoco e firmato, `customer_id`, `payment_id` su `core.payments`, campi standard); vendita online dalla pagina dell'evento nella directory `/discoteche` con pagamento tramite il provider scelto con D-15 e chiave di idempotenza; check-in all'ingresso con lettura del QR, riusando il flusso di check-in delle liste PR e il ruolo `club.security`; feature `club.tickets` nel registro.
2. **Commissioni PR.** Regole di commissione per PR ed evento (per ingresso in lista o per biglietto venduto, importo fisso o percentuale), calcolo deterministico a chiusura serata a partire da `pr_list_entries` e `club.tickets`, report esportabile con i builder di `src/shared/reports`; nessun pagamento automatico ai PR.
3. **Lineup e pacchetti.** Artisti e lineup come dati dell'evento, se il triage di TS-5.1 non li ha già anticipati; pacchetti bottiglia e open bar come prodotti composti del catalogo condiviso (`shared/catalog`), applicabili alle prenotazioni tavolo e scaricati dal magazzino alla chiusura.
4. **Asporto Restaurant.** Ordini di tipo `takeaway` nel modello `restaurant.orders` con fascia di ritiro, pagina pubblica **(nuova)** `/r/[slug]/ordina` con pagamento online e passaggio diretto al KDS; la consegna a domicilio resta affidata alle piattaforme integrate in TS-9.3.
5. **Fidelity, promozioni, recensioni e fornitori.** Saldo punti e movimenti per `core.customers`; promozioni con validità e condizioni applicate al conto; richieste di recensione inviate tramite outbox solo ai clienti con consenso in `core.customer_consents`; anagrafica fornitori **(nuova)** `core.inventory_suppliers` collegata ai carichi, con `stock_loads.supplier_name` convertito in `supplier_id` tramite backfill.

Criteri di accettazione:

- [ ] Un acquisto di biglietto ripetuto con la stessa chiave di idempotenza produce un solo biglietto e un solo pagamento; un QR già usato viene rifiutato al secondo check-in; la matrice cross-tenant copre le route dei biglietti.
- [ ] Le commissioni PR sono corrette sulle fixture di una serata chiusa; un ordine d'asporto pagato compare nel KDS; nessuna richiesta di recensione parte verso clienti senza consenso.

**Migrazioni DB.** `platform.sessions`; tabelle per endpoint e consegne dei webhook in uscita; estensione `pgvector` e tabella dei chunk con `tenant_id`; tabella previsioni/consuntivi del forecast; per TS-9.5 `club.ticket_types`, `club.tickets`, regole di commissione PR, prodotti composti del catalogo, tipo `takeaway` su `restaurant.orders`, tabelle di fidelity e promozioni, `core.inventory_suppliers` con backfill da `stock_loads.supplier_name`.

**Deliverable.** Monorepo con `packages` e `apps`; auth bearer con sessioni revocabili; App Mobile Staff in beta; eventuale Desktop; App Clienti web; webhook in uscita, POS, delivery, SMS/WhatsApp; AI locale con RAG, forecast e report incassi; se collocata da D-15, biglietti e prevendite Club, commissioni PR, asporto, fidelity, promozioni, recensioni e anagrafica fornitori.

**Club rilasciabile.** Sì: web invariato, app staff in beta, integrazioni e nuove capacità attivabili tramite feature.

**Rischi e mitigazioni.**

| Rischio | Mitigazione |
|---|---|
| Perimetro ampio | Ripianificazione trimestrale; TS-9.1 e TS-9.2 anticipabili con un secondo dev. |
| React 18 e 19 nello stesso workspace | Pacchetti condivisi senza dipendenza da React. |
| Carico operativo della GPU | Noleggio dedicato invece di hardware proprio; monitoraggio e runbook; funzioni `restricted` dichiarate "non disponibili" se il provider è giù. |

**Stima.** 14 settimane di effort netto: TS-9.1 circa 3 settimane, TS-9.2 circa 4 settimane, TS-9.3 circa 3,5 settimane, TS-9.4 circa 3,5 settimane. Con la riserva di supporto la durata di calendario è circa 18,5 settimane (§4.6). TS-9.5 vale circa 5 settimane di effort netto in più, fuori dalla baseline, con collocazione decisa da D-15.

---

### TS-10 — Scala: servizi separati (Fase 2) ed enterprise (Fase 3)

| Scheda | |
|---|---|
| Durata stimata | 12 settimane (prima ondata della Fase 2) |
| Periodo | 20/03/2028 → 09/06/2028; Fase 3 dal secondo semestre 2028 su contratto |
| Prerequisiti | TS-9; trigger misurati (p95, costi, carico) oppure contratto enterprise |
| Tag di rilascio | Per servizio estratto |

**Obiettivo.** Estrarre servizi e separare fisicamente i database solo quando metriche o contratti lo richiedono; poi soddisfare i requisiti enterprise.

**Prerequisiti.** Le porte create nelle fasi precedenti (`ports.ts` dell'AI Gateway, `StoragePort`, `PubSubPort`, `RateLimiterPort`, outbox) e un trigger documentato in un ADR (G-23).

#### TS-10.1 — Servizi separati (Fase 2)

1. Estrarre AI Gateway, worker delle notifiche e job come servizi separati dietro le porte esistenti (`ports.ts`, `PubSubPort`, outbox), senza cambiare i moduli che li usano.
2. Analytics: prima viste materializzate o read replica, poi un Analytics DB dedicato; Audit DB separato alimentato dall'outbox.

Criteri di accettazione:

- [ ] Contract test tra monolite e servizio verdi; matrice tenant-modulo invariata.
- [ ] SLO p95 delle route calde rispettati dopo l'estrazione.

#### TS-10.2 — Separazione fisica dei DB

1. Platform DB e DB verticali separati per schema (tramite `pg_dump` per schema) solo dove serve; connessioni per modulo nel client del database.

Criteri di accettazione:

- [ ] Restore del singolo database provato; nessuna query cross-DB residua.

#### TS-10.3 — Enterprise (Fase 3)

1. Ruoli custom per tenant (**(nuove)** tabelle `roles` e `role_permissions`, con permessi sempre presi dal registro in codice), SSO OIDC/SAML, report cross-tenant per organizzazione, white-label.
2. Cluster, multi-region, repliche, disaster recovery con RTO e RPO documentati, SLA, monitoring avanzato. Se D-14 ha portato a server propri in colocation, qui si aggiunge il backup secondario on-premise previsto dalla sez. 4 dello schema, cifrato e incluso nel DR drill.

Criteri di accettazione:

- [ ] DR drill completato entro RTO e RPO dichiarati.
- [ ] SSO e ruoli custom coperti dalla matrice di sicurezza.

**Migrazioni DB.** `roles`, `role_permissions`; eventuali schemi o database separati per Analytics e Audit.

**Deliverable.** Servizi estratti su trigger; Analytics DB e Audit DB; DB fisici per verticale dove serve; SSO, ruoli custom, white-label; DR documentato con SLA.

**Club rilasciabile.** Sì: le estrazioni avvengono dietro porte invariate, senza cambi funzionali.

**Rischi e mitigazioni.**

| Rischio | Mitigazione |
|---|---|
| Estrazione prematura | Solo su trigger misurati e documentati in ADR. |
| Costi infrastrutturali | Stima dei costi nell'ADR di ogni estrazione; revisione trimestrale. |
| Complessità operativa per un team piccolo | Servizi gestiti dove possibile; runbook e monitoring prima di ogni estrazione. |

**Stima.** 12 settimane per la prima ondata della Fase 2; la Fase 3 si stima per contratto.

---

## 6. Grafo delle dipendenze, milestone e calendario

### 6.1 Dipendenze tra le fasi

Gli esagoni sono gate esterni (commerciali, legali o di misura): una fase che dipende da un gate non parte finché il gate non è soddisfatto, oppure finché il suo spostamento non è registrato nella tabella di avanzamento.

```mermaid
flowchart TD
  TS0["TS-0<br/>Sicurezza, test, fonte di verità"]
  TS1["TS-1<br/>Entitlement, withTenantRoute, confini"]
  TS2["TS-2<br/>AI Gateway v0 e OCR"]
  TS3["TS-3<br/>PostgreSQL"]
  TS4["TS-4<br/>Cloud UE e go-live pilota"]
  TS5["TS-5<br/>RLS, permessi, worker, billing"]
  TS6["TS-6<br/>Fondamenta multi-verticale"]
  TS7["TS-7<br/>Restaurant MVP"]
  TS8["TS-8<br/>Hotel MVP resort-first"]
  TS9["TS-9<br/>Client nativi, integrazioni, AI locale"]
  TS10["TS-10<br/>Fase 2 e Fase 3"]
  GA{{"LOI pilota<br/>02/10/2026"}}
  GB{{"LOI Restaurant 09/04/2027<br/>e 3 club attivi (o deroga)"}}
  GC{{"Design partner resort 06/08/2027<br/>e DPIA documenti ospiti"}}
  GD{{"Trigger misurati<br/>o contratto enterprise"}}
  TS0 --> TS1
  TS0 -- "TS-0.2" --> TS3
  TS1 -- "TS-1.1, TS-1.3" --> TS2
  TS1 -- "TS-1.2 contesto ALS" --> TS3
  TS2 -- "gateway prima del go-live" --> TS4
  TS3 --> TS4
  GA --> TS4
  TS4 --> TS5
  TS5 -- "TS-5.3" --> TS6
  GB --> TS6
  TS6 --> TS7
  TS7 --> TS8
  GC --> TS8
  TS5 -- "TS-9.1, TS-9.2" --> TS9
  TS8 -- "TS-9.4" --> TS9
  TS9 --> TS10
  GD --> TS10
```

### 6.2 Dipendenze critiche tra epiche

| Epica | Dipende da | Motivo |
|---|---|---|
| TS-1.1, TS-1.2 | TS-0.2 | Codemod e nuove tabelle richiedono DB di test riproducibile e CI. |
| TS-2.1 | TS-1.1, TS-1.3 | Il gating AI legge le feature `ai.*`; il lint garantisce che l'SDK resti confinato. |
| TS-2.2 | TS-2.1, TS-1.2 | La route OCR usa gateway e `withTenantRoute` con feature e rate limit. |
| TS-2.3 | TS-0.2 | Il flusso admin piantina richiede il seed E2E con platform admin. |
| TS-2.4 | TS-2.2; TS-2.1 solo per il task `inventory.par_adjust` | Fornitori dedotti dallo storico carichi (OCR incluso); l'aggiustamento standard passa dal gateway. |
| TS-3.1 | TS-0.2 | Il refactor async ha bisogno della rete di test. |
| TS-3.2 | TS-3.1, TS-1.2 | Il cambio di dialetto presuppone codice async; i campi standard leggono il contesto AsyncLocalStorage. |
| TS-3.3, TS-3.4 | TS-3.2 | Test su PGlite ed ETL richiedono lo schema PG. |
| TS-3.4 | D-06 | I dry-run ETL girano sull'istanza PostgreSQL gestita di staging, che si crea presso il provider scelto. |
| TS-4.1 | TS-3.4 | Il cutover di produzione segue il runbook provato. |
| TS-4.4 | TS-4.1, TS-4.2, TS-4.3, TS-2.3 | La release pilota richiede ambiente, storage, monitoring e residui bloccanti chiusi. |
| TS-5.1 (secondo tenant) | TS-5.2 | La RLS va forzata prima di attivare il secondo tenant. |
| TS-5.2, TS-5.4 | TS-4.1 | RLS e pg-boss esistono solo su PostgreSQL in produzione. |
| TS-5.3 | TS-1.2 | I permessi si applicano nel wrapper unico. |
| TS-6.1 | TS-1.2, TS-5.3 | Il resolver module-aware e i permessi alimentano layout e manifest. |
| TS-6.2 | TS-6.1 | Lo spostamento dei file avviene dopo il codemod `clubSlug → tenantSlug`. |
| TS-6.3 | TS-3.2, TS-5.4 | Campi standard nativi e outbox per l'invio condizionato ai consensi. |
| TS-7.1 | TS-6.2 | Si estraggono i moduli condivisi quando il Core non conosce più il Club. |
| TS-7.2 | TS-7.1, TS-6.3, TS-5.4 | Venue condiviso, `customer_id`, conferme via outbox. |
| TS-7.3 | TS-7.1, TS-6.5, TS-5.5 | Magazzino condiviso, `PubSubPort` per il KDS, ADR sul bridge stampanti. |
| TS-7.4 | TS-7.1, TS-2.1 | Catalogo condiviso per allergeni e varianti; gateway per i task `public`. |
| TS-8.1 | TS-6.3, TS-4.2 | Ospiti su `core.customers`; documenti su `core.files`. |
| TS-8.2 | TS-7.1, TS-7.3, TS-7.4 | Minibar su inventory, room service sul modello ordini, folio su payments. |
| TS-9.1 | TS-5.3 | API client e auth bearer si appoggiano ai permessi stabili. |
| TS-9.2 | TS-9.1, TS-5.5 | App su `@tavo/api-client` e bearer; perimetro deciso dall'ADR F11. |
| TS-9.3 | TS-5.5, TS-6.3, TS-5.4 | ADR F10; consensi CRM; coda per i webhook in uscita. |
| TS-9.4 | TS-8.3, TS-2.1 | Task `restricted` definiti; routing del gateway. |
| TS-9.5 | TS-7.4, TS-6.3, TS-5.4, D-15 | Pagamenti online su `core.payments`; clienti e consensi; outbox per conferme e richieste di recensione; collocazione nel calendario. |

### 6.3 Milestone e gate

| Tipo | Descrizione | Data | Come si verifica |
|---|---|---|---|
| Scadenza | Hotfix TS-0.1 rilasciato sull'ambiente oggi in uso | 18/09/2026 | Tag `club-v1.12.1`, test di regressione verdi e ambiente identificato nella PR. |
| Gate commerciale | LOI firmata con il locale pilota | 02/10/2026 | Documento firmato; perimetro e data target registrati. |
| **M1** | Prima serata del pilota Club in produzione | 27/02/2027 | Serata chiusa senza incidenti Sev1. |
| **M2** | Pilota pagante e almeno 2 club attivi | 09/04/2027 | Abbonamento attivo, prima fattura, almeno 2 tenant club in produzione. |
| Gate di misura | 3 club attivi in produzione | Condizionata all'onboarding self-service (obiettivo 09/04/2027) | 3 tenant club attivi prima dell'avvio di TS-6; se mancano, TS-6 parte solo con una deroga motivata registrata nella tabella di avanzamento (R-08). |
| Gate commerciale | LOI con il design partner Restaurant | 09/04/2027 | Documento firmato; senza LOI TS-6 non parte. |
| Gate commerciale | Design partner resort individuato | 06/08/2027 | Accordo firmato; DPIA avviata. |
| **M3** | Primo servizio reale del pilota Restaurant | 03/09/2027 | Servizio completo senza Sev1. |
| **M4** | Pilota resort attivo con 3 moduli | 17/12/2027 | Tenant con Hotel, Restaurant e Club attivi. |
| Gate di misura | Avvio della Fase 2 | Non prima del 20/03/2028 | ADR con metrica o contratto che giustifica l'estrazione. |

### 6.4 Calendario indicativo (baseline)

Date calcolate su 1 sviluppatore con assistenza AI, con pause a Natale e ad agosto, a capacità piena cioè senza la riserva di supporto del Club in produzione: la proiezione con la riserva è nel §4.6. Questa tabella è la baseline: non si modifica quando le date slittano (si aggiorna solo la tabella di avanzamento in testa), così piano e realtà restano confrontabili.

| Fase o evento | Inizio | Fine |
|---|---|---|
| TS-0 Sicurezza, rete di test, fonte di verità (hotfix sull'ambiente in uso entro il 18/09/2026; LOI pilota entro il 02/10/2026) | 14/09/2026 | 02/10/2026 |
| TS-1 Core minimo: entitlement, stato tenant, `withTenantRoute`, confini | 05/10/2026 | 30/10/2026 |
| TS-2 AI Gateway v0, OCR F4, residui bloccanti e magazzino intelligente | 02/11/2026 | 02/12/2026 |
| TS-3 PostgreSQL (lavoro 23/11–18/12 e 04/01–22/01) | 23/11/2026 | 22/01/2027 |
| Pausa natalizia | 21/12/2026 | 01/01/2027 |
| TS-4 Cloud UE e go-live pilota Club | 25/01/2027 | 19/02/2027 |
| M1 Prima serata del pilota Club in produzione | 27/02/2027 | 27/02/2027 |
| TS-5 Pilota in esercizio: RLS, permessi, worker, billing | 22/02/2027 | 09/04/2027 |
| M2 Pilota pagante + almeno 2 club attivi; gate LOI Restaurant | 09/04/2027 | 09/04/2027 |
| TS-6 Fondamenta multi-verticale | 12/04/2027 | 28/05/2027 |
| TS-7 Restaurant MVP (sviluppo 31/05–30/07, pilota dal 23/08) | 31/05/2027 | 03/09/2027 |
| Pausa estiva | 02/08/2027 | 20/08/2027 |
| M3 Primo servizio reale del pilota Restaurant | 03/09/2027 | 03/09/2027 |
| TS-8 Hotel MVP resort-first | 06/09/2027 | 26/11/2027 |
| M4 Pilota resort attivo con 3 moduli | 17/12/2027 | 17/12/2027 |
| TS-9 Client nativi, integrazioni, AI locale (pausa 20/12–31/12; TS-9.1–9.2 anticipabili dal 12/04/2027 con un secondo dev) | 29/11/2027 | 17/03/2028 |
| TS-10 Fase 2 a trigger (prima ondata); Fase 3 dal secondo semestre 2028 su contratto | 20/03/2028 | 09/06/2028 |

```mermaid
gantt
  title Tavo System - calendario indicativo (1 dev + AI)
  dateFormat YYYY-MM-DD
  axisFormat %m/%y
  section Fondamenta e pilota Club
  TS-0 Sicurezza e test              :ts0, 2026-09-14, 2026-10-02
  TS-1 Core minimo                   :ts1, 2026-10-05, 2026-10-30
  TS-2 AI Gateway v0                 :ts2, 2026-11-02, 2026-11-20
  TS-3 PostgreSQL                    :ts3, 2026-11-23, 2027-01-22
  Pausa natalizia                    :crit, p1, 2026-12-21, 2027-01-01
  TS-4 Cloud UE e go-live            :ts4, 2027-01-25, 2027-02-19
  M1 Prima serata pilota             :milestone, m1, 2027-02-27, 0d
  section Crescita e multi-verticale
  TS-5 Pilota in esercizio           :ts5, 2027-02-22, 2027-04-09
  M2 Pilota pagante e 2 club         :milestone, m2, 2027-04-09, 0d
  TS-6 Fondamenta multi-verticale    :ts6, 2027-04-12, 2027-05-28
  TS-7 Restaurant MVP                :ts7, 2027-05-31, 2027-09-03
  Pausa estiva                       :crit, p2, 2027-08-02, 2027-08-20
  M3 Primo servizio Restaurant       :milestone, m3, 2027-09-03, 0d
  TS-8 Hotel MVP                     :ts8, 2027-09-06, 2027-11-26
  M4 Resort con 3 moduli             :milestone, m4, 2027-12-17, 0d
  section Client, AI locale, scala
  TS-9 Client, integrazioni, AI      :ts9, 2027-11-29, 2028-03-17
  Pausa natalizia 2027               :crit, p3, 2027-12-20, 2027-12-31
  TS-10 Fase 2 prima ondata          :ts10, 2028-03-20, 2028-06-09
```

### 6.5 Scenario con un secondo sviluppatore

| Parallelizzazione | Risparmio stimato | Effetto sul calendario |
|---|---|---|
| TS-2 in parallelo a TS-3.1 | circa 3 settimane | TS-3 può chiudersi prima della pausa natalizia o assorbire gli sforamenti senza toccare il go-live. |
| TS-6.1 e TS-6.2 in parallelo a TS-5 | circa 4 settimane | Pilota Restaurant verso l'inizio di luglio 2027, prima della pausa estiva. |
| TS-9.1 e TS-9.2 dal 12/04/2027 | Anticipo di diversi mesi per l'App Staff rispetto alla baseline (fine 2027) | App Mobile Staff in beta già durante TS-7. |

---

## 7. Integrazione con la Roadmap Master esistente

### 7.1 Cosa si porta dietro da F1..F12

Ogni voce ancora aperta in `Tavo_Roadmap_Master.md` v1.12 ha una destinazione precisa. La colonna "Note" va aggiornata con l'esito del triage di TS-2.3 (bloccante / non bloccante).

| Voce della Roadmap Master | Destinazione nella nuova roadmap | Note |
|---|---|---|
| F1 residui: B.10 UI tavoli extra, B.11 dettaglio serata a 5 sezioni, B.13 filtri archivio | Backlog di TS-5.1 | Triage 29/09/2026: nessuna voce indicata come bloccante dal pilota. I bloccanti reali indicati per iscritto sono velocità dell'inventario (1h30 contro un obiettivo di 15 min) e visibilità di bolle/ordini fornitore → TS-2.4 anticipata con priorità sulla conta rapida; in TS-2.3 corretti i 2 problemi di wayfinding (voce "Ordini serata", tab "Bolle e carichi", rimando incrociato). |
| F2 serata multi-piantina (UI su `drizzle/0065`) ed E2E del flusso admin piantina (`test.fixme`) | TS-2.3 | Il backend multi-stanza esiste già: la Master non lo registra. |
| F2 tipi di oggetto semantici (zona, bancone, dancefloor) | TS-7.1 | Nel venue condiviso con Restaurant. |
| F4 calibrazione OCR bolle (55%) e decisione sul motore OCR | TS-2.2 tramite AI Gateway con eval set; parser per fornitore in TS-5.1 | Il motore è di fatto un LLM esterno; la scelta passa alla policy del gateway. |
| F4 report PDF serata magazzino; integrazione real-time E.13 | Report in TS-5.1; scarico real-time generalizzato in TS-7.3 | |
| F5 editor menu avanzato | Backlog TS-5.1; allergeni e varianti in TS-7.4 | Triage 29/09/2026: non bloccante. |
| F6 G.3 una lista per evento, G.8 storico ingressi del cliente | G.3 in TS-5.1; G.8 in TS-6.3 (su CRM) | Triage 29/09/2026: non bloccanti. |
| F8 I.6 E2E Playwright | TS-0.2 (base in CI), TS-4.4 (flussi su build di produzione), TS-6.1 (URL legacy) | |
| F8 I.7 security review / pen-test | Fix bloccanti in TS-0.1; review in TS-4.3; RLS in TS-5.2 | |
| F8 I.9 backup e DR, I.10 monitoring, A.12 telemetria errori | TS-4.3; DR enterprise in TS-10.3 | |
| F8 I.11 performance profiling | TS-4.3 e p95 nei criteri di TS-1.2 | |
| F8 I.12 CI/CD staging e prod | CI in TS-0.2; CD in TS-4.1 | |
| F9 J.1–J.4 (manifest, service worker, install, push già nel codice) | Verifica e aggiornamento dei testi in TS-4.4 | La tabella §6.J della Master li segna ancora 🔴 anche se esistono. |
| F9 J.5 performance budget, J.7 cookie banner, legale DRAFT 50%, J.9 email stilizzate | TS-4.4 (provider AI nella privacy già in TS-2.2); registry dei template in TS-5.4 | |
| F9 J.6 dominio, SSL, CDN; J.10 status page | TS-4.1 e TS-4.3 | |
| F9 J.8 onboarding self-service | TS-5.1 | |
| F10 Desktop Electron (0%) | ADR in TS-5.5; kiosk PWA come ponte; bridge stampanti in TS-7.3; app desktop in TS-9.3 solo se serve | |
| F11 Mobile Expo (15% dichiarato, circa 5% reale) | PWA staff in TS-4.4; ADR in TS-5.5; bearer e packages in TS-9.1; Expo Staff in TS-9.2 | |
| F12 pagamenti integrati (Stripe vs Nexi/SumUp) | Stripe Billing SaaS in TS-5.5; ledger `core.payments` in TS-7.4; POS in TS-9.3 | |
| F12 stampanti termiche, push, white-label | Stampanti in TS-7.3; push su outbox in TS-5.4; white-label in TS-10.3 | |
| Auth residui: magic link, passkeys, 2FA + "Ricordami" | TS-9.1 (con `platform.sessions`); 2FA del platform admin in TS-0.1 | La voce "2FA recovery codes mancanti" è superata: esistono `recovery_codes` e `api/me/2fa/recovery-codes`. |
| Multi-tenancy 98%: matrice dei permessi visibile | TS-5.3 | |
| Test 65%: coverage di magazzino e menù; I.5 coverage integration 80% sul core | TS-3.3 fissa e misura una soglia di copertura sui service di magazzino, menu, prenotazioni, live e ordini durante il passaggio a PGlite; i buchi residui vanno nel backlog di TS-5.1 | Soglia proposta: 80% delle righe dei service indicati, misurata in CI. |
| Tavoli e prenotazioni 93%: no-show automatico negli edge case | TS-5.4 (no-show schedulato nel worker, con test sui casi limite della regola "creata prima della deadline") | |
| Live 95%: polish UX; Menù 95%: categorie estese; Ordini: apertura diretta del singolo ordine dal deep-link; Analytics: export XLSX (H.7) e dashboard drag&drop | Backlog di TS-5.1, con triage settimanale col pilota | Nessuna è bloccante per il go-live. |
| I.8 GDPR: export dei dati utente, cancellazione, retention policy | TS-6.3 (export e cancellazione per cliente e per account utente, retention policy applicata da job); retention di `ai_requests` in TS-5.4 | |
| Capacità della sez. 6 dello schema non presenti nella Master (biglietti, prevendite, commissioni PR, asporto, fidelity, fornitori) | TS-5.3 (ruoli sicurezza e accoglienza), TS-9.5, TS-9.3 | Vedi la tabella del §1.10 e la decisione D-15. |
| Decisioni §8.3 (OCR engine, realtime, auth, piani, hosting, pagamenti) e §8.4 (DB di produzione) | Chiuse o riformulate in ADR-001 (TS-0.4) e nelle decisioni aperte con data (§8) | |
| `table_requests` deprecata, `pending_signups`, file morti, `.bak` | File in TS-0.3; tabelle non portate in PG (TS-3.2) | |
| Documenti obsoleti (A-Z v1.3, rimandi a `IMPLEMENTATION_ROADMAP.md`, spec §35.11) | TS-0.4 (legacy, spec del verticale Club, ADR-001) | |

### 7.2 Cosa cambia o viene superato

| Decisione esistente | Riconciliazione |
|---|---|
| Tavo_Roadmap_Master v1.12 "fonte di verità unica", con `.docx` gemello da tenere sempre allineato | Archiviata in `docs/legacy/club/` (TS-0.4). L'unica fonte diventa `docs/TAVO_SYSTEM_ROADMAP.md` in Markdown; `.docx` solo su richiesta; stime ricalcolate su 1-2 dev + AI. |
| `TAVO_SYSTEM_SPEC` §32 e §34: decisioni vincolanti e istruzioni agli assistenti AI (Cursor) | ADR-001 elenca le decisioni superate; la spec diventa la specifica del verticale Club; le regole Tavo System per Claude Code vanno in `CLAUDE.md`. |
| Modello a "tre mondi" (personale, club, admin) con routing `/app/club/[clubSlug]` | Core + verticali + client; routing `/app/t/[tenantSlug]/<modulo>` in TS-6.1, con 308 e rewrite di compatibilità. |
| `tenants.type` `club`/`personal`, con tenant `personal` creato a ogni signup via email | Il tenant diventa unità di licenza con piano e moduli (TS-1.1); `personal` e `customer` non vengono migrati in PG e l'area personale lavora su `user_id` (TS-3.2). |
| Piani di abbonamento "rimandati a fine sviluppo" (§1, §8.3); piantina come "feature premium" dedotta dai dati | Entitlement subito con `source = manual` e feature `club.floorplan` (TS-1.1); pricing e Stripe in TS-5.5. |
| §8.4: SQLite fino al primo pilota, poi Turso, Postgres oltre 5 locali, stima 1-2 settimane | PostgreSQL prima del go-live (TS-3, 7 settimane) su dati quasi vuoti; libsql solo come passo tecnico intermedio. |
| Decisione aperta sul motore OCR (Tesseract, Vision, Mindee) e chiamata diretta ad Anthropic | Il motore lo sceglie la policy dell'AI Gateway (TS-2), il modello si decide con l'eval set, l'AI locale arriva in TS-9.4. |
| §7.1 "Modulo Clienti fuori dalla V1" | CRM core con consensi in TS-6.3, prima di Restaurant. |
| §14.1–14.3: ruoli solo club, un solo ruolo per club, ruolo di tenant `admin` | Claim `pa` separata in TS-0.1; ruolo core più ruolo di modulo opzionale e migrazione `admin → manager` in TS-5.3. |
| §35.11 "una sede = una piantina" | Superata da `drizzle/0065_floorplan_multiroom.sql` (multi-stanza); UI della serata in TS-2.3. |
| §2 e F10: desktop Electron che incapsula la webapp; F11: un'unica app Expo | PWA installata + kiosk `/dispositivo` come ponte; ADR in TS-5.5; App Staff (TS-9.2) separata dall'App Clienti (TS-9.3); desktop solo per le periferiche. |
| F12: pagamenti e integrazioni dopo la v1.0 | Billing e pagamenti diventano Core (TS-5.5, TS-7.4); integrazioni in TS-8.4 e TS-9.3. |
| Posizionamento "sistema operativo per la nightlife"; domini `tavoclub.it` e `tavo.app`; `TavoSitoVetrina` separato | Piattaforma hospitality (minimo in TS-4.4, completo in TS-6.4); dominio unico entro il 04/01/2027; web-public unificato in TS-9.1. |
| Schema sez. 8: `/apps`, `/packages` e `/modules` separati fin dall'inizio | In Fase 1 i moduli stanno in `src/modules` dentro l'unica app; `packages` e app separate in TS-9.1 quando c'è il consumer mobile; `/modules` di primo livello solo in Fase 2. |
| Schema sez. 3: nomi tabella con prefisso (`club_events`, `platform_users`) in un unico DB | Stessi confini realizzati con `pgSchema` (`club.events`, `platform.users`) al cutover; separazione fisica in TS-10.2. |
| Realtime SSE single-instance (`docs/realtime-sse.md`); auth solo JWT in cookie (§8.3) | SSE mantenuto con Redis pub/sub (TS-6.5); revoca JWT applicata ovunque (TS-0.1); sessioni e bearer in TS-9.1. |
| Definition of Done in 10 punti (§9) | Estesa in TS-0.4 (§9 di questo documento): campi standard, modulo inattivo = 403, matrice di sicurezza, AI via gateway, CI verde, log strutturati. |

### 7.3 Cosa si conserva

Diversi principi della Roadmap Master e della spec V1 sono solidi e diventano regole di piattaforma:

- **Separazione netta tra front-end e logica** (spec §2.1; DoD punto 3): UI → API → service → repository → DB. Diventa la regola dei moduli e il guardrail G-10; va ripristinata nelle 8 pagine RSC con SQL diretto (TS-3.1).
- **Backend fonte di verità e salvataggio immediato** (spec §2.2–2.3, §30): vale per tutti i client, compresi mobile e desktop (G-13).
- **Concorrenza ottimistica** con `expectedUpdatedAt` e semantica `applied`/`no_op`/`stale` (`src/lib/optimistic-write-codes.ts`): diventa standard del Core, con colonna `version` su PG (G-14).
- **Envelope API standard con `requestId` ed errori strutturati** (`src/lib/api-response.ts`, usato da 152 route su 159): base di `packages/api-client` e del logging (G-15).
- **Chiavi di idempotenza sulle mutazioni critiche** (`src/lib/idempotency.ts`): estese a pagamenti, webhook e job (G-16).
- **Multi-tenant con autorizzazione lato server e test di sicurezza** (spec §2.4; `cross-tenant-isolation.integration.test.ts`): centralizzati in `withTenantRoute` e nella matrice (G-01).
- **Mentalità "ruolo + permesso"** (spec §15.7) e scope per sede `ALL`/`LIMITED` (`src/lib/location-scope.ts`): base del registro permessi (TS-5.3).
- **Confini di scrittura imposti dal lint** (plugin `event-table-live-boundary` in `eslint.config.mjs`): pattern generalizzato ai confini tra moduli (G-11).
- **Definition of Done per modulo**: recepita ed estesa nel §9.

### 7.4 Numeri della Roadmap Master da non ereditare

| Affermazione della Master | Valore reale al 13/09/2026 |
|---|---|
| "64 migration 0000→0062" | 67 file `.sql` fino a `0065`, 60 voci nel journal, 7 orfane |
| "~35 repository" | 45 |
| "Solo 3 file usano SQL raw"; migrazione Postgres "1-2 settimane" | 33 file con `sqliteDb`, 183 `.prepare()`, 35 transazioni sincrone in 15 file; stima reale 5-8 settimane |
| "Schema ~650 righe" | circa 1370 righe |
| Tabelle §6.A e §6.I con A.9, A.10, I.1, I.2, I.4 segnati 🔴 | Dichiarati completati altrove nello stesso documento |
| Calendario Q2 2026–Q2 2027 con 2 dev senior, designer e QA | Team reale: 1 sviluppatore con AI, eventualmente un secondo dev |

---

## 8. Decisioni aperte

Le decisioni sono ordinate per scadenza. Quando una decisione viene presa si scrive un ADR in `docs/adr/`, si aggiorna la colonna "Stato" con il link e, se la scelta differisce dalla raccomandazione, si verificano gli impatti sulle fasi collegate.

| ID | Domanda | Opzioni | Raccomandazione | Entro | Stato |
|---|---|---|---|---|---|
| D-01 | Partire col pilota in stagione su SQLite prima di PostgreSQL? | (a) Go-live solo dopo PG (27/02/2027); (b) pilota assistito su host singolo SQLite + Litestream dopo TS-2 (dicembre 2026), un solo tenant, cutover in TS-3 | Go-live dopo PG, a meno che la LOI imponga una partenza a dicembre; in quel caso l'opzione (b), senza billing e con cutover in una finestra diurna. | 02/10/2026 | Aperta |
| D-02 | Modello commerciale del pilota e strumento di fatturazione | (a) Canone pilot con fattura manuale SDI, poi Stripe; (b) pilota gratuito; (c) Stripe dal go-live | Canone pilot ridotto fatturato a mano tramite provider SDI dal 27/02/2027; Stripe Billing in TS-5.5. | 02/10/2026 | Aperta |
| D-03 | Schema URL per tenant e modulo | (a) `/app/t/[tenantSlug]/<modulo>` + `/api/t/[tenantSlug]/<modulo>`; (b) `/app/<verticale>/[slug]`; (c) sottodominio per tenant | (a): il resolver di TS-1.2 va progettato così da subito, mentre gli URL si spostano in TS-6.1. | 05/10/2026 | Chiusa 18/09/2026 — [ADR-002](adr/ADR-002-schema-url-tenant-modulo.md), opzione (a) |
| D-04 | Aggiungere un secondo sviluppatore (assunzione o contractor)? | (a) Solo founder + AI; (b) secondo dev da novembre 2026; (c) secondo dev da aprile 2027 | Da novembre 2026 se il budget lo permette (TS-2 in parallelo a TS-3.1, circa −3 settimane); al più tardi da aprile 2027 per parallelizzare TS-6 e TS-9.1–9.2. | 30/10/2026 | Aperta |
| D-05 | OCR dei DDT (dati riservati) su provider esterno prima dell'AI locale | (a) Sì, con opt-in, DPA e conferma umana; (b) no finché non c'è AI locale; (c) ibrido: Tesseract locale + LLM su testo anonimizzato | Sì, con opt-in per tenant (`allow_external_confidential`), DPA e no-training, informativa aggiornata e conferma umana; rivalutare in TS-9.4 con lo stesso eval set. | 02/11/2026 | Aperta |
| D-06 | Provider cloud: hosting, PostgreSQL, storage, Redis | (a) PaaS a container UE + PG gestito (per esempio Neon o Supabase usato solo come PG) + R2; (b) Vercel + DB gestito; (c) IaaS gestito in proprio | (a): processo Node persistente per SSE e worker, PG gestito UE con PITR, R2; Redis gestito da TS-6.5. | 23/11/2026 | Aperta |
| D-07 | Namespace PostgreSQL per le tabelle | (a) `pgSchema` `platform`/`core`/`club` al cutover; (b) prefissi `club_*` in `public`; (c) port 1:1 con rinomina in TS-6 | (a), a costo marginale perché in TS-3.1 il SQL raw sparisce; fallback 1:1 con `ALTER TABLE … SET SCHEMA` in TS-6 se TS-3 sfora il 22/01/2027. | 23/11/2026 | Aperta |
| D-08 | Dominio canonico e brand pubblico | (a) Dominio neutro di piattaforma (www/app); (b) `tavoclub.it`; (c) `tavo.app` | Un dominio neutro di piattaforma; `tavoclub.it` al massimo come redirect alla directory Club. Va deciso prima di OAuth e SMTP di produzione. | 04/01/2027 | Aperta |
| D-09 | Destino del ruolo di tenant `admin` e ruoli per modulo | (a) `admin → manager` + ruolo core + ruolo di modulo opzionale; (b) rinomina in `tenant_admin`; (c) multi-ruolo libero | Claim `pa` già in TS-0.1; in TS-5.3 `admin → manager` e un ruolo core per membership con ruolo di modulo opzionale, dopo verifica col pilota. | 22/02/2027 | Aperta |
| D-10 | Tecnologia della coda di job | (a) pg-boss su PostgreSQL; (b) BullMQ su Redis; (c) servizio gestito | pg-boss: nessuna infrastruttura in più; BullMQ solo se il throughput lo richiede in Fase 2. | 22/02/2027 | Aperta |
| D-11 | App Mobile Staff e bridge periferiche (F10/F11) | (a) PWA kiosk + agente locale per le stampanti; (b) Expo Staff + Electron; (c) solo PWA | PWA kiosk finché il pilota non chiede push native o camera offline; agente locale leggero per le stampanti delle comande; Electron solo per librerie POS specifiche. | 09/04/2027 | Aperta |
| D-12 | Modello ordini per Restaurant | (a) Tabelle `restaurant` separate + catalog/inventory/payments condivisi; (b) generalizzare `event_orders`; (c) order-core comune subito | (a), con i condivisi estratti in TS-7.1; order-core comune solo se la duplicazione supera circa il 30%. | 28/05/2027 | Aperta |
| D-15 | Collocazione e modalità di TS-9.5 (biglietti e prevendite Club, commissioni PR, asporto, fidelity, promozioni, recensioni, fornitori) | (a) Epica TS-9.5 dopo TS-9.4, come nel piano; (b) biglietti, prevendite e commissioni PR anticipati subito dopo TS-7.4, in parallelo a TS-8 con un secondo sviluppatore; (c) biglietti tramite una piattaforma di ticketing esterna integrata con webhook invece che nativi | (a), progettando già in TS-7.4 il ledger `core.payments` in modo che regga vendite online a clienti finali; passare a (b) se almeno 2 club paganti chiedono le prevendite entro M2. La scelta del provider di pagamento per i clienti finali (distinto da Stripe Billing per gli abbonamenti) fa parte della decisione. | 28/05/2027 | Aperta |
| D-13 | Terzo verticale: hotel puro o resort multi-modulo | (a) Resort Hotel + Restaurant + Club; (b) hotel puro | Resort: valida il tenant multi-modulo e riusa Club e Restaurant. | 06/08/2027 | Aperta |
| D-14 | Hosting dell'AI locale | (a) GPU a noleggio dedicata in UE; (b) server propri in colocation; (c) solo provider esterni con zero data retention in UE | GPU a noleggio in UE dietro API OpenAI-compatibile; server propri, e con essi il backup secondario on-premise della sez. 4 dello schema (TS-10.3), quando volumi e contratti lo giustificano. Fino ad allora il backup off-site resta su un secondo provider cloud UE (TS-4.3). | 26/11/2027 | Aperta |

**Scelte già incorporate in questo piano** (da registrare in ADR-001, riapribili solo con un nuovo ADR): permessi e ruoli di sistema definiti in codice, con tabelle `roles`/`role_permissions` solo per ruoli custom enterprise (TS-10.3); licenza dei moduli sul tenant, con `vertical` opzionale sulla sede; tenant `personal` e ruolo `customer` non migrati; timestamp `timestamptz` esposti come stringhe ISO; test su PGlite più job settimanale su Postgres reale; soft delete solo sulle entità di business; RLS attivata dopo la stabilizzazione su PG e prima del secondo tenant; moduli in `src/modules` dentro l'unica app per tutta la Fase 1; interfaccia in solo italiano ma con etichette e vocabolario centralizzati per modulo. Resta da decidere dentro TS-3.2 quale sistema di template piantine sopravvive tra `floorplan_templates` e `global_floorplan_layouts`.

---

## 9. Definition of Done di piattaforma

La DoD della Roadmap Master (§9) resta valida e viene estesa con i requisiti Tavo System. Una PR che chiude un task soddisfa i punti applicabili; una PR che chiude un'epica li soddisfa tutti, oltre ai criteri di accettazione dell'epica. La checklist è copiata in `.github/pull_request_template.md` (TS-0.4).

### 9.1 Base ereditata dalla Roadmap Master

1. Schema e migrazione.
2. Repository.
3. Service, senza logica di business in API o UI.
4. API con envelope standard, concorrenza ottimistica e idempotenza dove servono.
5. UI con stati di caricamento, vuoto ed errore.
6. Permessi verificati lato server.
7. Test dei casi felici più almeno tre casi limite: cross-tenant, `stale`, conflitto.
8. Documentazione aggiornata.
9. Audit delle azioni rilevanti.
10. Smoke test eseguito da una persona diversa dall'autore.

### 9.2 Estensioni Tavo System

| ID | Requisito | Verifica | Obbligatorio da |
|---|---|---|---|
| P-01 | Ogni tabella importante nuova ha `tenant_id` (se è dato di tenant) e i campi standard; gli indici hanno `tenant_id` come prima colonna. | Review dello schema; `standard-fields.integration.test.ts`. | TS-1.1 (tabelle nuove), TS-3.2 (tutte) |
| P-02 | Le entità di business usano soft delete con unique parziali `WHERE deleted_at IS NULL`. | Test "nome riutilizzabile dopo cancellazione". | TS-6.3 |
| P-03 | Ogni route tenant usa `withTenantRoute` dichiarando modulo, feature e ruoli o permessi. | Regola di lint; review. | TS-1.2 |
| P-04 | Modulo inattivo = 403 in API e voce UI nascosta; feature non inclusa = `FeatureGate`. | Matrice (caso modulo inattivo); component test di navigazione. | TS-1.1, TS-6.4 |
| P-05 | Ogni nuova route entra nella matrice di sicurezza: 401 anonimo, 403 altro tenant, 403 modulo inattivo, 423 tenant sospeso, 404 risorsa altrui. | `tenant-route-matrix.integration.test.ts` rigenerato. | TS-1.2 |
| P-06 | Ogni nuova tabella con `tenant_id` ha la policy RLS. | `rls.integration.test.ts` esteso. | TS-5.2 |
| P-07 | I controlli di accesso usano chiavi del registro permessi, mai array di ruoli. | `git grep` sugli array di ruoli; snapshot della matrice dei permessi. | TS-5.3 |
| P-08 | Le azioni rilevanti sono registrate con `audit.record()`. | `git grep` sulle scritture dirette in `audit_log`. | TS-5.4 |
| P-09 | L'AI si usa solo tramite gateway, con task registrato, sensibilità dichiarata e test con `FakeAiProvider`; i suggerimenti che modificano dati richiedono approvazione. | `git grep` sugli SDK; lint; test del task. | TS-2.1 |
| P-10 | Email, push, SMS e chiamate AI non interattive passano da outbox o coda. | Test con provider irraggiungibile. | TS-5.4 |
| P-11 | I file passano da `StoragePort` con chiave per tenant. | Lint sulle scritture su filesystem; test cross-tenant sul file. | TS-4.2 |
| P-12 | Log strutturati con `requestId` e `tenantId`; nessun messaggio interno di librerie o provider esposto al client. | Review; test della route. | TS-4.3 |
| P-13 | Confini modulari rispettati; nessun vocabolario verticale nel Core. | `pnpm lint`; `scripts/check-import-graph.ts`; `git grep` sul vocabolario in `src/modules/core`. | TS-1.3, TS-6.2 |
| P-14 | CI verde (`pnpm typecheck`, `pnpm lint`, `pnpm test:integration`, `pnpm build`); `pnpm test:e2e` a chiusura epica. | Check obbligatori della branch protection. | TS-0.2 |
| P-15 | PR con ID `TS-n.m`; tabella di avanzamento aggiornata alla chiusura dell'epica; ADR per ogni decisione architetturale. | Review. | TS-0.4 |

---

## 10. Rischi principali e mitigazioni

| # | Rischio | Mitigazione | Fasi |
|---|---|---|---|
| R-01 | Falle sfruttabili oggi (admin di club = platform admin, role injection nel join, revoca sessioni inefficace) esposte fino al rilascio. | TS-0.1 isolata come hotfix rilasciato sull'ambiente in uso entro il 18/09/2026, prima di CI e igiene, con test di regressione dedicati. | TS-0 |
| R-02 | Migrazione PG sottostimata (33 file con SQL raw, 35 transazioni sincrone in 15 file, ETL con dati sporchi). | Passo libsql e freeze delle feature Club in TS-3 (solo hotfix); due dry-run ETL; se si sfora il 22/01/2027, fallback 1:1 senza `pgSchema` e go-live spostato al massimo di 2 settimane. | TS-3, TS-4 |
| R-03 | Refactor eseguiti con una rete di test sottile (2 E2E, 8 route su 75 coperte cross-tenant, DB di test clonato). | TS-0.2 prima di ogni refactor; matrice delle route generata in TS-1.2 prima dei codemod; ondate piccole con tag `club-vX.Y.Z`. | TS-0, TS-1, TS-3, TS-6 |
| R-04 | Supporto al pilota e attività da founder (vendite, amministrazione) riducono la capacità di sviluppo. | 20-30% della capacità riservato dal go-live (TS-5 in poi), non incluso nell'effort netto delle stime e quindi proiettato sulle date nel §4.6; runbook di serata e reperibilità definita; rilasci mai nel weekend; decisione sul secondo dev entro il 30/10/2026. | TS-4..TS-9 |
| R-05 | Produzione single-instance fino a TS-6.5 (bus SSE e rate limit in memoria). | PITR con restore drill, healthcheck con restart automatico, deploy fuori dall'orario delle serate, fallback cartaceo nel runbook. | TS-4..TS-6 |
| R-06 | Cambi di permessi e URL visibili agli utenti in produzione. | Snapshot della matrice ruolo × route, comunicazione preventiva al pilota, 308 e rewrite coperti da E2E, header `Deprecation` e log sui vecchi path per 6 mesi. | TS-5, TS-6 |
| R-07 | RLS configurata male (`SET LOCAL` mancante nel pool, letture fuori transazione che con RLS forzata restituiscono 0 righe, ruolo con `BYPASSRLS`). | `SET LOCAL` solo dentro `runInTransaction`, handle del database per richiesta esposto da `withTenantRoute`, ruolo applicativo non owner, `rls.integration.test.ts` e suite completa su Postgres reale, `FORCE ROW LEVEL SECURITY` prima del secondo tenant. | TS-5 |
| R-08 | Overfitting sul primo locale e astrazione prematura del Core. | Almeno 3 club prima di TS-6; MVP Restaurant firmato col design partner; moduli condivisi estratti solo in TS-7.1; Fase 2 solo su trigger misurati. | TS-5..TS-10 |
| R-09 | GDPR: DDT su provider AI extra-UE, dati personali dei clienti, documenti degli ospiti. | Consenso per tenant, DPA/no-training e informativa in TS-2.2; task `restricted` fail-closed; DPIA prima di TS-8. | TS-2, TS-6, TS-8, TS-9 |
| R-10 | Stagionalità: go-live Club a fine febbraio, pilota Restaurant a cavallo di agosto. | Decisione sul pilota anticipato entro il 02/10/2026 (D-01); go-live Restaurant dopo la pausa estiva; con un secondo dev anticipo a luglio 2027. | TS-4, TS-7 |
| R-11 | Deriva documentale: Claude Code applica decisioni legacy (tre mondi, SQLite, tenant `personal`). | `CLAUDE.md` e ADR-001 in TS-0.4, ID `TS-n.m` in ogni PR, aggiornamento della roadmap a fine fase. | Tutte |
| R-12 | Costi infrastrutturali ricorrenti prima dei ricavi. | Single-instance e servizi gestiti minimi fino a TS-5; Redis solo in TS-6.5; GPU solo in TS-9.4. | TS-4..TS-9 |

---

## Appendice A — Mappatura tabelle attuali → area e nome target

I nomi target presuppongono la decisione D-07 (`pgSchema` al cutover). Con il fallback 1:1 i nomi restano quelli attuali in `public` e lo spostamento negli schemi avviene in TS-6 con `ALTER TABLE … SET SCHEMA`. Gli identificatori TypeScript di Drizzle (per esempio `memberships`, `products`) possono restare invariati anche quando cambia il nome fisico. Le anagrafiche condivisibili (sedi, piantine, tavoli, catalogo, magazzino) nascono nello schema `core` per evitare un secondo cambio di schema quando il loro codice passa in `src/modules/shared` (TS-7.1). "Globale" indica tabelle senza `tenant_id` per scelta.

### A.1 Tabelle esistenti

| Tabella attuale (SQLite) | Area | Nome target (PostgreSQL) | `tenant_id` | Azioni e note | Fase |
|---|---|---|---|---|---|
| `users` | platform | `platform.users` | globale | Aggiungere `updated_at`, `created_by`, `updated_by`; unificare i timestamp (oggi `created_at` TEXT e `email_verified_at`/`last_login_at`/`tokens_valid_after` INTEGER); `disabled_at` resta. | TS-3.2 |
| `pending_users` | platform (tecnica) | `platform.pending_users` | globale | Tabella con TTL; assorbe il ruolo di `pending_signups`. | TS-3.2 |
| `pending_signups` | deprecata | — (DROP) | — | Repo mai importato; non portata in PG. | TS-0.3, TS-3.2 |
| `email_verification_tokens` | platform (tecnica) | `platform.email_verification_tokens` | globale | TTL; pulizia via job. | TS-3.2, TS-5.4 |
| `tenants` | platform | `platform.tenants` | — | `status` esteso (TS-1.1); `plan` → riferimento a `plans.code`; `organization_id` nullable; `updated_at`, `deleted_at`; tipo `personal` eliminato. | TS-1.1, TS-3.2 |
| `memberships` | platform | `platform.user_tenants` | NOT NULL | Ruolo core + ruoli di modulo; unique parziale `(tenant_id, user_id) WHERE revoked_at IS NULL`; `scope_location_ids_json` → `jsonb`; membership `customer` non migrate. | TS-3.2, TS-5.3 |
| `platform_admins` | platform | `platform.platform_admins` | globale | Fonte unica della claim `pa`. | TS-0.1 |
| `invites` | platform | `platform.tenant_invites` | NOT NULL | `revoked_at` in `timestamptz`; ruoli presi dal registro permessi. | TS-3.2, TS-5.3 |
| `access_requests` | platform | `platform.tenant_access_requests` | `target_tenant_id` | AFFILIATE solo al platform admin (TS-0.1); tipi generalizzati rispetto a `AFFILIATE_CLUB`/`JOIN_CLUB`. | TS-0.1, TS-6.2 |
| `auth_challenges` | platform (tecnica) | `platform.auth_challenges` | globale | TTL; candidata a Redis. | TS-3.2 |
| `oauth_accounts` | platform | `platform.oauth_accounts` | globale | Aggiungere `updated_at`. | TS-3.2 |
| `oauth_states` | platform (tecnica) | `platform.oauth_states` | globale | TTL; candidata a Redis. | TS-3.2 |
| `password_reset_tokens` | platform (tecnica) | `platform.password_reset_tokens` | globale | TTL. | TS-3.2 |
| `email_change_requests` | platform (tecnica) | `platform.email_change_requests` | globale | TTL. | TS-3.2 |
| `recovery_codes` | platform (tecnica) | `platform.recovery_codes` | globale | 2FA. | TS-3.2 |
| `login_history` | platform | `platform.login_history` | globale | Append-only; candidata all'Audit DB. | TS-3.2, TS-10.1 |
| `audit_log` | platform | `platform.audit_logs` | nullable | Unico writer `audit.record()`; `ip`, `user_agent`, `request_id`, `before`/`after` in `jsonb`; append-only. | TS-5.4 |
| `idempotency_keys` | platform (tecnica) | `platform.idempotency_keys` | NOT NULL con FK | Il valore `''` attuale diventa FK valida o NULL; in futuro Redis con TTL. | TS-3.4, TS-6.5 |
| `locations` | core | `core.locations` | NOT NULL | `vertical` al posto di `kind`; `settings_json` → `jsonb`; campi standard; backfill di `updated_at` (oggi default `''`). | TS-3.2 |
| `location_zones` | core | `core.location_zones` | NOT NULL | Campi standard e soft delete; codice in `shared/venue`. | TS-3.2, TS-7.1 |
| `devices` | core | `core.devices` | NOT NULL | `location_id` opzionale; `revoked_at` in `timestamptz`; `updated_at`. | TS-3.2 |
| `notifications` | core | `core.notifications` | da aggiungere | `tenant_id` e `module`; indice su `user_id`. | TS-5.4 |
| `user_notification_prefs` | core | `core.notification_preferences` | globale (per utente) | Categorie per modulo. | TS-5.4 |
| `push_subscriptions` | core | `core.push_subscriptions` | globale (per utente) | `updated_at`. | TS-3.2 |
| `analytics_saved_views` | core | `core.analytics_saved_views` | NOT NULL | Portata in `schema.ts` (TS-0.2); `serata_id` → filtri `jsonb` generici. | TS-0.2, TS-8.3 |
| `floorplans` | core | `core.floorplans` | NOT NULL | `background_image` → `file_id`; soft delete. | TS-4.2, TS-6.3 |
| `floorplan_objects` | core | `core.floorplan_objects` | NOT NULL | `meta_json` → `jsonb`; tipi semantici (zona, bancone, sala). | TS-3.2, TS-7.1 |
| `floorplan_assignments` | core | `core.floorplan_assignments` | NOT NULL | Aggiungere `created_at` e campi standard. | TS-3.2 |
| `global_floorplan_layouts` | core (catalogo di piattaforma) | `core.floorplan_layouts` | globale | Da unificare con `floorplan_templates`: decisione in TS-3.2. | TS-3.2 |
| `floorplan_templates` | core (catalogo di piattaforma) | `core.floorplan_templates` o fusa | globale | Vedi riga precedente. | TS-3.2 |
| `floorplan_requests` | core | `core.floorplan_requests` | NOT NULL | Indice "una sola PENDING per tenant" (migrazione `0021` mai applicata). | TS-0.2, TS-3.2 |
| `venue_tables` | core + estensione club | `core.venue_tables` + estensione `club` | NOT NULL | `table_kind = live_event` e `created_for_event_id` nell'estensione club; soft delete. | TS-7.1 |
| `products` | core (catalogo) | `core.catalog_products` | NOT NULL | `image_url` → `file_id`; CHECK dichiarati; allergeni e varianti in TS-7.4. | TS-4.2, TS-7.1 |
| `product_categories` | core (catalogo) | `core.catalog_categories` | NOT NULL | Campi standard. | TS-3.2 |
| `product_volumes` | core (catalogo) | `core.catalog_units` | NOT NULL | Generalizzata oltre il beverage. | TS-7.1 |
| `menus` | core (catalogo) | `core.catalog_menus` | NOT NULL | Unique parziali dichiarati; `archived_at` resta. | TS-0.2, TS-7.1 |
| `menu_items` | core (catalogo) | `core.catalog_menu_items` | NOT NULL | CHECK `price_cents >= 0` dichiarato. | TS-0.2 |
| `warehouse_zones` | core (magazzino) | `core.inventory_zones` | NOT NULL | Indice parziale `is_main_warehouse = true`. | TS-3.2 |
| `warehouse_stock` | core (magazzino) | `core.inventory_stock` | NOT NULL | `created_at`; riserva con `UPDATE` condizionale. | TS-3.2, TS-3.3 |
| `stock_movements` | core (magazzino) | `core.inventory_movements` | NOT NULL | Append-only; `source_type` → `source_module` + `source_id`. | TS-7.1 |
| `stock_loads` | core (magazzino) | `core.inventory_loads` | NOT NULL | `ai_request_id`; soft delete. | TS-2.2, TS-6.3 |
| `stock_load_items` | core (magazzino) | `core.inventory_load_items` | da aggiungere | Backfill `tenant_id` dal padre. | TS-3.2 |
| `events` | club | `club.events` | NOT NULL | `updated_at`, soft delete; indice `(tenant_id, date_start)`; unique "una serata open". | TS-3.2, TS-6.3 |
| `formats` | club | `club.event_formats` | NOT NULL | `formats_tenant_name_unique` dichiarato, poi parziale per soft delete. | TS-0.2, TS-6.3 |
| `pr_lists` | club | `club.pr_lists` | NOT NULL | Campi standard. | TS-3.2 |
| `pr_list_entries` | club | `club.pr_list_entries` | NOT NULL | `customer_id` nullable; unique parziale su `checkin_code`. | TS-6.3 |
| `table_reservations` | club | `club.table_reservations` | NOT NULL | Array pax in `jsonb`, poi migrati su `core.payments`; `customer_id`; indice con `tenant_id` primo. | TS-3.2, TS-6.3, TS-7.4 |
| `event_orders` | club | `club.event_orders` | NOT NULL | Ha già `version`; soft delete sulle bozze. | TS-3.2 |
| `event_order_items` | club | `club.event_order_items` | da aggiungere | Backfill `tenant_id` dal padre. | TS-3.2 |
| `event_table_live` | club | `club.event_table_live` | NOT NULL | Colonna `version` al posto del lock su `updated_at`. | TS-3.2 |
| `public_club_profiles` | club | `club.public_profiles` | NOT NULL | `logo_asset_id` → `core.files`; creata dall'hook `onTenantProvisioned` del modulo club. | TS-4.2, TS-6.2 |
| `table_requests` | deprecata | — (DROP) | — | Zero usi; non portata in PG. | TS-3.2 |

### A.2 Tabelle nuove

| Tabella | Area | Scopo | Fase |
|---|---|---|---|
| `plans`, `plan_modules`, `plan_features`, `tenant_modules`, `tenant_feature_overrides` | platform | Entitlement: piani, moduli, feature e limiti per tenant | TS-1.1 |
| `ai_requests`, `tenant_ai_settings` | platform | Log, costi, consenso e budget AI | TS-2.1 |
| `organizations` | platform | Gruppi aziendali (`tenants.organization_id`) | TS-3.2 |
| `files` | core | Metadati degli oggetti in object storage | TS-4.2 |
| `membership_module_roles` (o colonna dedicata) | platform | Ruoli di modulo per membership | TS-5.3 |
| `notification_outbox` (+ schema pg-boss) | core | Consegna asincrona con retry; job schedulati | TS-5.4 |
| `tenant_subscriptions` | platform | Abbonamenti collegati a Stripe e agli entitlement | TS-5.5 |
| `customers`, `customer_consents` | core | CRM e consensi privacy | TS-6.3 |
| `restaurant.service_shifts`, `restaurant.reservations`, `restaurant.orders`, `restaurant.order_items`, ricette | restaurant | Verticale Restaurant | TS-7.2, TS-7.3 |
| `payments`, `payment_transactions`, allergeni e varianti di prodotto | core | Ledger incassi; catalogo esteso | TS-7.4 |
| `ai_suggestions` | core | Suggerimenti AI in attesa di approvazione | TS-7.4 |
| `hotel.room_types`, `hotel.rooms`, `hotel.rates`, `hotel.bookings`, `hotel.housekeeping_tasks`, `hotel.guest_requests` | hotel | Verticale Hotel (le richieste ospiti corrispondono a `hotel_guest_services` della sez. 3) | TS-8.1, TS-8.2 |
| Tabelle per API key e webhook in ingresso | core | Integrazioni | TS-8.4 |
| `sessions` | platform | Refresh token e revoca immediata | TS-9.1 |
| Endpoint e consegne dei webhook in uscita | core | Integrazioni in uscita | TS-9.3 |
| Chunk vettoriali con `tenant_id`; previsioni e consuntivi | core, club | RAG con pgvector; forecast affluenza | TS-9.4 |
| `club.ticket_types`, `club.tickets` (corrispondono a `club_tickets` della sez. 3), regole di commissione PR | club | Biglietti, prevendite con QR, commissioni PR | TS-9.5 |
| Tabelle di fidelity e promozioni, `core.inventory_suppliers` | core | Crescita Restaurant sul CRM; anagrafica fornitori del magazzino condiviso | TS-9.5 |
| `roles`, `role_permissions` | platform | Ruoli custom enterprise | TS-10.3 |

---

## Appendice B — Mappatura cartelle e file attuali → struttura target

### B.1 Struttura target

Durante la Fase 1 tutto resta in un'unica app Next.js e l'alias `@/*` non cambia. I file si spostano in `src/modules` in TS-6.2 (Core, notifiche, Club), in `src/modules/shared` in TS-7.1 (catalogo, magazzino, venue) e in `packages`/`apps` in TS-9.1. Prima di queste epiche il codice resta dove si trova, e solo il codice nuovo nasce direttamente nella struttura target (TS-1.3).

```text
src/
  app/                                  # solo page.tsx, layout.tsx e route.ts sottili
    app/t/[tenantSlug]/{team,sedi,audit,dispositivi,impostazioni,moduli,billing}   # TS-6.1
    app/t/[tenantSlug]/{club,restaurant,hotel}/...                                 # TS-6.1, TS-7, TS-8
    api/t/[tenantSlug]/{core,club,restaurant,hotel}/...                            # TS-6.1
  modules/
    core/{auth,tenancy,entitlements,permissions,members,devices,onboarding,platform,audit,files,ai,shell,customers,payments}
    billing/                            # TS-5.5 (abbonamenti, Stripe, webhook)
    notifications/{email,push}          # TS-5.4, TS-6.2
    analytics/                          # TS-8.3
    integrations/                       # TS-8.4
    shared/{catalog,inventory,venue}    # TS-7.1
    club/{events,live,reservations,orders,pr,tables,analytics,public,forecast}
    restaurant/                         # TS-7
    hotel/                              # TS-8
  shared/{http,client,realtime,reports,observability}
  ui/                                   # primitivi condivisi (TS-6.4)
  db/{client.ts,schema/{platform,core,club,restaurant,hotel}}
packages/{shared-types,validation,api-client}   # TS-9.1; ui, database, ai-gateway, utils solo al secondo consumer (§1.8)
apps/{web-admin,web-public,mobile}               # TS-9.1 (mobile = mobile-app dello schema)
apps/desktop                                     # TS-9.3, solo se l'ADR F10 lo richiede (desktop-app dello schema)
```

### B.2 Mappatura

| Attuale | Target | Fase | Note |
|---|---|---|---|
| `src/lib/auth.ts` | `src/modules/core/auth/session-token.ts` | TS-6.2 | Edge-safe (usato dal middleware); claim `pa` già da TS-0.1. |
| `src/lib/session.ts` | `src/modules/core/auth/session.ts` + `src/modules/core/permissions/` + ruoli club in `src/modules/club/roles.ts` | TS-5.3, TS-6.2 | Separare la parte client-safe (etichette, ruoli assegnabili). |
| `src/lib/auth-guards.ts` | `src/modules/core/auth/guards.ts` | TS-1.2, TS-6.2 | `requireFreshAuth` inglobato in `withTenantRoute`. |
| `src/lib/{policies,crypto,tokens}.ts`, `src/lib/oauth/{pkce,providers}.ts` | `src/modules/core/auth/` | TS-6.2 | |
| `src/lib/rbac.ts` | `src/modules/core/tenancy/tenant-context.ts` + `src/modules/core/permissions/` | TS-1.2, TS-5.3 | `requireTenantRole` sostituito dai permessi. |
| `src/lib/location-scope.ts` | `src/modules/core/tenancy/location-scope.ts` | TS-6.2 | Già agnostico rispetto al verticale. |
| `src/lib/club-route.ts` | `src/modules/core/tenancy/with-tenant-route.ts` | TS-1.2 | Assorbito dal wrapper. |
| `src/lib/club-scope-guard.ts` | `src/modules/club/shared/scope-guards.ts` | TS-6.2 | Meccanismo generico nel Core, resolver specifici nel Club. |
| `src/lib/space-switch.ts`, `src/app/app/AppSpaceSwitcher.tsx` | `src/modules/core/shell/workspace-switch.ts` | TS-6.1 | Path forniti dai manifest dei moduli. |
| `src/lib/cambusa/permissions.ts` | Registro permessi (`club.orders.*`) | TS-5.3 | |
| `src/lib/cambusa/{api-error-response,error-codes,http-status-for-code}.ts` | `src/modules/club/orders/{http,contracts}/` | TS-6.2 | |
| `src/lib/mailer.ts` | `src/modules/notifications/email/transport.ts` + template nei moduli | TS-5.4 | 10 funzioni con trasporto duplicato. |
| `src/lib/push.ts` | `src/modules/notifications/push/web-push.ts` | TS-6.2 | |
| `src/lib/{api-handler,api-response,structured-api-error,request-id,idempotency,optimistic-write-codes}.ts` | `src/shared/http/` (envelope e codici poi in `packages/shared-types`) | TS-6.2, TS-9.1 | |
| `src/lib/rate-limit.ts` | `src/shared/http/rate-limit.ts` dietro `RateLimiterPort` | TS-6.5 | Driver memory e Redis. |
| `src/lib/client/use-idempotency-key.ts`, `src/lib/optimistic-write-telemetry.ts` | `src/shared/client/` | TS-6.2 | Poi `packages/api-client`. |
| `src/lib/error-reporter.ts`, `src/instrumentation.ts` | `src/shared/observability/` | TS-4.3 | Via il sink su `data/errors.log`. |
| `src/lib/reports/{csv-builder,pdf-builder}.ts` | `src/shared/reports/` | TS-6.2 | Riusabili così come sono. |
| `src/lib/serata-sync-bus.ts` | `src/shared/realtime/` (`PubSubPort`) + canali in `src/modules/club/live/realtime/` | TS-6.5 | Modello "segnale → refetch" invariato. |
| `src/lib/{live-context-codes,live-patch-sync-gate,live-row,serata-*,optimistic-conflict-client,club-mutation-handlers}.ts` | `src/modules/club/live/{contracts,client,map}/` | TS-6.2 | |
| `src/lib/orders/*.ts` | `src/modules/club/orders/{client,contracts}/` | TS-6.2 | |
| `src/lib/{pax-paid,pax-payment,pax-prices-total,reservation-error-codes,reservation-live-display,location-zones-ui}.ts` | `src/modules/club/reservations/` | TS-6.2 | Logica pax migrata su `core.payments` in TS-7.4. |
| `src/lib/{active-event.ts,events/rules.ts}` | `src/modules/club/events/` | TS-6.2 | |
| `src/lib/{beverage-catalog,product-name,volume,products/categories}.ts`, `src/lib/warehouse/transfer-client.ts` | `src/modules/shared/{catalog,inventory}/` | TS-7.1 | |
| `src/lib/{floorPlanDocument,venue-floorplan-link,club-floorplan-request.dto}.ts` | `src/modules/shared/venue/` | TS-7.1 | |
| `src/lib/{body-scroll-lock,club-toast,club-notification-sound}.ts` | `src/ui/` | TS-6.4 | Generici nonostante il nome. |
| `src/lib/{access,floorplan-types}.ts`, `src/lib/dev/{assert,log}.ts` | Eliminati | TS-0.3 | Nessun importer. |
| `src/services/auth.service.ts` + repo di auth (`users`, `pendingUsers`, `emailVerificationTokens`, `passwordResetTokens`, `emailChangeRequests`, `recoveryCodes`, `loginHistory`, `oauthAccounts`, `oauthStates`, `authChallenges`) | `src/modules/core/auth/` (servizio diviso in login, 2FA, OAuth, email, password dopo lo spostamento) | TS-6.2 | `auth.service.ts` ha circa 1470 righe. |
| `src/services/requests.service.ts` | `src/modules/core/onboarding/affiliation.service.ts` + hook `onTenantProvisioned` del Club | TS-6.2 | Via il SQL raw (TS-3.1). |
| `src/services/{invites,members}.service.ts`, `src/repos/invites.repo.ts` | `src/modules/core/members/` | TS-6.2 | |
| `src/services/devices.service.ts`, `src/repos/devices.repo.ts` | `src/modules/core/devices/` | TS-6.2 | Landing fornita dal modulo. |
| `src/repos/{tenants,userTenants,locations}.repo.ts` | `src/modules/core/tenancy/` | TS-6.2 | `findBySlug` restituisce stato e organizzazione. |
| `src/repos/platformAdmins.repo.ts` | `src/modules/core/platform/` | TS-6.2 | |
| `src/services/audit-log.service.ts`, `src/repos/auditLog.repo.ts` | `src/modules/core/audit/` | TS-5.4 | Aggiunge `audit.record()`. |
| `src/services/notifications.service.ts`, `src/repos/{notifications,notification-prefs,push-subscriptions}.repo.ts` | `src/modules/notifications/` | TS-5.4, TS-6.2 | Tipi notifica registrati dai moduli. |
| `src/services/bolla-ocr.service.ts` | `src/modules/shared/inventory/ddt-import.service.ts` + task in `src/modules/core/ai/tasks/` | TS-2.2, TS-7.1 | Chiamata SDK spostata nell'adapter in TS-2.2. |
| `src/services/bolla-product-match.service.ts` | `src/modules/shared/inventory/ddt-product-match.service.ts` | TS-7.1 | Resta deterministico. |
| `src/services/{products,product-taxonomies,menus,menu-items}.service.ts` + repo omonimi e `product-categories`, `product-volumes` | `src/modules/shared/catalog/` | TS-7.1 | Fino ad allora restano in posizione con divieto di import da eventi e live. |
| `src/services/{warehouse,warehouse-reports,stock-loads,stock-movements}.service.ts` + repo `warehouse-*`, `stock-*` | `src/modules/shared/inventory/` | TS-7.1 | |
| `src/services/{floorplan-*,global-floorplan-materialization,admin-floorplan-assignment}.service.ts` + repo `floorplan*`, `global-floorplan-layouts`, `venue-tables`, `location-zones` | `src/modules/shared/venue/` (parte admin in `venue/admin`) | TS-7.1 | Gating commerciale via `club.floorplan` da TS-1.1. |
| `src/services/{event.service.ts,events/live-context.service.ts}`, `src/repos/{events,formats}.repo.ts` | `src/modules/club/events/` e `src/modules/club/live/` | TS-6.2 | |
| `src/services/event-orders.service.ts`, `src/repos/{event-orders,event-order-items}.repo.ts` | `src/modules/club/orders/` | TS-6.2 | Circa 1530 righe, da suddividere dopo lo spostamento. |
| `src/services/{live-table,event-table-live-integrity}.service.ts`, `src/repos/{event-table-live.repo.ts,event-table-live-writes.internal.ts}` | `src/modules/club/live/` | TS-6.2 | Il plugin ESLint usa glob da TS-1.3. |
| `src/services/{reservations,reservation-*}.service.ts`, `reservation-{operational-policy,status-machine}.ts`, `src/repos/table-reservations.repo.ts` | `src/modules/club/reservations/` | TS-6.2 | |
| `src/services/pr.service.ts` | `src/modules/club/pr/` | TS-6.2 | |
| `src/services/{event-analytics,event-revenue-reconciliation,club-tables-summary,club-tables-audit}.service.ts` | `src/modules/club/{analytics,tables}/` | TS-6.2 | |
| `src/services/analytics-saved-views.service.ts` | `src/modules/analytics/` | TS-8.3 | Viste con filtri generici. |
| `src/services/public.service.ts` | `src/modules/club/public/` | TS-6.2 | Directory `/discoteche`. |
| `src/services/table-availability.service.ts`, `src/repos/pendingSignups.repo.ts`, `src/components/floor-plan/floorplanValidPlacement.ts` | Eliminati | TS-0.3 | Nessun importer. |
| `src/components/floor-plan/{LiveFloorplanView,LiveTableEditPanel,UnifiedVenueTableModal,RuntimeVenueHoverTooltip}.tsx`, `liveReservationOverlays.ts` | `src/modules/club/live/ui/` | TS-6.2 | Le inversioni verso `src/app` sono già eliminate in TS-1.3. |
| `src/components/floor-plan/{ClubFloorplanEditor,FloorPlanTemplateEditor,StructuralFloorplanObjectSvg}.tsx`, `floorplanSvgUtils.ts`, `floorplanContentBounds.ts` | `src/modules/shared/venue/ui/` (editor template in `venue/admin/ui`) | TS-7.1 | |
| `src/components/orders/*` | `src/modules/club/orders/ui/` | TS-6.2 | |
| `src/components/warehouse/*` | `src/modules/shared/inventory/ui/` | TS-7.1 | |
| `src/ui/brand/Logo.tsx` | `src/ui/brand/` (poi un pacchetto UI se serve) | TS-6.4 | |
| `src/app/app/club/[clubSlug]/{serate,tavoli,liste,cambusa,menu,magazzino,analytics,piantine,layout-request}` | `src/app/app/t/[tenantSlug]/club/*` con componenti in `src/modules/club/*/ui` | TS-6.1, TS-6.2 | Redirect 308 dai vecchi path. |
| `src/app/app/club/[clubSlug]/{team,sedi,audit}` | `src/app/app/t/[tenantSlug]/{team,sedi,audit}` | TS-6.1 | Pagine core. |
| `src/app/app/club/{ClubNav,ClubCollapsibleShell}.tsx` | `src/modules/core/shell/TenantNav.tsx` + `src/modules/club/nav-manifest.ts` | TS-6.4 | |
| `src/app/app/admin/clubs/` | `src/app/app/admin/tenants/` | TS-1.1 | Stato, piano, moduli, override. |
| `src/app/app/admin/floorplans/`, `src/app/api/admin/floorplan-*`, `global-floorplan-layouts` | Handler e UI in `src/modules/shared/venue/admin/`, montati nella shell di piattaforma | TS-7.1 | |
| `src/app/app/personal/*` | Area clienti su `user_id`, poi App Clienti | TS-3.2, TS-9.3 | Nessun tenant `personal`. |
| `src/app/api/club/[clubSlug]/**` (75 route) | `src/app/api/t/[tenantSlug]/club/**` con rewrite dai vecchi path | TS-1.2, TS-6.1 | Handler in `src/modules/club/*/http`. |
| `src/app/api/club/[clubSlug]/{members,invites,operators,devices,audit-log}` | `src/app/api/t/[tenantSlug]/core/*` | TS-6.1 | Funzioni core oggi sotto il namespace club. |
| `src/app/api/{events,formats,locations,tables,floorplans,floorplan-requests}` | `src/app/api/t/[tenantSlug]/{core,club}/*` | TS-1.2, TS-6.1 | Fine del pattern `tenantId` in query o body. |
| `src/app/api/staff/requests/**`, `src/app/api/requests/{join,affiliate}`, `src/app/api/clubs/join` | Eliminate | TS-0.1 | Senza UI e con falle. |
| `src/app/{page.tsx,prezzi,servizi,discoteche,(legal)}`, componenti marketing in `src/app/components`, repository `TavoSitoVetrina` | `apps/web-public` | TS-9.1 | Testi aggiornati già in TS-4.4 e TS-6.4. |
| `src/middleware.ts` | Root dell'app web (`apps/web-admin`) | TS-9.1 | Solo verifica della sessione e della claim `pa` all'edge. |
| `src/db/schema.ts` | `src/db/schema/{platform,core,club}/` in pg-core | TS-3.2 | Allineato al DB in TS-0.2. |
| `src/db/index.ts` | `src/db/client.ts` | TS-3.1 | Niente più export `sqliteDb`. |
| `src/db/migrate.ts`, `drizzle/*.sql` | Baseline PostgreSQL + archivio `drizzle-legacy/` in sola lettura | TS-0.2, TS-3.2 | Via gli hack sul journal. |
| `src/test/integration/vitest-setup.ts` | DB dalle migrazioni (TS-0.2), poi PGlite (TS-3.3) | TS-0.2, TS-3.3 | |
| `src/test/integration/cross-tenant-isolation.integration.test.ts` | `tenant-route-matrix.integration.test.ts` | TS-1.2 | |
| `e2e/`, `playwright.config.ts`, `scripts/seed-smoke-{user,event}.cjs` | Seed TypeScript e DB E2E dedicato; poi in `apps/web-admin/e2e` | TS-0.2, TS-9.1 | |
| `scripts/{backup-db.ts,backup-db.ps1,verify-db.ts,cleanup-users.ts,wipe-discoteche.ts}` | Versioni PostgreSQL + procedure ops (PITR, `pg_dump` off-site) | TS-3.4, TS-4.3 | |
| `scripts/{prune-idempotency-keys,reconcile-closed-order}.ts` | Job pg-boss | TS-5.4 | |
| `eslint.config.mjs` | Regole di confine e plugin a glob | TS-1.3 | |
| `package-lock.json`, campo `workspaces`, `tsconfig.tsbuildinfo`, `*.bak` | Eliminati | TS-0.3 | |
| `apps/mobile` | `apps/mobile` basata su `@tavo/api-client` | TS-9.1, TS-9.2 | Inclusa in lint e typecheck. |
| `Tavo_Roadmap_Master.md` + `.docx`, `Tavo_funzionamento_completo_a_z.md` | `docs/legacy/club/` | TS-0.4 | Con nota di supersessione. |
| `docs/TAVO_SYSTEM_SPEC.md` | Specifica del verticale Club (in seguito `docs/verticals/club/`) | TS-0.4 | Decisioni superate in ADR-001. |
| `Tavo_System_Roadmap.md` (questo file) | `docs/TAVO_SYSTEM_ROADMAP.md` | TS-0.4 | Unica fonte di verità. |

---

## Registro modifiche

| Versione | Data | Modifica |
|---|---|---|
| 1.0 | 14/09/2026 | Prima stesura: architettura target, guardrail, gap analysis, strategia value-first, fasi TS-0..TS-10, calendario, integrazione con la Roadmap Master v1.12, decisioni aperte, DoD di piattaforma, rischi, appendici di mappatura. |
| 1.0.1 | 14/09/2026 | Correzioni dopo la verifica sul repository: conteggi della baseline rigenerati con i comandi riportati nel §3.1 e nota MSYS nel §0.4; elenco completo dei punti che emettono il JWT in TS-0.1; hotfix riferito all'ambiente in uso; eccezione di lint temporanea su `bolla-ocr.service.ts` fino a TS-2.2; criteri di TS-1.1/TS-1.2 riallineati e seed delle feature del piano `pilot`; job di drift senza `drizzle-kit check`; staging dati minimo in TS-3.4; handle del database per richiesta in TS-5.2; backup off-site su secondo provider cloud; schema dei tag monotono; riserva di supporto esplicitata e proiettata nel §4.6; M2 con almeno 2 club e gate di misura sul terzo; tetto ai residui di TS-2.3; voci residue della Master aggiunte al §7.1; copertura delle sez. 4-8 dello schema (limiti per tenant, ruoli sicurezza e accoglienza, `hotel.guest_requests`, report incassi su AI locale, nuova epica TS-9.5 con decisione D-15, mappatura di `apps`, `packages` e `modules`). |
