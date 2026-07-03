# Tavò — Roadmap Master

**Versione 1.3 — 8 maggio 2026**
**Documento di analisi stato + roadmap multi-piattaforma (web, desktop, iOS, Android)**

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

**A che punto siamo concretamente:** la "spina dorsale" web è al ~75% di un MVP commerciabile. Il *core operativo* (serate, tavoli, prenotazioni, live, floorplan backend) è in stato **buono o solido**. La *gamba commerciale* (Ordini con tutta la sua specifica da 142 KB, Magazzino, OCR bolle, Analytics) è in larga parte ancora da costruire. La *gamba multi-piattaforma* (desktop scaricabile, iOS/Android pubblicate sugli store) è praticamente intatta, eccetto uno scaffold Expo iniziale per il mobile.

**Quanto manca per il prodotto pieno (web + desktop + iOS + Android, tutti i moduli):** stima realistica **9–12 mesi** con un team di 2–3 sviluppatori a tempo pieno + 1 designer + 1 QA part-time. Più dettagli sotto, fase per fase.

**Roadmap autorevole interna:** `docs/IMPLEMENTATION_ROADMAP.md` (24 marzo 2026, 58 KB). Mappa già le priorità del PDF prodotto (P0→P6) in 12 step numerati. Step 1–11.5 + 12A/12B completati; 12C (editor piantina UI) in corso; 12 (Ordini, Magazzino, Analytics) pianificato. Tutti gli altri file di roadmap nei docs sono fotografie storiche o spec di dettaglio: la fonte di verità è quella.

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
| Area /app/account (self-service) | ✅ Completo | 100% | 6 sezioni: Profilo (form modifica + avatar), Sicurezza (change pwd + 2FA + OAuth providers), Notifiche (toggle 5 categorie email/push), Aspetto (densità), Locali e ruoli (memberships), Privacy e dati (export JSON GDPR + soft-delete account) | Persistenza notifiche backend (oggi localStorage), 2FA recovery codes |
| Pagine legali pubbliche | 🟡 DRAFT | 50% | `/termini` (12 sezioni con TOC) e `/privacy` (13 sezioni GDPR-friendly) | Revisione legale prima della pubblicazione produzione |
| Multi-tenancy + Membership | ✅ Solido | 95% | tenants, memberships, RBAC con 8 ruoli, slug routing | UI per invite/revoca ruoli completa |
| Serate / Eventi | ✅ Solido | 85% | lifecycle draft→scheduled→open→closed, one-open-per-tenant, audit | Archive UI, calendar view, dettaglio 5-sezioni |
| Tavoli + Prenotazioni | ✅ Solido | 88% | table_reservations + extra tables serata, status machine, optimistic concurrency, **campo PR (`prName`) già presente in prenotazione, live row e extra table** | Pagamenti integrati, ricevute, gestione no-show automatica |
| Live event (event_table_live) | ✅ Solido | 90% | source of truth live, expectedUpdatedAt, patch semantics, sync gate | Polish UX live, multi-client sync (analisi già fatta in docs/, manca implementazione) |
| Floorplan / Piantina backend | ✅ Solido | 92% | global layouts, assignments, materializzazione, request flow, layout v1 | — |
| Floorplan editor UI (12C) | 🟡 In corso | 40% | scaffolding admin pages, view-only readiness | Editor canvas con drag/resize/rotate, properties panel, publish UI, undo/redo |
| Ordini (ordini serata) | 🟡 Scaffolding | 30% | tabella event_orders, route base, service skeleton, fase 0 vocabulary | Tutti gli stati BOZZA→Ricevuto→Letto→Inviato→Terminato, lock prenotazione, budget enforcement, scadenza bozza, idempotenza, UI ordini, storico — la spec da 142 KB è scritta ma 70% ancora da implementare |
| Liste PR | 🟡 Parziale | 70% | prLists, prListEntries, API entries/checkin, schema completo | UI staff per lista, gestione one-list-per-event (step 9 deferred), QR ingresso |
| Menù prodotti | 🔴 Assente | 5% | nessuna entità menù distinta | Schema menu + categorie + prezzi + disponibilità per evento, UI editor |
| Magazzino + scorte | 🔴 Assente | 0% | — | Catalogo prodotti, scorta centrale, **un Bar di default rinominabile + bar aggiuntivi opzionali**, movimenti, audit, riordini. **Gestione post-serata**, niente real-time. |
| OCR bolle/fatture | 🔴 Assente | 0% | — | Pipeline upload → preprocessing (Sharp) → OCR (Tesseract/cloud) → parsing fornitore-specific → review admin |
| Analytics / Report | 🔴 Assente | 0% | — | Dashboard serata, storico, performance PR/zone/tavolo, cambusa stats, magazzino stats, export |
| API contracts standard | ✅ Solido | 95% | envelope ok/error/requestId, structured errors, optimistic codes | Rate limiting, audit log strutturato, idempotency keys |
| Test (integration + unit) | 🟡 Parziale | 45% | 18 file test, focus su reservations, live, orders, optimistic | Coverage auth/RBAC/cross-tenant, edge case, E2E reali |

### 3.2 Stato per piattaforma

| Piattaforma | % | Status |
|---|---|---|
| Web (Next.js) | **70%** | Funzionante, da arricchire moduli mancanti + PWA |
| Desktop Windows | **0%** | Da costruire shell Electron + CI + signing |
| Desktop macOS | **0%** | Idem (ma con notarization Apple in più) |
| iOS | **15%** | Scaffold Expo + auth UI placeholder; manca tutto il resto + App Store |
| Android | **15%** | Idem (build Expo Android) + Play Store |

### 3.3 Numero di file rilevanti già nel repo (per dare una misura della codebase)

- 80+ route API (`src/app/api/**`)
- 42+ pagine UI (`src/app/**`)
- 28 service (`src/services/**`)
- 28 repository (`src/repos/**`)
- 31 tabelle DB (`src/db/schema.ts`)
- 18 test (vitest)
- 22 documenti tecnici in `docs/`
- 1 spec Ordini monstre (142 KB)

Questa non è una codebase neonata: è un MVP avanzato con cui si può andare in produzione su un locale pilota *appena* Ordini raggiunge il livello richiesto.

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
| Ordini ordini | ✅ eventOrders (minimal) | ✅ event-orders | 🟡 event-orders.service (parziale) | 🟡 /api/club/[slug]/event-orders | 🟡 /cambusa/* (3 pagine) | 🟡 (2 test) |
| OrderItem / prodotti ordine | 🔴 | 🔴 | 🔴 | 🔴 | 🔴 | 🔴 |
| Magazzino | 🔴 | 🔴 | 🔴 | 🔴 | 🔴 | 🔴 |
| Menù | 🔴 | 🔴 | 🔴 | 🔴 | 🔴 | 🔴 |
| OCR bolle | 🔴 | 🔴 | 🔴 | 🔴 | 🔴 | 🔴 |
| Liste PR | ✅ prLists, prListEntries | ✅ | ✅ pr.service, public.service, requests.service | ✅ molte route | 🟡 admin staff entries; manca UI staffer completa | 🟡 |
| Customer area | ✅ publicClubProfiles | ✅ | ✅ public.service | ✅ /api/public/clubs/* | ✅ /discoteche/* | 🟡 |
| Notifiche | ✅ notifications | ✅ | parziale | ✅ /api/notifications | ✅ /app/notifiche | 🔴 |
| Audit log | ✅ auditLog | n/a (write-only diretto) | n/a | n/a | 🔴 nessun viewer | 🔴 |
| Analytics | 🔴 | 🔴 | 🔴 | 🔴 | 🔴 | 🔴 |

Legenda: ✅ presente e maturo · 🟡 presente ma parziale · 🔴 assente.

---

## 5. La Grande Roadmap (macro-fasi)

La struttura segue le priorità del tuo PDF (P0→P6), arricchita con le fasi multi-piattaforma e con la sequenzialità reale del codebase. **Le percentuali sono quanto è già fatto; quello che resta è "100% – fatto".**

| Fase | Macro-obiettivo | Priorità | Stato | Output |
|---|---|---|---|---|
| **F0** | Fondamenta tecniche stabili | P0 | ✅ 95% | API contracts, envelope, requestId, optimistic concurrency, RBAC base, schema solido |
| **F1** | Core operativo serata: serate + tavoli + prenotazioni + live | P1 | ✅ 88% | Una serata gestibile dall'apertura alla chiusura, su web |
| **F2** | Floorplan editor UI completo (**feature opzionale del piano premium**, l'admin disegna zone/bancone/dancefloor/decorazioni — **non i tavoli**, che li aggiunge il locale) | P4 (anticipato) | 🟡 40% | Admin può disegnare/pubblicare layout di sala, club li vede in piantina live; locali senza piantina usano comunque tutto il resto via `table_requests` |
| **F3** | Ordini completa secondo spec 142 KB | P2 | 🟡 30% | Ordini serata stabili: stati, lock, budget, idempotenza, storico, bozza con TTL |
| **F4** | Magazzino + OCR bolle (**post-serata**, **1 Bar di default** rinominabile + bar aggiuntivi opzionali) | P3 | 🔴 0% | Catalogo prodotti, scorta centrale + scorte bar, movimenti, OCR review, riordini — **niente integrazione real-time durante la serata** |
| **F5** | Menù prodotti come entità | nuovo | 🔴 0% | Catalogo menù evento-scoped + collegamento a Ordini e Magazzino |
| **F6** | Liste PR + Customer Area completate | P1.5 (recupero) | 🟡 70% | Liste serata-scoped, QR ingresso, Customer area con storico |
| **F7** | Analytics + report + export | P5 | 🔴 0% | Dashboard serata, storico eventi, performance PR/zone, cambusa, magazzino, customer |
| **F8** | Hardening: rate limit, audit viewer, idempotency keys, test E2E, security review | P6 | 🟡 30% | Pronti per traffico vero |
| **F9** | PWA + release web v1.0 | nuovo | 🔴 5% | Webapp installabile, offline shell, signing dominio, monitoring |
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

**Stato:** ✅ 88% — manca il polish.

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
| B.12 | Calendar view serate | 🔴 |
| B.13 | Archivio serate chiuse navigabile | 🟡 visibile in lista, manca filtro/ricerca |

**Per chiudere F1:** ~4 settimane (B.9 multi-client sync è il blocco grosso, ~2 settimane da sole; B.10–B.13 sono polish UI).

---

### 6.C — Sotto-roadmap C: Floorplan editor UI (F2) — DEPRECATA

**Stato:** ⚫ Sezione deprecata il 2026-04-30. La pianificazione originale era costruita sopra il "binario B" (`floorplan_layouts`, `/app/admin/floorplans/[layoutId]/edit`, `floorplan-layouts.service`) che è stato rimosso. L'editor reale usato in produzione è il **binario A** sotto `/app/admin/floorplan-editor` (componente `FloorPlanTemplateEditor.tsx`, dati in `global_floorplan_layouts`, materializzazione tramite `admin-floorplan-assignment.service`), che già copre canvas, drag, resize, rotate, polygon, label, sfondo, history, library e assignment.

**Cosa resta da fare sul binario A** (in attesa di pianificazione separata): rifinire il bridge editorial→operational (verificare materializzazione in tutti i casi limite), test E2E sul flusso completo "crea template → assegna a club → genera runtime tables → prenota → live". Stime e priorità saranno definite in una nuova sotto-roadmap quando si tornerà su quest'area.

**Per chiudere F2:** non più stimato in questa forma (vedi nota sopra).

---

### 6.D — Sotto-roadmap D: Ordini completa (F3)

**Stato:** 🟡 30% — la spec di 142 KB esiste, l'implementazione è a livello di scheletro. Questa è la fase più rischiosa per stima tempi.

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

**Stato:** 🔴 0%. Tutto da costruire.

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

**Stato:** 🔴 0%. Modulo trasversale che serve a Ordini e Magazzino: per pulizia logica andrebbe fatto **prima** che Ordini entri in produzione, ma può essere bypassato in MVP con prodotti hardcoded per evento.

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

**Stato:** 🟡 70%. Manca polish + step 9 (one-list-per-event).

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

**Stato:** 🔴 0%. Va dopo F3/F4/F6: senza dati, le analytics sono numeri inventati.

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

**Stato:** 🟡 30%. Trasversale, deve correre in parallelo alle altre fasi e fare uno sprint dedicato prima di ogni rilascio store.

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

**Stato:** 🔴 5%. Conversione in PWA + tutte le robe non-tecniche del go-live.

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

- **Roadmap interna autorevole:** `docs/IMPLEMENTATION_ROADMAP.md`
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

Sprint trasversale che ridisegna tutte le aree autenticate, rinomina il modulo Ordini (ex-Cambusa), introduce regola "1 sera/giorno" e pattern UI condivisi. Vedi `docs/IMPLEMENTATION_ROADMAP.md` §Step 14 per dettagli implementativi.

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
