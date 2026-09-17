> **DOCUMENTO SUPERATO (TS-0.4, 17/09/2026).** Archiviato in `docs/legacy/club/` come
> riferimento storico del solo verticale Club. La fonte di verità su architettura,
> sequenza di lavoro e decisioni è `docs/TAVO_SYSTEM_ROADMAP.md`; le decisioni superate
> sono elencate in `docs/adr/ADR-001-tavo-system.md`. Il contenuto sottostante è
> congelato e non va aggiornato.

# Tavò — Roadmap Master

**Versione 1.12 — 5 luglio 2026**
**Documento di analisi stato + roadmap multi-piattaforma (web, desktop, iOS, Android)**
**⭐ Fonte di verità unica per lo stato del progetto.** Questo file (e il suo gemello `.docx`) sostituisce ogni altra roadmap: `docs/IMPLEMENTATION_ROADMAP.md` è stato rimosso il 3 lug 2026 perché non più allineato alla realtà (il dettaglio storico degli step resta nella history git). Non esistono più roadmap parallele.

> **Changelog v1.12 (5 lug 2026):** **Floorplan (F2) — bridge editoriale→operativo rifinito + flusso completo testato.**
> - **Bridge, 3 casi limite chiusi.** (1) *Propagazione cambio template*: le assegnazioni espongono un flag `stale` (template modificato dopo la materializzazione) → badge "Template aggiornato" + azione "Ri-applica" nella UI admin (ri-materializza dalla versione attuale). (2) *Unassign ibrido*: al disassegna i tavoli materializzati **senza** prenotazioni si cancellano (con le righe live), quelli **con** prenotazioni si detach (preserva storico + FK); hook `clearMaterializedOperationalTablesForLocation` cablato, policy `event-table-live-exceptions-policy.md` aggiornata. (3) *Guard serata aperta (Opzione A)*: assign/reassign bloccati (`EVENT_OPEN` 409) se la sede ha una serata aperta; l'**unassign resta consentito** (rimozione sicura → list-mode).
> - **Flusso completo testato** (`global-floorplan.integration.test.ts`, casi 7-10): guard, unassign ibrido, stale/ri-applica, e il flusso end-to-end crea template → assegna → materializza → readiness `mapEnabled` → prenota → riga live.
> - **Harness E2E** (Playwright) introdotto: config + global-setup con seed smoke, spec smoke (login) + flusso serata; skeleton `fixme` del flusso piantina admin completo (da completare con un platform admin seed). Script `test:e2e`. Nessuna migration.
> - **F2 45% → ~70%.** Restano: supporto **serata multi-piantina** (locali multi-stanza), spec E2E browser del flusso admin, ed eventuali tipi oggetto semantici (zona/bancone/dancefloor, oggi forme generiche).
>
> **Changelog v1.11 (5 lug 2026):** **Incasso — modello "pavimento tavolo" (regola funzionale fondante) + card prenotazione riorganizzata.**
> - **Regola incasso (fondante).** L'incasso di serata NON è più la sola somma degli ordini TERMINATO. Ogni **tavolo** incassa `max(consumo ordini TERMINATO, prezzo dei paganti che hanno CONFERMATO il pagamento)`; i **walk-in** aggiungono il loro totale TERMINATO. Conseguenze: pagare un tavolo aggiorna l'incasso anche senza ordini; se il tavolo consuma oltre il budget conta il consumo (niente doppio conteggio col prezzo tavolo). Prima il prezzo tavolo pagato era **invisibile** in Analytics. Pavimento calcolato **per-pagante** (`pax_paid_json` × `pax_prices_json`), quindi gestisce anche i pagamenti parziali.
> - **Dove.** Helper condiviso `computeDoneIncassoByEvent` in `event-analytics.service.ts`, innestato in 4 viste per coerenza: dashboard serata + intervallo, snapshot **live**, confronto multi-serata, performance **per-tavolo** (AN3). `avgOrderCentsDone` resta sul solo ricavo ordini. Grafico incasso-per-ora e "fatturato indotto PR" restano metriche di consumo (il pavimento non si scompone per ora/PR). Label "Incasso ordini" → **"Incasso"**; CSV/PDF aggiornati. 6 test d'integrazione (consumo sopra/sotto budget, non pagato, parziale, pagato senza ordini via live, walk-in sommato).
> - **Card prenotazione (UI).** Le due cifre "Prezzo totale" e "Ordini" affiancate inducevano a **sommarle** (300+450). Ora **mini-conto**: Budget + Consumato come righe, poi riga **"Da incassare" = max(...)** con chip "+X oltre budget". Componente condiviso `MoneyBlock` nei due layout della card. Con una sola voce → riga singola. Solo UI, nessun cambio dati.
> - **Fix test AN4** (stat ordini per ora): era orfano del fix v1.5 UTC→Europe/Rome (si aspettava ore UTC). Riallineati gli input all'ora di Roma. Nessuna migration in tutta la v1.11.
>
> **Changelog v1.10 (4 lug 2026):** **Ordini (F3) chiuso al 100% — deep-link notifica cambusa.**
> - La notifica `event_order_new` ora **fa deep-link** alla vista cambusa del club (`/app/club/[slug]/cambusa/ordini-serata`) invece di ripiegare su `/app`: `sendOrder` salva `clubSlug` nel `meta` della notifica e passa l'`url` completo al canale push; la riga in-app ricava lo slug dal `meta_json`. Chiude l'ultimo gap del flusso cameriere→cambusa. Asserzione sul `meta.clubSlug` aggiunta al test d'integrazione. Nessuna migration.
> - **Ordini passa a 100%**: composer unico Serate+Ordini, walk-in, ciclo vita stati, lista per tavolo, storico + chiusura serata, optimistic UI + coda FIFO, idempotency keys, budget tavolo (tetto morbido), notifica cambusa con deep-link. Restano solo evoluzioni future non bloccanti (hardening edge-case aggiuntivo, apertura diretta del singolo ordine dal deep-link).
>
> **Changelog v1.9 (4 lug 2026):** **Ordini — notifica cambusa sul nuovo ordine (chiude il flusso cameriere→cambusa).**
> - All'invio ordine (BOZZA → INVIATO), `sendOrder` invia una notifica in-app + push (best-effort) ai membri con ruolo **`cambusa`**, **escluso chi l'ha inviato**. Prima la cambusa non riceveva alcun avviso all'arrivo di un ordine (la notifica esisteva solo verso il cameriere a ordine *terminato*, NW4). La vista cambusa si aggiornava già live via SSE (`serata-stream`); la notifica serve quando lo schermo non è in primo piano.
> - Nuovo tipo notifica `event_order_new` (categoria `club_activity`). Test d'integrazione: notifica al cambusiere, non al mittente né al manager. Nessuna migration.
> - Nota scope: notificato il solo ruolo `cambusa`. Allargabile a owner/manager se lavorano in cambusa.
>
> **Changelog v1.8 (4 lug 2026):** **Ordini — budget tavolo (tetto morbido) + rifiniture lista/card.**
> - **Budget enforcement (regola).** Il budget di un tavolo = somma dei prezzi paganti della prenotazione (`pax_prices_json`). All'invio ordine, se il totale supera il budget l'invio è consentito solo con **conferma esplicita** e l'ordine resta **marcato over-budget**: la differenza va saldata in cassa. Nessun budget (walk-in / prezzi paganti non impostati) → nessun controllo. `sendOrder` → codice `OVER_BUDGET` + `confirmOverBudget`; `getOrderTableBudgetCents`.
> - **Migration 0064**: colonne `over_budget` (flag) + `over_budget_cents` (differenza snapshot) su `event_orders`. Riconciliazione in `migrate.ts`: se le colonne esistono già (DB non versionato, drift dopo `git reset --hard`), marca 0064 come applicata invece di ri-eseguire l'ALTER.
> - **Composer**: alert **rosso live** quando il totale supera il budget mentre si compongono le righe + dialog di **conferma in-app** all'invio (niente `window.confirm` del browser). Riga Budget/residuo sotto il Totale.
> - **Lista Ordini Serata**: badge `+€ X oltre budget` sugli ordini over-budget; righe **ANNULLATO oscurate** (opacità ridotta).
> - **Card prenotazione**: nuova riga **"Ordini € X"** = consumato reale (somma ordini committati INVIATO/LETTO/TERMINATO; esclude BOZZA e ANNULLATO), distinta dal prezzo prenotazione.
> - Test d'integrazione budget (4 casi). Applicare con `pnpm db:migrate` (migration `0064`).
>
> **Changelog v1.7 (4 lug 2026):** **Prenotazioni — fix no-show automatico su prenotazioni create a serata avviata (regola funzionale).**
> - **Bug:** la spazzata auto-no-show (T1, eseguita al load della pagina serata) marcava `NO_SHOW` ogni prenotazione `RESERVED` oltre la deadline `date_start + 90min`. Con la serata avviata da >90 min, ogni **nuova** prenotazione nasceva già oltre la deadline → veniva marcata no-show al primo refresh.
> - **Fix (regola):** sono candidate al no-show automatico solo le prenotazioni **create prima della deadline** (`createdAt < date_start + grace`). Una prenotazione inserita a serata avviata non è per definizione una mancata presentazione. Le prenotazioni in anticipo che non si presentano restano no-show come prima. `reservations.service.ts` → `autoNoShowOverdueReservations`; test d'integrazione aggiunto.
> - Nessuna migration.
>
> **Changelog v1.6 (3 lug 2026):** **Ordini — fix sfasamento Totale nel composer.**
> - Il **Totale** in fondo al composer è ora **derivato dalla somma delle righe visibili** (`quantity × unitPriceCentsSnapshot`) invece che da `order.totalCents`. Quest'ultimo viene riscritto dal server dopo ogni mutazione e, con più aggiunte ottimistiche ancora in coda (FIFO), rifletteva solo l'ultima mutazione confermata → il Totale in fondo divergeva transitoriamente dalla somma dei subtotali di riga. Ora footer e righe coincidono sempre. `order.totalCents` resta la fonte autoritativa per invio/versione (nessuna modifica alla logica di salvataggio).
> - Nessuna migration.
>
> **Changelog v1.5 (3 lug 2026):** **Analytics (F7) chiuso al 100%.**
> - **Grafici** a barre inline (volumi/ora, top prodotti, confronto serate), zero dipendenze.
> - **Fix fuso orario** fasce ordini (Europe/Rome, non più UTC).
> - **Export PDF** del report serata (oltre al CSV) via `pdf-builder.ts`.
> - **H.8**: preset rapidi di intervallo (ultimi 7/30 gg, mese, trimestre) + **viste salvate per-utente** (migration 0063 `analytics_saved_views` + API CRUD + UI chip).
> - **Riconciliazione ordini serata chiusa**: `markOrderDone`/`cancelOrder` esigono serata aperta e una serata chiusa non si riapre → ordini "in lavorazione" restavano appesi. Aggiunta via in-app: la card **"Incasso ordini"** in Analytics diventa cliccabile → modale Termina (scala stock) / Annulla (rilascia riserva). Owner/manager. Fallback CLI `pnpm reconcile:order`. Funzioni `reconcileTerminate/CancelClosedOrder`.
> - **Migration da applicare:** `0063` con `pnpm db:migrate`.
>
> **Changelog v1.4 (3 lug 2026):** **Consolidamento roadmap + allineamento allo stato reale.** Sprint di allineamento dopo la fusione di due stream di sviluppo paralleli (Magazzino/Ordini/Menù lato Omar + Realtime/Analytics/PWA/Hardening/Team lato collaboratore). Le tabelle di stato erano ferme alla v1.3 (8 mag) e dichiaravano 0-30% moduli oggi sostanzialmente completi. Aggiornamento verificato contro il codice (route, service, 64 migration `0000→0062`, 69 file di test).
> - **Ordini (F3): 30% → ~92%.** Composer unico Serate+Ordini, walk-in, ciclo vita stati, lista ordini per tavolo, storico + chiusura serata, optimistic UI + coda FIFO, idempotency keys su mutazioni.
> - **Magazzino (F4): 0% → ~95%.** 8 sezioni (Catalogo, Zone, Stock, Categorie, Litraggi, Movimenti, Alert soglia, Report) + magazzino centrale + trasferimenti + storico movimenti + rettifiche + CSV Excel-IT. Migration 0044-0057.
> - **Menù (F5): 5% → ~95%.** Multi-menù Modello B (migration 0052 `menus` + `menu_items`), 1 attivo per tenant, prezzo solo da menu_items, composer ordini filtra menu attivo.
> - **OCR bolle: 0% → ~55%.** Pipeline legge U.M./pack/volume/prezzo con badge confidence; in attesa di calibrazione su bolle reali.
> - **Realtime (B.9): ✅.** Sync multi-client serata via SSE (`serata-stream` + bus in-memory), watchdog polling.
> - **Analytics (F7): 0% → ~80%.** Dashboard serata v1 + live snapshot, performance PR/zone/tavoli, stats ordini, consumi magazzino, confronto multi-serata, export CSV, riconciliazione incassi. Restano solo filtri salvati (H.8), grafici e un fix fuso orario.
> - **Liste PR (F6): 70% → ~90%.** Gestione staff completa + QR ingresso + scan da fotocamera in cassa.
> - **Hardening (F8): 30% → ~70%.** Rate limiting, idempotency keys, audit log viewer. Auth hardening (0058), dispositivi cassa + PIN operatori (0059), Web Push VAPID (0060), inviti con scope + gestione team/membri (0062), pagamenti serata + ricevute PDF.
> - **PWA (F9): 5% → ~65%.** Manifest, service worker, offline shell, install prompt, push notifications.
> - **Serate (B.12): ✅** vista calendario mensile. **Test: 18 → 69 file** (51 integration + 17 unit + 1 component).
> - **Web MVP complessivo: ~70% → ~85%.**
> - **Azione pendente:** applicare migration `0053-0062` in locale con `npm run db:migrate` (lasciate dal pull del collaboratore).
>
> **Changelog v1.3 (8 mag 2026):** **Step 13 — Auth foundation completa + Area Account 360° + redesign /app.** Sprint corposo che chiude il cerchio sulle pagine pubbliche `/registrati`, `/accedi` e introduce un'area Account self-service estesa per utenti autenticati.
> - **OAuth (Google/Apple/Microsoft):** codice end-to-end pronto (provider helpers + start/callback routes + auto-link su email verificata + 2FA rispettata). Google attivo in dev. Microsoft rimandato (subscription Azure bloccata). Apple rimandato a lancio prod (richiede dominio HTTPS pubblico + Apple Developer Program 99 USD/anno).
> - **Password reset:** flusso end-to-end `/password/dimenticata` → email → `/password/reset?token=...` con token monouso 1h + anti-enumeration. Endpoint dedicato `/api/auth/password/change` per cambio password autenticato.
> - **Pagine legali pubbliche:** `/termini` e `/privacy` con scaffold DRAFT GDPR-friendly (12 e 13 sezioni con TOC), da revisionare lato legale prima del go-live.
> - **Area `/app/account` a 360°:** sidebar con 6 sezioni (Profilo, Sicurezza, Notifiche, Aspetto, Locali e ruoli, Privacy e dati). Include: cambio password con verifica corrente, 2FA setup, gestione provider OAuth collegati con link/unlink, export dati GDPR JSON, soft-delete account, vista memberships con ruolo, preferenze notifiche per categoria/canale, toggle densità interfaccia.
> - **Redesign `/app`:** rimossi hero + grid card; sostituiti con split fullscreen 50/50 (Customer Area | Locale del user) con animazione hover (flex-basis, glow, icona scale). Navbar /app ridisegnata: avatar circolare amber con iniziali, space switcher come pill ghost Linear-style.
> - **Marketing opt-in GDPR-compliant** persistito a DB (`users.marketing_opt_in_at` + `pending_users.marketing_opt_in`). UX include: forza password 4 livelli, Caps Lock warning, toggle occhio con pupilla che segue il cursore, checkbox Termini & Privacy obbligatoria, Ricordami 7gg / 30gg.
> - **SMTP transazionale attivo:** Resend in sandbox configurato (verifica email + password reset funzionanti end-to-end). Verifica dominio in attesa di `tavo.app` registrato in DNS.
> - **Auth foundation passa da 90% → 100% sui flussi core.** Restano marginalità: passkeys/WebAuthn, magic link passwordless, 2FA combinato a Ricordami (richiede campo dedicato su `auth_challenges`).
> - **Migration:** `0040_oauth_and_password_reset.sql`, `0041_marketing_opt_in.sql`. Schema esteso con `oauth_accounts`, `oauth_states`, `password_reset_tokens`, `users.marketing_opt_in_at`.
>
> **Changelog v1.2 (7 mag 2026):** **UX/UI restyle** — palette ridefinita attorno al colore del logo (amber `#f5b921`) su neutri warm-dark, sostituendo la precedente palette blu-nero + ocra antico. Aggiunto sistema **densità adattiva** (toggle "comoda" / "compatta" in `/impostazioni/aspetto`, persistenza locale, applicazione pre-paint). DashboardShell allineato Linear/Vercel: icone in sidebar, sezioni "Operativo" / "Struttura", search globale ⌘K, placeholder `presto` per Magazzino e Analytics. Mobile (`apps/mobile`) allineato 1:1 al nuovo theme. Ambito: solo area autenticata; landing/marketing prendono solo la palette via cascade. Token gap risolti (`--danger`, `--space-5`, `.h4`, `.card-body`, `.eyebrow`, `.pill-*`). Vedi `docs/STYLE_TOKENS.md` per il dettaglio.
>
> **Changelog v1.1 (29 apr 2026):** Piantina dichiarata feature opzionale a pagamento (non più obbligatoria); chiarito che il Platform Admin nella piantina mette zone/oggetti ma **non** i tavoli (i tavoli li aggiunge il locale dal catalogo o nella serata); aggiunta presenza già implementata del campo PR sulla prenotazione; Magazzino riformulato come gestione **post-serata** con un solo Bar di default (rinominabile, espandibile); Pricing rimandato a fine sviluppo.

> Questo documento è il gemello operativo del file `Tavo_Roadmap_Master.docx`. Le due versioni vanno tenute sempre allineate: ogni modifica (spostamento, completamento, aggiunta, rimozione di un task) va riflessa in entrambi i file nella stessa sessione.

---

## Indice

1. Executive summary
2. Strategia multi-piattaforma scelta
3. Stato attuale — dashboard generale
4. Mappa moduli vs implementazione
5. La Grande Roadmap (macro-fasi)
6. Sotto-roadmap dettagliate (A→K)
7. Cronologia consigliata per trimestre
8. Rischi, dipendenze, decisioni aperte
9. Definizione di "fatto" per modulo
10. Glossario operativo

---

## 1. Executive summary

Tavò è una piattaforma gestionale multi-tenant per locali, discoteche ed eventi, costruita in Next.js 15 + React 19 + Drizzle/SQLite. Il backend ha un'ossatura solida — auth completo (email/password + 2FA TOTP), multi-tenancy con ruoli, lifecycle eventi, prenotazioni, live event come *source of truth*, floorplan con template globali e materializzazione, scaffolding cambusa, controllo concorrenza ottimistica.

**A che punto siamo concretamente (agg. 3 lug 2026):** la "spina dorsale" web è al **~85%** di un MVP commerciabile. Il *core operativo* (serate, tavoli, prenotazioni, live con sync multi-client, floorplan backend) è **solido**. La *gamba commerciale* — che a maggio era "ancora da costruire" — è oggi in larga parte **fatta**: Ordini 100%, Magazzino ~95%, Menù ~95%, Analytics 100% (dashboard + report + export CSV/PDF + viste salvate), OCR bolle ~55% (in calibrazione). Restano indietro: editor piantina UI (~70%: editor + bridge operativo rifinito e flusso testato; restano serata multi-piantina e E2E browser), test E2E e security review formale. La *gamba multi-piattaforma* (desktop scaricabile, iOS/Android pubblicate sugli store) è ancora praticamente intatta, eccetto uno scaffold Expo iniziale per il mobile + PWA installabile ~65%.

**Quanto manca per il prodotto pieno (web + desktop + iOS + Android, tutti i moduli):** stima realistica **9–12 mesi** con un team di 2–3 sviluppatori a tempo pieno + 1 designer + 1 QA part-time. Più dettagli sotto, fase per fase.

**Roadmap autorevole interna:** **questo documento** (`Tavo_Roadmap_Master.md` + gemello `.docx`) è l'unica fonte di verità dal 3 lug 2026. Il precedente log tecnico `docs/IMPLEMENTATION_ROADMAP.md` è stato rimosso (non più allineato; storia recuperabile via git). Le spec di dettaglio (`cambusa-spec.md`, `cassa-spec.md`, `docs/TAVO_SYSTEM_SPEC.md`) restano come riferimento implementativo ma non tracciano lo stato/percentuali.

**Decisioni di prodotto chiave (chiarite v1.1):**
- La **piantina è una feature opzionale** del piano premium. Un locale può girare le serate intere senza piantina: crea i tavoli nel **catalogo `/tavoli`** (venue_tables) e li prenota con le **prenotazioni in list-mode** dentro la serata (`/serate/[eventId]`, EventTavoliSection in modalità lista / SerataLiveMap con floorplan=null). Il `FloorplanCapabilityBanner` e la capability `canUseFloorplanFeaturesForLocation` sono già in codice e gestiscono entrambi i mondi. _(Il vecchio flusso `table_requests` di raccolta domanda è DEPRECATO/morto dal 13 giu 2026: codice TS rimosso, tabella DB lasciata in place senza bridge — vedi riga "Table requests" sotto.)_
- Quando la piantina **viene** comprata, il Platform Admin disegna **solo zone, bancone, dancefloor, decorazioni e geometrie** della sala. **I tavoli non li mette l'admin.** I tavoli vengono creati dal locale: tavoli "standard" nel catalogo della sezione Tavoli, e tavoli aggiuntivi creati dentro la serata selezionata (extra-table). Questa distinzione protegge il catalogo strutturale dalle modifiche serata-specifiche.
- I **piani di abbonamento** sono una decisione **rimandata a software completato**: niente discussione di pricing prima del v1.0.
- Il **Magazzino** è gestione **post-serata**: niente aggiornamenti in tempo reale durante la serata, niente decremento scorta automatico al volo. Default: **un solo Bar**, rinominabile, con possibilità di aggiungerne altri (tutti hanno la stessa funzione, cambia solo il contenuto).

---

## 2. Strategia multi-piattaforma scelta

Decisione presa dopo aver visto: webapp Next.js già matura, `apps/mobile/` con scaffold Expo (RN 0.76 + expo-router 4) già in piedi, zero traccia di Electron/Tauri/Capacitor.

| Piattaforma | Tecnologia scelta | Motivazione |
|---|---|---|
| **Web** | Next.js 15 (esistente) + **PWA** (manifest + service worker + offline shell) | È il prodotto ammiraglio. PWA aggiunge "installa app" anche su Chrome/Edge desktop, lavora come fallback mobile leggero, dà cache offline su rete instabile (situazione tipica in discoteca). Costo: 1–2 settimane. |
| **Desktop Windows + macOS** | **Electron** che incapsula la webapp Next.js | Maturo, documentato, no skill Rust necessari. La distribuzione `.exe` (Win) e `.dmg` (Mac) è ben rodata, esistono CI templates. Tauri sarebbe più snello ma richiede Rust e tempo di curva — non vale lo scambio per un team italiano di prodotto. |
| **iOS + Android** | **Expo / React Native** (esistente, da completare) | Lo scaffold è già lì: gettarlo per Capacitor sarebbe sprecare lavoro fatto. Expo dà UX più nativa di un wrapper webview, accesso pulito alle API native (push, fotocamera per OCR bolle, Bluetooth se servono stampanti, biometria per il login staff). Va completato (auth reale, pagine app, store submission). |

**Perché *non* Capacitor everywhere:** sarebbe più economico in apparenza, ma significa buttare lo scaffold Expo già in piedi e rinunciare alle prestazioni native su mobile (lista live tavoli con animazioni, drag-drop su piantina su tablet, fotocamera OCR fluida). Tavò vive in contesti rumorosi e veloci: non possiamo permetterci una webview lenta.

**Perché *non* Tauri:** lo team non ha Rust nello stack. La differenza di peso/perf con Electron è reale ma marginale per un'app gestionale, e il costo di curva sarebbe pagato ora, quando dobbiamo rilasciare.

**Riuso codice (target realistico):**
- 100% backend (Next.js API routes) condiviso fra tutte le piattaforme.
- 100% UI web condivisa fra browser, PWA e Electron desktop (Electron carica la stessa app Next.js).
- 0% UI riusabile fra Next.js e Expo: sono due albero componenti diversi (DOM vs RN). Si riusa la *forma dei dati* (tipi, schema Zod, contratti API), non i componenti visivi. È accettabile.

---

## 3. Stato attuale — dashboard generale

### 3.1 Stato per modulo (web/backend)

| Modulo | Stato | % | Cosa c'è | Cosa manca |
|---|---|---|---|---|
| Auth (email/pwd + OAuth + reset + 2FA) | ✅ Completo | 100% | login email/pwd, signup double opt-in, JWT 7gg/30gg con Ricordami, 2FA TOTP, email verify, lockout, **OAuth Google/Apple/Microsoft con auto-link su email verificata**, **password forgot/reset** con token monouso 1h, **PasswordInput con forza/Caps Lock/occhio pupilla animata**, **checkbox T&C obbligatoria + marketing opt-in GDPR-compliant** | Magic link passwordless, passkeys/WebAuthn, 2FA combinato a Ricordami (richiede campo dedicato) |
| Area /app/account (self-service) | ✅ Completo | 100% | 6 sezioni: Profilo, Sicurezza (change pwd + 2FA + OAuth providers), Notifiche (toggle categorie email/push **persistite a DB**, migration 0055), Aspetto (densità), Locali e ruoli (memberships), Privacy e dati (export JSON GDPR + soft-delete account) | 2FA recovery codes |
| Pagine legali pubbliche | 🟡 DRAFT | 50% | `/termini` (12 sezioni con TOC) e `/privacy` (13 sezioni GDPR-friendly) | Revisione legale prima della pubblicazione produzione |
| Multi-tenancy + Membership | ✅ Solido | 98% | tenants, memberships, RBAC con 8 ruoli, slug routing, **UI Team: invito con scope club, cambio ruolo, revoca membri** (migration 0062) | Matrice permessi visibile al gestore |
| Serate / Eventi | ✅ Solido | 92% | lifecycle draft→scheduled→open→closed, one-open-per-tenant, audit, **vista calendario mensile (B.12)**, chiusura serata secondo spec §10 | Dettaglio 5-sezioni completo, filtri archivio avanzati |
| Tavoli + Prenotazioni | ✅ Solido | 93% | table_reservations + extra tables serata, status machine, optimistic concurrency, campo PR, **pagamenti serata + ricevute PDF + riconciliazione incassi** | Gestione no-show automatica edge case |
| Live event (event_table_live) | ✅ Solido | 95% | source of truth live, expectedUpdatedAt, patch semantics, sync gate, **sync multi-client via SSE (B.9): `serata-stream` + bus in-memory + watchdog polling** | Polish UX live |
| Floorplan / Piantina backend | ✅ Solido | 92% | global layouts, assignments, materializzazione, request flow, layout v1 | — |
| Floorplan editor UI | 🟡 In corso | 70% | editor binario A (`floorplan-editor`): canvas, drag, resize, rotate, polygon, label, sfondo, history, library, assignment; **bridge editoriale→operativo rifinito** (propagazione template `stale`+ri-applica, unassign ibrido, guard serata aperta) + **flusso completo testato** (casi 7-10) | Serata multi-piantina (multi-stanza), spec E2E browser del flusso admin, tipi oggetto semantici |
| Ordini (ordini serata) | ✅ Completo | 100% | composer unico Serate+Ordini, walk-in, ciclo vita stati, lista ordini per tavolo, storico + chiusura, optimistic UI + coda FIFO, **idempotency keys** (0061), **budget tavolo tetto morbido** (0064), **notifica cambusa con deep-link** (`event_order_new`) | Solo evoluzioni future: hardening edge-case aggiuntivo, apertura diretta del singolo ordine dal deep-link |
| Liste PR | ✅ Solido | 90% | prLists, prListEntries, API entries/checkin, **gestione staff completa, QR ingresso + scan da fotocamera in cassa (F6)**, migration 0053 | one-list-per-event, storico ingressi customer |
| Menù prodotti | ✅ Solido | 95% | **multi-menù Modello B** (migration 0052 `menus` + `menu_items`), 1 attivo per tenant, prezzo solo da menu_items, composer ordini filtra menu attivo | UI editor avanzato, categorie estese |
| Magazzino + scorte | ✅ Solido | 95% | **8 sezioni** (Catalogo, Zone, Stock, Categorie, Litraggi, Movimenti, Alert soglia, Report), magazzino centrale, trasferimenti, storico movimenti, rettifiche, CSV Excel-IT (migration 0044-0057) | PDF report serata, integrazione real-time (deferred) |
| OCR bolle/fatture | 🟡 In corso | 55% | pipeline upload → OCR legge U.M./pack/volume/prezzo, pre-selezione suggested con badge confidence, match prodotti (migration 0048) | Calibrazione su bolle reali, parser fornitore-specific |
| Analytics / Report | ✅ Completo | 100% | dashboard serata v1 + live snapshot, performance PR/zone/tavoli, stats ordini, consumi magazzino, confronto multi-serata, **grafici a barre**, **export CSV + PDF**, **riconciliazione ordini serata chiusa** (card Incasso), **preset intervallo + viste salvate per-utente (H.8)** | Solo evoluzioni future (export XLSX, dashboard drag&drop, E2E) |
| API contracts standard | ✅ Solido | 98% | envelope ok/error/requestId, structured errors, optimistic codes, **rate limiting** (I.1), **idempotency keys** (0061), **audit log strutturato + viewer** (I.4) | Telemetria errori centralizzata (Sentry) |
| Test (integration + unit) | 🟡 Parziale | 65% | **69 file test** (51 integration + 17 unit + 1 component): reservations, live, orders, optimistic, auth/2FA/OAuth, idempotency, audit, realtime, cross-tenant | E2E reali (Playwright), coverage magazzino/menù |

### 3.2 Stato per piattaforma

| Piattaforma | % | Status |
|---|---|---|
| Web (Next.js) | **85%** | Core + moduli commerciali (Ordini, Magazzino, Menù) sostanzialmente completi; PWA installabile ~65%; restano Analytics completa, editor piantina, E2E |
| Desktop Windows | **0%** | Da costruire shell Electron + CI + signing |
| Desktop macOS | **0%** | Idem (ma con notarization Apple in più) |
| iOS | **15%** | Scaffold Expo + auth UI placeholder; manca tutto il resto + App Store |
| Android | **15%** | Idem (build Expo Android) + Play Store |

### 3.3 Numero di file rilevanti già nel repo (per dare una misura della codebase)

- 150+ route API (`src/app/api/**`)
- 60+ pagine UI (`src/app/**`)
- ~45 service (`src/services/**`)
- ~35 repository (`src/repos/**`)
- **64 migration** Drizzle (`drizzle/`, `0000→0062`)
- **69 file di test** vitest (51 integration + 17 unit + 1 component)
- 20+ documenti tecnici in `docs/`
- 2 spec di dettaglio (`cambusa-spec.md` Ordini + `cassa-spec.md`)

Questa non è una codebase neonata: è un MVP avanzato. Ordini, Magazzino e Menù hanno raggiunto il livello per un pilota reale; il collo di bottiglia si è spostato su Analytics, editor piantina e hardening pre-rilascio (E2E, security review).

---

## 4. Mappa moduli vs implementazione (cosa esiste, dove)

| Modulo | Schema DB | Repo | Service | API | UI | Test |
|---|---|---|---|---|---|---|
| Auth | ✅ users, pendingUsers, emailVerificationTokens, authChallenges | ✅ users, pendingUsers, etc. | ✅ auth.service.ts | ✅ /api/auth/** (10 route) | ✅ /(auth)/* | 🟡 indiretto |
| Tenancy | ✅ tenants, memberships | ✅ tenants, userTenants | ✅ — | ✅ /api/me/memberships | ✅ space switcher | 🟡 |
| RBAC | ✅ memberships.role | n/a | ✅ rbac.ts, policies.ts, access.ts | trasversale | parziale UI ruoli | 🔴 |
| Eventi/Serate | ✅ events, formats | ✅ events, formats | ✅ event.service.ts | ✅ /api/events, /transition | ✅ /app/club/[slug]/serate | ✅ |
| Tavoli | ✅ venueTables | ✅ venue-tables | ✅ table-availability.service.ts | ✅ /api/club/[slug]/tables/summary | ✅ /tavoli | ✅ |
| Prenotazioni | ✅ tableReservations | ✅ table-reservations | ✅ reservations.service.ts + status machine + integrity | ✅ /api/club/[slug]/reservations/[id] | ✅ | ✅ (7 test) |
| Live event | ✅ eventTableLive | ✅ event-table-live + writes interno | ✅ live-table.service.ts | ✅ /api/club/[slug]/live-tables/[id] | 🟡 (parte di tavoli) | ✅ |
| ~~Table requests (no-floorplan)~~ DEPRECATO/morto (13 giu 2026) | 🟡 tableRequests (tabella DB lasciata, nessun bridge) | ❌ repo rimosso | ❌ service rimosso | ❌ route rimosse | ❌ client rimosso | ❌ | Superseduto da: catalogo /tavoli (venue_tables) + prenotazioni list-mode in /serate/[eventId]. |
| Floorplan global | ✅ globalFloorplanLayouts | ✅ | ✅ global-floorplan-materialization | ✅ /api/admin/global-floorplan-layouts | ✅ /app/admin/floorplan-templates | ✅ |
| Floorplan assignment | ✅ floorplanAssignments | ✅ | ✅ floorplan-assignment | ✅ /api/admin/floorplan-assignments | ✅ /app/admin/floorplan-assignments | 🟡 |
| Floorplan instance | ✅ floorplans, floorplanObjects | ✅ | ✅ floorplan-materialization, capabilities, readiness | ✅ /api/admin/floorplans/[id] | ✅ /app/club/[slug]/piantine | 🟡 |
| Floorplan layout v1 (12A/B) | ✅ floorplanLayouts, floorplanLayoutTables | ✅ | ✅ | ✅ | 🟡 view-only | 🔴 editor mancante |
| Floorplan request | ✅ floorplanRequests | ✅ | ✅ floorplan-requests | ✅ /api/club/[slug]/floorplan-request | ✅ | ✅ |
| Ordini ordini | ✅ eventOrders + items | ✅ event-orders | ✅ event-orders.service | ✅ /api/club/[slug]/event-orders (+ walkin, from-serata) | ✅ composer + walk-in + lista per tavolo | ✅ (molti test) |
| OrderItem / prodotti ordine | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Magazzino | ✅ warehouse, zones, stock, movements, thresholds | ✅ | ✅ warehouse, stock-loads, stock-movements, products, taxonomies, reports | ✅ molte route | ✅ 8 sezioni | 🟡 |
| Menù | ✅ menus, menuItems (0052) | ✅ menu-items | ✅ menus.service, menu-items.service | ✅ /api/club/[slug]/menus | ✅ /menu | ✅ |
| OCR bolle | ✅ products.pack_size (0048) | ✅ | 🟡 bolla-ocr, bolla-product-match | 🟡 | 🟡 review upload | 🟡 |
| Liste PR | ✅ prLists, prListEntries | ✅ | ✅ pr.service, public.service, requests.service | ✅ molte route | ✅ staff completa + QR ingresso | ✅ |
| Customer area | ✅ publicClubProfiles | ✅ | ✅ public.service | ✅ /api/public/clubs/* | ✅ /discoteche/* | 🟡 |
| Notifiche | ✅ notifications, pushSubscriptions (0060), notificationPrefs (0055) | ✅ | ✅ notifications.service + push (VAPID) | ✅ /api/notifications, /push-subscriptions | ✅ /app/notifiche + preferenze | 🟡 |
| Audit log | ✅ auditLog (0054 index) | ✅ audit-log.service | ✅ | ✅ /audit-log | ✅ viewer con filtri (I.4) | ✅ |
| Analytics | ✅ (deriva da event data) | n/a | ✅ event-analytics, revenue-reconciliation | ✅ /event-analytics, /event-revenue | ✅ dashboard serata + confronto | ✅ |

Legenda: ✅ presente e maturo · 🟡 presente ma parziale · 🔴 assente.

---

## 5. La Grande Roadmap (macro-fasi)

La struttura segue le priorità del tuo PDF (P0→P6), arricchita con le fasi multi-piattaforma e con la sequenzialità reale del codebase. **Le percentuali sono quanto è già fatto; quello che resta è "100% – fatto".**

| Fase | Macro-obiettivo | Priorità | Stato | Output |
|---|---|---|---|---|
| **F0** | Fondamenta tecniche stabili | P0 | ✅ 98% | API contracts, envelope, requestId, optimistic concurrency, RBAC base, schema solido, rate limiting, idempotency keys, audit viewer |
| **F1** | Core operativo serata: serate + tavoli + prenotazioni + live | P1 | ✅ 93% | Una serata gestibile dall'apertura alla chiusura, su web |
| **F2** | Floorplan editor UI completo (**feature opzionale del piano premium**, l'admin disegna zone/bancone/dancefloor/decorazioni — **non i tavoli**, che li aggiunge il locale) | P4 (anticipato) | 🟡 70% | Admin disegna/assegna layout, bridge editoriale→operativo rifinito (propagazione, unassign ibrido, guard) + flusso completo testato; restano multi-piantina e E2E browser |
| **F3** | Ordini completa secondo spec 142 KB | P2 | ✅ 100% | Ordini serata stabili: stati, lock, budget, idempotenza, storico, bozza con TTL, notifica cambusa con deep-link |
| **F4** | Magazzino + OCR bolle (**post-serata**, **1 Bar di default** rinominabile + bar aggiuntivi opzionali) | P3 | 🟡 80% | Catalogo prodotti, scorta centrale + scorte bar, movimenti, OCR review, riordini — **niente integrazione real-time durante la serata** |
| **F5** | Menù prodotti come entità | nuovo | 🟡 95% | Catalogo menù evento-scoped + collegamento a Ordini e Magazzino |
| **F6** | Liste PR + Customer Area completate | P1.5 (recupero) | ✅ 90% | Liste serata-scoped, QR ingresso, Customer area con storico |
| **F7** | Analytics + report + export | P5 | ✅ 100% | Dashboard serata, storico eventi, performance PR/zone, cambusa, magazzino, customer |
| **F8** | Hardening: rate limit, audit viewer, idempotency keys, test E2E, security review | P6 | 🟡 70% | Pronti per traffico vero |
| **F9** | PWA + release web v1.0 | nuovo | 🟡 65% | Webapp installabile, offline shell, signing dominio, monitoring |
| **F10** | Desktop Electron Windows + macOS v1.0 | nuovo | 🔴 0% | `.exe` e `.dmg` firmati, auto-update, distribuzione |
| **F11** | Mobile Expo iOS + Android v1.0 | nuovo | 🔴 15% | Build store-ready, App Store + Play Store live |
| **F12** | Crescita: integrazioni POS, stampanti termiche, push notifications, white-label | futuro | 🔴 0% | Da definire dopo v1.0 |

**Sequenzialità raccomandata (dipendenze hard):**

```
F0 (✅) ─┬─ F1 (✅ in chiusura)
         ├─ F2 (deve completarsi prima di lanciare commercialmente F1)
         └─ F3 ── F5 ── F4 (Ordini serve menù; menù si appoggia anche a Magazzino)
              └─ F6 (parallelo a F3, indipendente)
              
F3 + F4 + F5 → F7 (Analytics ha senso solo con dati reali da quei moduli)

F8 attraversa tutte le fasi (hardening continuo, picchi prima dei rilasci)

F9 (PWA) può iniziare in parallelo a F3 — è quasi indipendente
F10 (Desktop) può iniziare quando F9 è stabile
F11 (Mobile) parte in parallelo a F3 ma rilasciato dopo F1 + F2 chiusi
```

---

## 6. Sotto-roadmap dettagliate

Ogni sotto-roadmap include: stato corrente, deliverable per uscire dalla fase, tempo stimato, dipendenze. Tempi assumono 2 dev senior a tempo pieno; ridimensionare se il team cambia.

---

### 6.A — Sotto-roadmap A: Fondamenta tecniche (F0)

**Stato:** ✅ 95% — la sostanza è in casa.

| # | Task | Stato | Note |
|---|---|---|---|
| A.1 | Envelope API standard `{ok, data, requestId}` | ✅ | `src/lib/api-response.ts` |
| A.2 | Structured errors con codici stabili | ✅ | `src/lib/structured-api-error.ts` |
| A.3 | Request ID propagation | ✅ | `src/lib/request-id.ts` |
| A.4 | Optimistic concurrency con `expectedUpdatedAt` | ✅ | `src/lib/optimistic-write-codes.ts`, telemetry |
| A.5 | RBAC + policies + access | ✅ | `rbac.ts`, `policies.ts`, `access.ts` |
| A.6 | Multi-tenant isolation cross-API | ✅ | trasversale |
| A.7 | Schema DB Drizzle + migrazioni | ✅ | 13+ migrations in `drizzle/` |
| A.8 | Script `db:verify` per integrità | ✅ | `scripts/verify-db.ts` |
| A.9 | **Rate limiting** (per IP, per user, per endpoint sensibile) | 🔴 | da scrivere |
| A.10 | **Idempotency keys** su POST critici (order create, transition, payment) | 🔴 | da scrivere |
| A.11 | **Audit log strutturato + viewer admin** | 🟡 | tabella esiste, manca writer dappertutto e UI |
| A.12 | Telemetria errori centralizzata (Sentry o equivalente) | 🔴 | manca |

**Per chiudere F0:** ~3 settimane (A.9, A.10, A.11, A.12).

---

### 6.B — Sotto-roadmap B: Core operativo serata (F1)

**Stato:** ✅ 93% (agg. 3 lug 2026) — B.9 (sync multi-client SSE) e B.12 (calendario) ✅ chiusi; resta polish UX live.

| # | Task | Stato |
|---|---|---|
| B.1 | Lifecycle eventi (draft→scheduled→open→closed) | ✅ |
| B.2 | One-open-per-tenant (service + DB partial unique index) | ✅ |
| B.3 | Format come container organizzativo | ✅ |
| B.4 | Active event resolver (`getActiveEventForTenant`, `requireActiveEventForTenant`) | ✅ |
| B.5 | Reservation system + status machine | ✅ |
| B.6 | Live event row (event_table_live) come SoT operativa | ✅ |
| B.7 | Patch semantics live (geometrica vs operativa, sync gate, no-op) | ✅ |
| B.8 | Live → Reservation sync policy (ADR scritto) | ✅ documentata, 🟡 implementata in parte |
| B.9 | Multi-client sync realtime — SSE su `/api/club/[slug]/serata-stream`, bus in-memory `serata-sync-bus`, bridge client che riusa i CustomEvent di sync, polling 12s come watchdog (vedi docs/realtime-sse.md) | ✅ (12 giu 2026) |
| B.10 | Tavoli extra serata-specifici (`event_extra_tables`) — **schema in casa**, l'utente li può aggiungere "dentro la serata" senza sporcare il catalogo | 🟡 schema OK, gestione UI da completare |
| B.10b | Campo PR (`prName`) sulla prenotazione, sulla live row e sull'extra table — **già implementato** (POST/PATCH lo accettano e il live lo propaga) | ✅ |
| B.11 | UI dettaglio serata con 5 sezioni (panoramica, tavoli, ordini, liste, analytics) | 🟡 panoramica + tavoli OK, le altre da costruire dopo F3/F6/F7 |
| B.12 | Calendar view serate | ✅ (vista mensile) |
| B.13 | Archivio serate chiuse navigabile | 🟡 visibile in lista, manca filtro/ricerca |

**Per chiudere F1:** ~4 settimane (B.9 multi-client sync è il blocco grosso, ~2 settimane da sole; B.10–B.13 sono polish UI).

---

### 6.C — Sotto-roadmap C: Floorplan editor UI (F2) — DEPRECATA

**Stato:** ⚫ Sezione deprecata il 2026-04-30. La pianificazione originale era costruita sopra il "binario B" (`floorplan_layouts`, `/app/admin/floorplans/[layoutId]/edit`, `floorplan-layouts.service`) che è stato rimosso. L'editor reale usato in produzione è il **binario A** sotto `/app/admin/floorplan-editor` (componente `FloorPlanTemplateEditor.tsx`, dati in `global_floorplan_layouts`, materializzazione tramite `admin-floorplan-assignment.service`), che già copre canvas, drag, resize, rotate, polygon, label, sfondo, history, library e assignment.

**Bridge editoriale→operativo (rifinito, 5 lug 2026 — v1.12):** i tre casi limite sono chiusi — propagazione cambio template (`stale` + "Ri-applica"), unassign ibrido (delete senza prenotazioni / detach con storico), guard serata aperta su assign (Opzione A). Il **flusso completo è testato** (`global-floorplan.integration.test.ts` casi 7-10: crea template → assegna → materializza → readiness `mapEnabled` → prenota → riga live) e c'è un harness **E2E Playwright** (smoke + flusso serata; skeleton `fixme` del flusso admin).

**Cosa resta su F2:** supporto **serata multi-piantina** (locali multi-stanza — rivede il vincolo "1 piantina/sede"), completare la spec E2E browser del flusso admin (serve platform admin seed + selettori), eventuali tipi oggetto semantici (zona/bancone/dancefloor, oggi forme generiche).

**Per chiudere F2:** non più stimato in questa forma (vedi nota sopra).

---

### 6.D — Sotto-roadmap D: Ordini completa (F3)

**Stato:** ✅ 100% (agg. 4 lug 2026) — modulo completo: composer unico Serate+Ordini, walk-in, ciclo vita stati, lista ordini per tavolo, storico + chiusura serata, optimistic UI + coda FIFO, idempotency keys (0061). **Fix v1.6:** Totale composer derivato dalla somma delle righe. **v1.8:** budget tavolo tetto morbido (migration 0064, over-budget con conferma in-app + badge in lista), righe ANNULLATO oscurate, riga "Ordini" (consumato committato) sulla card prenotazione. **v1.9:** notifica cambusa sul nuovo ordine inviato (`event_order_new`, ruolo cambusa, escluso mittente) — la vista cambusa era già live via SSE. **v1.10:** deep-link della notifica cambusa alla vista `ordini-serata` (slug del club nel `meta`). Le righe sottostanti sono la **pianificazione originale (storica)**: tutta fatta. Evoluzioni future non bloccanti: hardening edge-case aggiuntivo, apertura diretta del singolo ordine dal deep-link.

Riferimento: `cambusa-spec.md` §1–9.

| # | Task | Stato | Stima |
|---|---|---|---|
| D.1 | Schema esteso: `eventOrderItems`, link a menu, prezzi snapshot, totali, currency, sourceUi | 🔴 | 1 sett |
| D.2 | Stati ordine: BOZZA → Ricevuto → Letto → Inviato → Terminato + Annullato (state machine deterministica) | 🟡 BOZZA solo | 2 sett |
| D.3 | Lock prenotazione: ownership BOZZA, scadenza server-side, riacquisizione | 🔴 | 1.5 sett |
| D.4 | Budget enforcement atomico (hard constraint, source of truth, idempotenza) | 🔴 | 2 sett |
| D.5 | Gestione BOZZA: timeout, cleanup logico, anti-zombie | 🔴 | 1 sett |
| D.6 | Soft delete + audit + tracciamento annullamento | 🔴 | 1 sett |
| D.7 | API mapping completo (POST create, PATCH state, DELETE soft) con idempotency-key | 🟡 base | 2 sett |
| D.8 | UI cameriere: lista ordini, creazione ordine da prenotazione, modifica BOZZA, conferma invio | 🟡 placeholder | 2 sett |
| D.9 | UI cambusiere: vista ordini ricevuti, mark letto/inviato/terminato, creazione ordine da Ordini | 🟡 placeholder | 2 sett |
| D.10 | Storico ordini: read-only post-chiusura, raggruppato per serata, filtri | 🟡 base | 1 sett |
| D.11 | Notifiche real-time fra cameriere ↔ cambusa (WebSocket/SSE — riusa F1 B.9) | 🔴 | dipendente da B.9 |
| D.12 | Test integration completo (lock conflict, budget overflow, retry, no-op) | 🔴 | 1.5 sett |

**Per chiudere F3:** ~16 settimane in serie, ~10 settimane con 2 dev in parallelo. È **il singolo blocco più costoso** della roadmap, e ha senso che lo sia: la spec ha ~140 KB di regole.

---

### 6.E — Sotto-roadmap E: Magazzino + OCR bolle (F4)

**Stato:** ✅ ~95% Magazzino / 🟡 ~55% OCR (agg. 3 lug 2026) — Magazzino operativo con 8 sezioni (Catalogo, Zone, Stock, Categorie, Litraggi, Movimenti, Alert soglia, Report), magazzino centrale, trasferimenti, storico movimenti, rettifiche, CSV Excel-IT (migration 0044-0057). OCR bolle legge U.M./pack/volume/prezzo con badge confidence, in attesa di calibrazione su bolle reali. Le righe sottostanti sono la **pianificazione originale (storica)**.

**Decisioni di prodotto fissate:**
- **Default: 1 solo Bar** per locale, già creato all'attivazione del modulo.
- Il Bar di default è **rinominabile** (es. "Bar Tokyo", "Main Bar") e l'utente può **aggiungerne altri**: tutti i bar hanno la **stessa funzione**, l'unica differenza è il contenuto della loro scorta.
- Il magazzino è **gestione post-serata**: si carica, si scarica, si fa inventario nelle ore/giorni dopo la serata. Non c'è (per ora) integrazione in tempo reale con la cambusa durante la serata.
- Niente decremento automatico delle scorte mentre il cambusiere prepara un drink: lo si fa a freddo dopo, con eventuali rettifiche manuali dell'admin.

| # | Task | Stato | Stima |
|---|---|---|---|
| E.1 | Schema: products (catalogo unico), warehouseStocks (centrale), bars (entità configurabile, almeno una per tenant), barStocks, stockMovements, stockTransfers | 🔴 | 1 sett |
| E.2 | API CRUD prodotti + ricerca | 🔴 | 1 sett |
| E.3 | API CRUD bar (creazione, rinomina, archivia) — **un bar di default va creato implicitamente all'attivazione del modulo** | 🔴 | 0.5 sett |
| E.4 | Movimenti magazzino → bar (carico/scarico, no rientro automatico) — operazioni manuali, batch, post-serata | 🔴 | 1.5 sett |
| E.5 | Riordini: workflow richiesta bar → magazzino, approvazione, evasione | 🔴 | 1.5 sett |
| E.6 | UI catalogo + scorte centrale + scorte per ciascun bar + storico movimenti | 🔴 | 2 sett |
| E.7 | UI inventario rapido post-serata (rettifica scorte + giustificativo) | 🔴 | 1 sett |
| E.8 | Pipeline OCR: upload → preprocessing (Sharp) → OCR (Tesseract locale o API) → parsing | 🔴 | 2 sett |
| E.9 | Parser fornitore-specific (regex + regole per top 5 fornitori) | 🔴 | 2 sett |
| E.10 | UI admin review OCR: cattura → vista doppia → conferma/correzione → import | 🔴 | 1.5 sett |
| E.11 | Audit movimenti completo (chi ha caricato cosa, quando, da quale bolla) | 🔴 | 0.5 sett |
| E.12 | Allarmi soglie minime (calcolati post-serata, notificati al mattino dopo) | 🔴 | 1 sett |
| E.13 | Integrazione Magazzino ↔ Ordini **DEFERRED** — possibile evoluzione futura: scarico automatico real-time. Per ora nessuna dipendenza fra i due moduli. | 🔵 deferred | — |

**Per chiudere F4:** ~14 settimane in serie, ~8 con 2 dev in parallelo. OCR resta la parte rischiosa: dipende da quale engine si sceglie e quanto è "sporco" l'input reale.

---

### 6.F — Sotto-roadmap F: Menù prodotti come entità (F5)

**Stato:** ✅ ~95% (agg. 3 lug 2026) — implementato come **multi-menù Modello B** (migration 0052 `menus` + `menu_items`), 1 menù attivo per tenant, prezzo solo da menu_items, composer ordini filtra il menù attivo. Le righe sottostanti sono la **pianificazione originale (storica)**.

| # | Task | Stato | Stima |
|---|---|---|---|
| F.1 | Schema: menus, menuCategories, menuItems (link a products quando esiste), prezzi, disponibilità per evento/locale | 🔴 | 1 sett |
| F.2 | API CRUD menù + categorie + items | 🔴 | 1 sett |
| F.3 | UI editor menù admin/owner | 🔴 | 1.5 sett |
| F.4 | Collegamento menù ↔ event_orders (snapshot prezzo all'ordine) | 🔴 | 1 sett |
| F.5 | ~~Collegamento menù ↔ magazzino con decremento scorta automatico~~ — **rimandato** (Magazzino è post-serata, niente decremento real-time). Quando si vorrà legare le due cose si farà in batch o come evoluzione futura. | 🔵 deferred | — |

**Per chiudere F5:** ~5–6 settimane.

---

### 6.G — Sotto-roadmap G: Liste PR + Customer Area (F6)

**Stato:** ✅ ~90% (agg. 3 lug 2026) — gestione staff completa, QR ingresso + scan da fotocamera in cassa (F6, migration 0053). Restano: one-list-per-event (step 9), storico ingressi customer.

| # | Task | Stato |
|---|---|---|
| G.1 | Schema prLists, prListEntries | ✅ |
| G.2 | API CRUD entries + checkin/approve/reject | ✅ |
| G.3 | Step 9: one-list-per-event (schema change deferred) | 🔴 |
| G.4 | UI staffer per gestione liste (assegnazione a PR, viste filtrate) | 🟡 admin only |
| G.5 | UI PR per richieste su sua lista | 🟡 |
| G.6 | QR ingresso (generazione + scansione cassa) | 🔴 |
| G.7 | Customer Area: pagina cliente "le mie richieste" | 🟡 base |
| G.8 | Customer Area: storico ingressi e profilo | 🔴 |
| G.9 | Notifiche al cliente (richiesta approvata/rifiutata) | 🟡 in-app, manca push |

**Per chiudere F6:** ~6 settimane.

---

### 6.H — Sotto-roadmap H: Analytics + Report (F7)

**Stato:** ✅ 100% (agg. 5 lug 2026). Tutte le viste H.1-H.8: dashboard serata v1 + live snapshot, performance PR/zone/tavoli, stats ordini, consumi magazzino, confronto multi-serata, grafici a barre inline, export **CSV + PDF** (H.7), preset intervallo rapidi + **viste salvate per-utente** (H.8, migration 0063 `analytics_saved_views`), **riconciliazione ordini rimasti in lavorazione su serate chiuse** (card Incasso cliccabile → Termina/Annulla, o `pnpm reconcile:order`). Fix fuso orario fasce (Europe/Rome). **Incasso: modello "pavimento tavolo" (v1.11)** — ogni tavolo incassa `max(consumo ordini TERMINATO, prezzo dei paganti che hanno pagato)` + walk-in; pagare un tavolo aggiorna l'incasso, niente doppio conteggio col prezzo tavolo. Applicato a dashboard/range/live/confronto/per-tavolo via `computeDoneIncassoByEvent`. Evoluzioni future non bloccanti: export XLSX, dashboard drag&drop, test E2E.

| # | Task | Stato | Stima |
|---|---|---|---|
| H.1 | Dashboard serata live: tavoli occupati, prenotazioni, ingressi, paganti, paid summary | 🔴 | 2 sett |
| H.2 | Storico eventi: confronto serate (ricavi, occupancy, no-show) | 🔴 | 1.5 sett |
| H.3 | Performance PR (conversioni lista, presenze, fatturato indotto) | 🔴 | 1 sett |
| H.4 | Performance zone/tavoli (top performer, slot vuoti) | 🔴 | 1 sett |
| H.5 | Ordini stats (tempi ordine, volumi, cancellazioni, top prodotti) | 🔴 | 1.5 sett |
| H.6 | Magazzino stats (movimenti, consumi, rotture) | 🔴 | 1.5 sett |
| H.7 | Export CSV/XLSX per ogni report | 🔴 | 1 sett |
| H.8 | Filtri salvati e dashboard personalizzabili | 🔴 | 1.5 sett |

**Per chiudere F7:** ~11 settimane in serie, ~6 con 2 dev.

---

### 6.I — Sotto-roadmap I: Hardening, Sicurezza, Test (F8)

**Stato:** 🟡 ~70% (agg. 3 lug 2026) — rate limiting (I.1), idempotency keys (0061), audit log viewer (I.4), auth hardening (0058), dispositivi cassa + PIN operatori (0059) già fatti. Restano: test E2E (Playwright), security review formale, monitoring/alerting, performance profiling.

| # | Task | Stato |
|---|---|---|
| I.1 | Rate limiting (Redis o memoria) | 🔴 |
| I.2 | Idempotency keys su mutate critiche | 🔴 |
| I.3 | Audit log writer su tutte le operazioni sensibili | 🟡 |
| I.4 | Audit log viewer admin con filtri | 🔴 |
| I.5 | Test integration coverage 80%+ su core (auth, eventi, prenotazioni, live, cambusa) | 🟡 45% |
| I.6 | Test E2E (Playwright) sui flussi pilota | 🔴 |
| I.7 | Security review: pen-test su API cross-tenant, DevTools shenanigans, JWT manipulation | 🔴 |
| I.8 | GDPR: export dati utente, eraser, retention policy | 🔴 |
| I.9 | Backup automatico + disaster recovery | 🔴 |
| I.10 | Monitoring + alerting (Sentry + uptime + log aggregation) | 🔴 |
| I.11 | Performance: profiling query lente, caching dashboard | 🔴 |
| I.12 | Deploy production: Vercel/Railway/proprio server, CI/CD, env separati staging/prod | 🟡 |

**Per chiudere F8:** ~10–12 settimane spalmate sull'intera roadmap (non in un blocco unico).

---

### 6.J — Sotto-roadmap J: PWA + Release web v1.0 (F9)

**Stato:** 🟡 ~65% (agg. 3 lug 2026) — manifest, service worker, offline shell, install prompt, push notifications (Web Push VAPID, 0060) già in casa. Restano: performance budget, dominio + SSL + CDN, cookie banner, status page pubblica.

| # | Task | Stato | Stima |
|---|---|---|---|
| J.1 | manifest.json (icone tutte le size, nome, theme color, display standalone) | 🔴 | 0.5 sett |
| J.2 | Service worker (cache shell, offline fallback, network-first per API) | 🔴 | 1 sett |
| J.3 | Install prompt UX (banner "Installa Tavò", deferred prompt) | 🔴 | 0.5 sett |
| J.4 | Push notifications web (subscribe, server send, permessi) | 🔴 | 1.5 sett |
| J.5 | Performance budget (LCP < 2.5s, CLS < 0.1, INP < 200ms su 3G veloce) | 🔴 | 1 sett |
| J.6 | Dominio + SSL + CDN + DNS | 🔴 | 0.5 sett |
| J.7 | Privacy policy, Terms of Service, cookie banner | 🔴 | 0.5 sett |
| J.8 | Onboarding self-service (signup → personal workspace → richiesta affiliazione club) | 🟡 base | 1 sett |
| J.9 | Email transazionali stilizzate (reset password, verify, notifiche) | 🟡 | 0.5 sett |
| J.10 | Status page + uptime monitoring pubblico | 🔴 | 0.5 sett |

**Per chiudere F9:** ~7 settimane.

---

### 6.K — Sotto-roadmap K: Desktop Electron Windows + macOS v1.0 (F10)

**Stato:** 🔴 0%.

| # | Task | Stato | Stima |
|---|---|---|---|
| K.1 | Setup Electron Forge + load Next.js URL (modalità "kiosk-friendly") | 🔴 | 1 sett |
| K.2 | Bridge nativo: stampa silente (POS receipt printer), notifiche desktop, accesso file system per OCR | 🔴 | 2 sett |
| K.3 | Auto-update (electron-updater + repository firmato) | 🔴 | 1 sett |
| K.4 | Build pipeline Windows: code signing certificate (DigiCert/Sectigo), `.exe` installer (NSIS o Squirrel) | 🔴 | 1 sett |
| K.5 | Build pipeline macOS: Apple Developer ID, notarization, `.dmg` | 🔴 | 1.5 sett |
| K.6 | CI/CD multi-OS (GitHub Actions matrix) | 🔴 | 1 sett |
| K.7 | Distribution page + download analytics | 🔴 | 0.5 sett |
| K.8 | UX desktop-specific: keyboard shortcut, multi-window per più discoteche, system tray | 🟡 | 1 sett |
| K.9 | Test: install/uninstall, auto-update da N-1 a N, signing valid | 🔴 | 1 sett |

**Per chiudere F10:** ~9–10 settimane (può iniziare quando F9 è stabile, ~3 mesi dopo F9 start).

---

### 6.L — Sotto-roadmap L: Mobile Expo iOS + Android v1.0 (F11)

**Stato:** 🟡 15%. Scaffold + auth UI placeholder.

| # | Task | Stato | Stima |
|---|---|---|---|
| L.1 | API client `apiFetch` con cookie/session bridging RN | 🟡 base | 0.5 sett |
| L.2 | Auth real (login, signup, 2FA, email verify, persistenza session in SecureStore) | 🟡 placeholder | 2 sett |
| L.3 | Navigation tree completo (hub → club → serate → tavoli → cambusa) con expo-router | 🔴 | 2 sett |
| L.4 | UI core mobile (NativeWind o styled): screen, list, card, modal, form | 🔴 | 3 sett |
| L.5 | Schermate Staffer per ruoli mobili (cameriere, cambusiere, PR ingresso) — **MVP mobile = focus su questi 3** | 🔴 | 4 sett |
| L.6 | Push notifications (Expo Notifications + server) | 🔴 | 1 sett |
| L.7 | Biometric login (faceID, fingerprint via expo-local-authentication) | 🔴 | 0.5 sett |
| L.8 | Camera per OCR bolle / scan QR ingresso | 🔴 | 1 sett |
| L.9 | Realtime live (riusa stack F1 B.9 multi-client sync, adattato RN) | 🔴 | 1.5 sett |
| L.10 | Build EAS iOS + provisioning + App Store Connect | 🔴 | 1.5 sett |
| L.11 | Build EAS Android + signing + Google Play Console | 🔴 | 1 sett |
| L.12 | Store assets (screenshot multi-device, descrizioni IT/EN, privacy URL, contenuti age rating) | 🔴 | 1 sett |
| L.13 | Beta TestFlight + Play Internal Track | 🔴 | 1 sett |
| L.14 | Review iOS (1–3 giri di rejection + fix) | 🔴 | 2–4 sett buffer |
| L.15 | Review Android (in genere meno doloroso) | 🔴 | 1 sett buffer |

**Per chiudere F11:** ~18–22 settimane (la review iOS è un pozzo di tempo non controllabile).

---

## 7. Cronologia consigliata per trimestre

Calendario indicativo con **2 dev senior + 1 designer + 1 QA part-time + tu come PO**, partendo da maggio 2026.

| Trimestre | Focus | Obiettivo di trimestre |
|---|---|---|
| **Q2 2026** (mag–giu–lug) | F2 (Floorplan editor) + chiusura F1 + inizio F3 (Ordini schema/state machine) + F8 a regime (rate limit, idempotency) | Locale pilota può girare una serata reale con piantina vera, ordini base e nessun crash visibile |
| **Q3 2026** (ago–set–ott) | F3 (Ordini pieno) + F5 (Menù) + F9 (PWA) + onboarding F11 (mobile auth + nav) | Ordini in produzione su 2 locali pilota; PWA installabile; mobile alpha interna |
| **Q4 2026** (nov–dic–gen 2027) | F4 (Magazzino + OCR) + F6 (PR/Customer polish) + F11 mobile screen staffer + F8 sprint hardening pre-rilascio | Magazzino operativo; mobile in beta TestFlight + Play Internal |
| **Q1 2027** (feb–mar–apr) | F7 (Analytics) + F10 (Desktop Electron) + F11 review store + F8 security review formale | App pubblicate sugli store; desktop installer firmato disponibile; analytics v1 |
| **Q2 2027** (mag+) | Stabilizzazione + clienti reali + F12 (integrazioni POS, stampanti termiche, white-label) | Tavò v1.0 commerciale completo su 4 piattaforme |

**Tempo totale stimato dal punto attuale a "v1.0 pubblicato su 4 piattaforme":** **9–12 mesi** con il team sopra. Se il team è più piccolo (1 dev), raddoppia.

---

## 8. Rischi, dipendenze, decisioni aperte

### 8.1 Rischi alti

| Rischio | Probabilità | Impatto | Mitigazione |
|---|---|---|---|
| Ordini sottovalutata: la spec da 142 KB significa edge case ovunque | Alta | Alto (blocca produzione) | Spaccare in fasi piccole (D.1 → D.12), test integration prima della UI |
| Multi-client sync (B.9) instabile in serata reale | Media | Alto (esperienza staff in tempo reale) | Prototipare presto con WebSocket o SSE, test su 5 client simultanei |
| OCR bolle "buono solo se le bolle lo sono" | Alta | Medio (workaround manuale) | Sempre review admin obbligatoria, mai auto-import contabile |
| Apple App Store review iOS rigetta (es. "manca account deletion in-app") | Media | Medio (slittamento 2–4 sett) | Implementare account deletion in-app dal giorno 1, leggere App Store Review Guidelines prima di sottomettere |
| Drizzle + SQLite: scalabilità su tenant grossi (>10 club, decine di serate concorrenti) | Bassa-media | Alto (rifare DB) | Misurare presto su dataset realistico; piano di migrazione a Postgres pronto |
| Allineamento `.docx` ↔ `.md` disatteso quando si fanno modifiche rapide | Media | Basso (confusione documentale) | Regola di processo + memoria persistente (già fatto) |

### 8.2 Dipendenze hard fra fasi

- **F2 NON è un prerequisito di F1** (decisione v1.1): la piantina è una feature opzionale del piano premium. Un locale può comprare il piano base e gestire serate intere via catalogo tavoli + flusso `table_requests`. F2 va completato per **abilitare** la vendita del piano premium, non per vendere il prodotto.
- **F5 (Menù) deve esistere prima della UI completa di F3** (Ordini) — oppure F3 si fa con prodotti hardcoded MVP, e si refactora.
- **F4 (Magazzino) e F5 (Menù) sono indipendenti** (decisione v1.1): il Magazzino è gestione post-serata, niente decremento automatico durante la cambusa. Il collegamento Menù ↔ Magazzino è deferred a evoluzione futura.
- **F7 (Analytics) richiede F3 + F4 + F6 con dati reali da almeno 3 mesi di operatività.**
- **F10 (Desktop) ha senso solo dopo F9 (PWA)** — Electron è essenzialmente un wrapper della stessa app.
- **F11 (Mobile) può iniziare in parallelo a F3** ma il rilascio store ha senso solo dopo F1+F2 stabili.

### 8.3 Decisioni aperte da prendere presto

| Decisione | Quando va presa | Implicazioni |
|---|---|---|
| OCR engine: Tesseract locale vs Google Cloud Vision vs Mindee/Klippa | Inizio F4 | Costo per bolla, accuratezza, privacy GDPR |
| Realtime: WebSocket dedicato vs SSE su Next.js vs polling lungo | Inizio B.9 | Infrastruttura, complessità deploy |
| Database produzione: vedere §8.4 sotto per le 3 strade dettagliate | Prima del 1° locale pilota in produzione | Costi infra, complessità ops, scalabilità |
| Auth: tenere JWT in cookie vs migrare a session DB con Redis | F8 | Revoca immediata possibile vs prestazioni |
| Piani di abbonamento: pricing, tier base/premium, cosa è dentro/fuori (es. piantina premium) | **Rimandato a fine sviluppo** (decisione Omar v1.1) — quando v1.0 è completo si discute il pricing. | Tutto il go-to-market |
| Hosting deploy: Vercel vs Railway vs server proprio | F9 | Costi, controllo, latenza, scalabilità |
| Pagamenti integrati (incassi al tavolo): Stripe vs Nexi/SumUp | Probabilmente F12 | Margini, conformità PSD2 |

### 8.4 Database produzione — le tre strade

Tavò usa **Drizzle ORM** + **SQLite (better-sqlite3)** in locale. Drizzle è multi-database: la migrazione futura è progettata per essere fattibile, non drammatica. Numeri sul codice attuale (verificati 30 apr 2026):

- 54 file fra service e repo, di cui solo **3** usano SQL "raw" (gli altri 51 sono pure Drizzle, portabili out-of-the-box).
- Schema ~650 righe; **8 colonne** usano tipi SQLite-specifici (timestamp/boolean rappresentati come integer).

Questo significa che la migrazione **è realistica** quando arriverà il momento. Le tre opzioni:

| Strada | Cosa è | Quando ha senso | Costo migrazione | Pro | Contro |
|---|---|---|---|---|---|
| **A. Resta su SQLite locale** | File `.db` su disco del server | Pilota a 1-3 locali, nessuna esigenza di alta concorrenza | 0 (resta com'è) | Zero costo infra, zero complessità ops | Una sola scrittura alla volta su tutto il DB; backup è "copia file"; deploy distribuiti complicati |
| **B. Migra a Turso (libSQL)** | SQLite distribuito in cloud, supportato nativamente da Drizzle | 3-15 locali, vuoi cloud + replica senza riscrivere | ~2-3 giorni di lavoro | Migrazione minima, tier free generoso, latenza bassa, replica geografica, torni a SQLite locale in 10 min se cambi idea | Eredita comunque limitazioni del modello SQLite (anche se Turso ha ottimizzato la concorrenza con embedded replicas) |
| **C. Migra a Postgres** (Supabase / Neon / Railway) | DB relazionale "vero", standard di settore | 10+ locali, multi-tenant serio, vuoi pace mentale a lungo termine | ~1-2 settimane di lavoro | Concorrenza vera (write paralleli), tipi più ricchi, ecosistema enorme, scalabilità senza paranoie | Riscrivere lo schema con tipi Postgres, rigenerare migrazioni, esportare/reimportare dati con script, testare a fondo |

**Mitigazioni "attuali" per mantenere bassa la friction futura:**

Nel codice di oggi, evita di far crescere il numero di file con SQL raw oltre i 3 attuali. Quando devi scrivere una query complessa, prova prima a esprimerla in Drizzle anche se è leggermente più verbosa. Quando aggiungi colonne con tipi SQLite-specifici (es. `integer({ mode: 'timestamp' })`), tienine traccia in un commento, così la migrazione futura sa dove guardare. Le migrazioni in `drizzle/*.sql` oggi sono SQLite-specifiche per natura — quando passi a Postgres si riparte con `drizzle-kit generate` da uno schema Postgres pulito, le vecchie migrazioni servono solo per importare i dati storici.

**Raccomandazione operativa:**
1. **Fino al 1° locale pilota in produzione**: resta su SQLite locale (Strada A). Nessun investimento, nessuna distrazione.
2. **Da 1 a 5 locali in produzione**: valuta Turso (Strada B) per avere cloud + replica + facile deploy; lavoro stimato 2-3 giorni.
3. **Da 5+ locali oppure quando una serata grande genera scritture concorrenti pesanti**: migra a Postgres (Strada C); lavoro stimato 1-2 settimane.

La decisione non va presa ora. Va presa **un mese prima del go-live commerciale**, con dati reali sul carico atteso.

---

## 9. Definizione di "fatto" per modulo

Un modulo è considerato chiuso quando:

1. Esiste schema DB stabile con migrazione formale.
2. Esiste repo dedicato con accesso centralizzato.
3. Esiste service con regole di dominio (no business logic in API/UI).
4. Esistono API coerenti con envelope standard, codici errore, requestId, optimistic concurrency dove pertinente, idempotency-key dove applicabile.
5. Esiste UI con stati loading/empty/error espliciti, responsive, accessibile da tastiera.
6. Esistono permessi server-side per ogni mutate, non solo in UI.
7. Esistono test integration sui flussi felici + 3 edge case minimi (cross-tenant, stale write, conflitto).
8. Esiste documentazione almeno minima in `docs/` + voce in glossario.
9. Audit log scrive le mutate sensibili.
10. Il modulo passa una smoke test manuale completa eseguita da una persona diversa da chi lo ha scritto.

---

## 10. Glossario operativo

| Termine | Definizione |
|---|---|
| **Tenant** | Cliente/organizzazione isolata dentro Tavò (tipo `club` o `personal`). |
| **Sede / Location** | Luogo fisico del tenant. Un tenant può avere più location. |
| **Serata / Event** | Evento operativo programmato, aperto, chiuso o cancellato. |
| **Format** | Container organizzativo opzionale per raggruppare serate (es. "Saturday Night"). |
| **Venue table** | Tavolo strutturale di una sede, parte del catalogo. |
| **Reservation** | Prenotazione collegata a serata e tavolo. |
| **Live row** | Riga `event_table_live`, source of truth operativa durante la serata. |
| **Floorplan** | Piantina visuale di una sede o layout assegnato. |
| **Global floorplan layout** | Template piantina lato admin Tavò, riutilizzabile. |
| **Floorplan assignment** | Snapshot del template applicato a un tenant. |
| **Ordini** | Modulo ordini collegati alla serata aperta. |
| **BOZZA** | Stato preparatorio dell'ordine, non ancora operativo, con lock. |
| **Stale write** | Scrittura rifiutata perché il dato server è cambiato dopo la lettura. |
| **No-op** | Richiesta valida ma identica allo stato: non aggiorna `updated_at`. |
| **expectedUpdatedAt** | Timestamp inviato dal client per optimistic concurrency. |
| **PWA** | Progressive Web App: webapp installabile con manifest + service worker. |
| **EAS** | Expo Application Services: build pipeline cloud per app Expo. |

---

## Appendice — File chiave del repo (per chi vuole entrare nel codice)

- **Roadmap interna autorevole:** questo file (`Tavo_Roadmap_Master.md` + `.docx`) — unica fonte di verità dal 3 lug 2026
- **Spec Ordini:** `cambusa-spec.md`
- **Spec sistema:** `docs/TAVO_SYSTEM_SPEC.md`
- **ADR live → reservation sync:** `docs/adr-live-to-reservation-sync-policy.md`
- **Eccezioni event_table_live:** `docs/event-table-live-exceptions-policy.md`
- **Analisi multi-client sync:** `docs/multi-client-sync-strategy-analysis.md` + `docs/multi-client-sync-strategy-audit.md`
- **Write contracts:** `docs/write-contracts-reservations-live.md`
- **Decisione fase 1 serata live:** `docs/TAVO_FASE1_DECISIONE_SERATA_LIVE.md`
- **Schema DB:** `src/db/schema.ts`
- **Migrazioni:** `drizzle/`
- **Mobile scaffold:** `apps/mobile/`

---

## Update sprint — 2026-05-15 (Step 14)

Sprint trasversale che ridisegna tutte le aree autenticate, rinomina il modulo Ordini (ex-Cambusa), introduce regola "1 sera/giorno" e pattern UI condivisi. Dettagli implementativi dello Step 14 recuperabili dalla history git (ex `docs/IMPLEMENTATION_ROADMAP.md`, rimosso il 3 lug 2026).

### Cambiamenti operativi rilevanti

1. **Modulo Ordini (ex-Cambusa)** — Tutte le label visibili (ClubNav, titoli pagina, ruoli, termini, prezzi) usano ora "Ordini". I path tecnici e i namespace interni restano `cambusa` (non visibili all'utente).
2. **Regola serata** — Max 1 serata `scheduled`/`open` per club per giorno (Europe/Rome). Modulare via `EVENT_RULES.oneEventPerDayPerTenant`.
3. **Dashboard club** — 4 KPI live (Serate aperte, Serate programmate, Iscrizioni da approvare, Staff) + calendario mensile interattivo con chip nome+format e auto-refresh 30s.
4. **Customer Area `/app/personal`** — Shell con sidebar (Panoramica, Liste, Esci). Sezione Liste con flusso "Unisciti ad una lista" (cerca discoteche → vedi liste pubbliche → iscriviti). Endpoint `POST /api/me/pr-list-entries`.
5. **Campanella notifiche** nell'header globale + distinzione lessicale "Notifiche" (inbox) vs "Preferenze notifiche" (settings) nella sidebar account.
6. **Aree autenticate** — Tutte allineate alla palette v2 warm-dark + amber. Bottoni outline soft, niente gradient pieni. Pattern empty state semplificati ("Nessuna serata", "Non fai parte a nessuna lista", ecc.).
7. **Piantine** — Richiesta piantina ora come modale "+ Richiedi piantina" dentro la pagina Piantine (la voce e la pagina dedicate sono state rimosse).
8. **Email** — Conferma "noreply" automatica al submit di richiesta affiliazione + email di approvazione collegata. Dev override via `EMAIL_DEV_OVERRIDE_TO`.
9. **Rifinitura dettaglio serata** — testi superflui rimossi, banner capability snellito con bottone "Richiedi piantina" outline soft, card prenotazione no zoom al hover, form Pagamento per pax allineato in larghezza al form Modifica prenotazione (40rem).
10. **Rifinitura sezioni Area Locale** — spacing globale ridotto (titolo→sezione ~24px), pagina Tavoli con form inline collassabile e tabella in card warm-dark, pagina Sedi con bottoni Zone allineati pattern Tavò, pagina Piantine come grid card responsive con bottone "Apri" amber soft.
11. **Admin "Piantine" unificato** — le voci sidebar "Richieste piantina" + "Assegnazioni layout" sono state fuse in una sola voce **"Piantine"** con 3 tab (Piantine create / Assegnazioni / Richieste). Rename UI "Layout → Piantina" (path tecnici invariati). Tab "Richieste": bottone "Esamina" apre modale (non più form inline). Le pagine vecchie sono ora redirect.
12. **Email transazionali piantina** — conferma "noreply" al submit + email automatiche su approvazione/rifiuto admin. Pattern fire-and-forget come per affiliazione.
13. **Sidebar admin ancorata** — non scrolla più con il main. Stesso pattern shell fissa di /app/personal e /app/club.
14. **Floorplan editor Figma-style** — page wrapper svuotato, top bar minimal (back + nome inline + Salva), canvas full-height, inspector pulito, CSS rewrite con palette warm-dark + amber (eliminati tutti i blu pre-palette v2).

### Post-batch 14.N (2026-05-15, fine sessione)

15. **Bug fix flusso approvazione richiesta piantina** — la FK `floorplan_requests.assigned_template_id → floorplan_templates.id` impediva di approvare con un `global_floorplan_layouts` id. Risolto persistendo `assigned_template_id` solo per template legacy; per i layout nuovi il riferimento resta su `created_floorplan_id`. L'intero blocco approvazione (INSERT floorplan + INSERT objects + UPDATE request) ora in transazione SQLite atomic → niente più piantine orfane su errore.
16. **Cleanup orphan floorplans** — nuovo `scripts/cleanup-orphan-floorplans.ts` che rimuove i `floorplans` non referenziati dalle richieste, raggruppa per `(tenant, location, name)` e mantiene il più recente per ogni cluster di retry. Dry-run di default + `--confirm` + `--relink` opzionale per ricucire la request APPROVED al floorplan rimasto.
17. **Floorplan viewer read-only club** — pulsante "← Indietro" stile nav-link, rimosso paragrafo descrittivo e hint "Ctrl + rotella per zoom", spacing titolo→canvas a 24px. Strumento lente con **Z tenuto premuto** (drag orizzontale = scrubby zoom ancorato al punto cliccato, identico all'editor admin). Controlli zoom riprogettati come pill segmentata stile editor.
18. **Pagina Ordini con tab** — `/app/club/[slug]/cambusa/ordini-serata` e `/storico-ordini` ora hanno titolo unico "Ordini" + tab nav "Ordini serata" / "Storico ordini" (stesso pattern admin Piantine). Sidebar club: "Ordini" è una singola voce non più espandibile.
19. **Tab indicator amber via pseudo-elemento** — sia admin (Piantine create/Assegnazioni/Richieste) sia club (Ordini serata/Storico ordini): la riga gialla sotto il tab attivo è ora un pseudo-elemento `::after` posizionato in assoluto, non più un `border-bottom`. Soluzione bulletproof a problemi di cascade/overflow clip. Admin tabs nav estratta in client component con `useSearchParams()` per reattività istantanea al click.
20. **«Crea ordine» nascosto a serata chiusa** — il bottone scompare del tutto (non più visible disabled con toast) in tutti i 3 punti: card prenotazione nella pagina serata, modale tavolo aperto dalla mappa, lista prenotazioni in Ordini serata.
21. **Admin Assegnazioni piantine** — tabella "Piantine assegnate" sopra il form: mostra le sedi del club con piantina (assigned o "legacy" = floorplan creato via richiesta approvata, senza assignment row), badge amber `LEGACY` per le seconde, bottone `Rimuovi` per riga. Regola business: **una sede = una piantina**. Il bottone Assegna è disabled se la sede ha già una piantina (tooltip esplicativo). Modale di conferma custom (sostituisce `window.confirm`) con bottoni rinominabili. Cleanup completo `unassignLayoutFromLocation` che nullifica `floorplan_requests.created_floorplan_id` prima del DELETE per evitare il FK constraint failed.
22. **Listing piantine lato club** — il listing `/api/club/[slug]/floorplans` ora filtra `is_active = 1`: le piantine soft-deleted (residuo di unassign passati) non appaiono più al club.

### Cosa NON cambia

- Schema DB (nessuna migration richiesta in questo sprint).
- Path URL `/app/club/[slug]/cambusa/*` (sono internal, rinaming completo rotte rimandato a refactor dedicato).
- Namespace `src/lib/cambusa/*` (domain code interno).

---

**Fine documento.**

*Questo documento e il suo gemello `Tavo_Roadmap_Master.docx` vanno tenuti sempre allineati: ogni volta che un task cambia stato (completato, aggiunto, tolto, spostato), entrambi i file vanno aggiornati nella stessa sessione.*
