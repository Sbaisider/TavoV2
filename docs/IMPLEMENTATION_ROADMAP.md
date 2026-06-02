# Tavò — Safe Implementation Roadmap (Spec alignment)

This document maps the current codebase to **TAVO_SYSTEM_SPEC.md**, lists what to preserve, identifies gaps, and recommends a low-risk implementation order.

---
## 0. Roadmap status (current)

### Completed steps

- **Step 1: Slug-based club routes with backward-compatible redirects** — Club area is slug-based; `clubSlug` → tenant resolution and membership check in layout; ClubNav uses slug for links.
- **Step 2: Hub — personal workspace + spaces list** — `/app/personal` added as personal workspace landing; hub shows “I tuoi spazi” with Spazio personale card and club cards (from memberships), linking to `/app/club/[clubSlug]`.
- **Step 3: Space switcher (topbar)** — A compact space switcher was added to the shared `AppHeader`. It is visible only where `AppHeader` is already shown (hub, personal, notifiche, etc.). The switcher is navigation-only: it does not mutate session or current-tenant state. Current context and label are derived from the route/pathname only. Personal workspace and club spaces (from memberships) are listed; club entries link to `/app/club/[clubSlug]`. Admin and club layouts are unchanged (no switcher on those routes).
- **Step 4: One open event per tenant** — **Status: Completed.** Ensures that each tenant (club) can have at most one event with `status = "open"` at a time. **Implementation:** (1) Service-level guard in `event.service.ts`: `transitionEventStatus` validates allowed status transitions and prevents opening a second event when another is already open; returns `OPEN_EVENT_CONFLICT` with a clear Italian message; API responds with 409 and structured error. (2) Database-level enforcement: partial unique index on `events(tenant_id) WHERE status = 'open'` in migration `drizzle/0010_events_one_open_per_tenant.sql` (recreated in `0013` after table change). **UI:** Serate list and detail show the message “Esiste già una serata aperta per questo locale. Chiudi prima la serata attiva per poterne aprire un'altra.” when opening a second event is rejected. **Verification:** `pnpm run db:verify` includes section 9 (one open event per tenant); smoke: with Event 1 open, attempt to open Event 2 → rejected, 409, Event 1 remains open, Event 2 remains scheduled.

- **Event creation flow (post–Step 4)** — **Status: Completed.** A full event creation flow is in place. **API:** POST `/api/events` (`src/app/api/events/route.ts`) — requires authenticated session and tenant role **owner or manager** (per TAVO_SYSTEM_SPEC §8.7; platform admin is not a club operational role); accepts JSON payload (tenantId, locationId, name, dateStart, dateEnd, visibility, currency); returns standard envelope `{ "ok": true, "data": ..., "requestId": "..." }`. **Service:** `event.service.ts` — `createEvent(payload, actorUserId)` generates event ID, sets default status to `draft`, calls repository create, and writes audit log with `action: "event.created"`. **Repository:** `events.repo.ts` — `create(data)` performs the database insert. **Domain rule:** New events are never created with status `open`; default status is `draft`. Opening an event is done only via POST `/api/events/[eventId]/transition`, which is validated by `transitionEventStatus` and the partial unique index, preserving the one-open-per-tenant invariant. **Seed script:** `scripts/seed-pr-list.ts` creates events with `status: "draft"` (no longer `open`) so the seed does not violate the invariant.

- **Step 5: Serate UI (list + detail)** — **Status: Completed.** First full Serate UI for clubs. **Club navigation:** ClubNav now includes “Serate” linking to `/app/club/[clubSlug]/serate`. **List page** (`src/app/app/club/[clubSlug]/serate/page.tsx`): lists events for the current tenant with status badge, “Crea serata” button, open/close actions per status, and link to detail. **Detail page** (`src/app/app/club/[clubSlug]/serate/[eventId]/page.tsx`): displays event name, dateStart, dateEnd, status, visibility, currency; “Apri serata” / “Chiudi serata” when allowed. **Create event UI:** Inline form on list page (name, dateStart, dateEnd, locationId, visibility, currency); submits to POST `/api/events`, redirects to event detail; new events created with `status = "draft"`. **Backend APIs used:** GET `/api/events?tenantId=...` (list), POST `/api/events` (create), POST `/api/events/[eventId]/transition` (open/close), GET `/api/locations?tenantId=...` (locations for create form). **Verification (smoke test):** Events flow was verified: list loads only tenant events; create works and defaults to draft; detail is tenant-scoped; open and close work; one-open-per-tenant conflict returns 409 and is handled; read-only roles cannot manage (owner and manager only see create and open/close). **Stabilization fix:** Backend allows only `scheduled → open` (not `draft → open`). UI previously showed “Apri” for both draft and scheduled; it now shows “Apri” / “Apri serata” only when event status is `scheduled`, so UI and backend are aligned.

- **Step 9: Event Close / Archive Flow** — **Status: Completed.** Lifecycle **scheduled → open → closed** is fully implemented. **Backend:** `event.service.ts` enforces allowed transitions (scheduled→open, open→closed); invalid transitions (e.g. scheduled→closed, closed→open) are rejected with `INVALID_TRANSITION`. One-open-per-tenant is enforced on open; active event resolver (`getActiveEventForTenant` / `findOpenByTenantId`) returns only events with `status = 'open'`, so after close the event is no longer “active”. **API:** POST `/api/events/[eventId]/transition` requires auth, tenant scope, and RBAC (owner/manager via `SERATA_OPERATIONAL_ROLES`); validates status and delegates to service; returns standard envelope. **UI:** Serate list shows draft/scheduled/open/closed/cancelled with distinct badges; “Apri” only for scheduled, “Chiudi” only for open; closed events remain visible as history with “Dettaglio” link and no open/close buttons. Detail page: “Apri serata” when scheduled, “Chiudi serata” when open; closed events show Panoramica only, no live operational actions. **Note:** Local DB schema recovery (e.g. `formats` table) was resolved separately via `pnpm run db:migrate:formats-recovery` and is not part of Step 9 logic.

- **Step 10: Post-close hardening** — **Status: Completed.** Ensures consistent event state checks and safe reservation reads after close. **Guards:** `requireOpenEvent(tenantId)` resolves the currently open event only (no open event → `NO_ACTIVE_EVENT`); `requireEventOpen(tenantId, eventId)` strictly validates explicit eventId (missing/wrong tenant → `EVENT_NOT_FOUND`, closed → `EVENT_CLOSED`, not open → `EVENT_NOT_OPEN`). **Reservation listing:** With `eventId` — read allowed for scheduled/open/closed; without `eventId` — preferred readable event (open > latest scheduled > latest closed) via `findPreferredReadableEventByTenantId`; no event → empty list (no `NO_ACTIVE_EVENT` on read). **API:** Live-context errors map to 409 (NO_ACTIVE_EVENT, EVENT_NOT_OPEN, EVENT_CLOSED) and 404 (EVENT_NOT_FOUND). This step stabilizes event lifecycle logic and cleanly separates mutation guards from read-safe fallbacks.

- **Step 11: Floor plan request + club capability gating** — **Status: Completed.** Floor plan requests and capability gating implemented: clubs request floor plan from Tavò admin; Tavoli page remains visible but locked until a floor plan exists; five-state UI (no request / pending / approved waiting layout / rejected / floor plan exists); only owner/manager can request; platform admin approves/rejects and creates the actual floor plan; at most one pending request per tenant; capability helper `canUseFloorplanFeatures(tenantId)`; reservation and live-table mutations gated when the club has no floor plan. Approval alone does not unlock Tavoli; the `floorplans` record is the source of truth.

- **Step 11.5: Requests-only mode** — **Status: Completed.** Separate `table_requests` domain for clubs without a floor plan for the event location: `table_requests` table (no `venueTableId`); per-location capability `canUseFloorplanFeaturesForLocation(tenantId, locationId)`; GET/POST/PATCH under `/api/club/[clubSlug]/table-requests`; owner/manager/cassa view all requests, PR view only own (`createdByUserId`); PR can create and update only customer-facing fields (guestName, peopleCount, requestedZone, notes, prName, expectedArrival); only owner/manager/cassa can update operational status, and only during an active event; Tavoli page shows requests-only list when the active event location has no floor plan.

- **Step 12A–12B: Admin floorplan layout domain** — **Status: DEPRECATED (removed 2026-04-30).** Originally a separate per-tenant editorial layout domain (`floorplan_layouts`, `floorplan_layout_tables`, JSON publish flow). Superseded by the operational floorplan binario A (`global_floorplan_layouts` + `floorplan-editor` UI + `admin-floorplan-assignment` materialization). All code, routes, repos, service, schema, and DB tables removed; see §6 deprecation block.

- **Step 13: Auth foundation completa + area Account 360° + redesign /app** — **Status: Completed (2026-05-08).** Sprint che chiude il cerchio sulle pagine `/registrati`, `/accedi` e introduce un'area Account self-service estesa.

- **Step 14: Redesign aree autenticate + nominazione moduli + regole serata** — **Status: Completed (2026-05-15).** Sprint trasversale che ridisegna tutte le aree autenticate (admin platform, Customer Area, Area Locale), riallinea il nominativo dei moduli (Ordini ex-Cambusa), aggiunge regole di business fondanti sugli eventi, introduce un pattern coerente per header / sidebar / modali / bottoni in tutta l'area autenticata.

  **14.A — Email transazionali, copertura completa flow affiliazione.** Nuova `sendAffiliationRequestReceivedEmail` in `src/lib/mailer.ts`: conferma "noreply" al richiedente subito dopo il submit del form `/app/affiliazione`. Mittente `SMTP_FROM` (default warm-dark fallback), subject `Richiesta di affiliazione ricevuta — Tavò`, body con riepilogo `clubName` + città/indirizzo. Collegata `sendAffiliationApprovalEmail` a `approveRequest` (era definita ma mai invocata): inviata fire-and-forget dopo notifica in-app. Helper centrale `resolveRecipient(to, subject)` applicato a TUTTE le funzioni mailer (verification, password reset, email-change, affiliation request/approval/rejection): in `NODE_ENV !== "production"`, se `EMAIL_DEV_OVERRIDE_TO` è settata, le mail vengono dirottate a quell'indirizzo (destinatario originale prefissato nel subject `[dev → email-reale]`). Risolve il blocco Resend "testing mode" (HTTP 550) durante lo sviluppo. Variabile documentata in `.env.example`, in production ignorata.

  **14.B — Area admin redesign Linear/Vercel-like.** Panoramica `/app/admin/page.tsx` server component `force-dynamic` con 4 KPI cards (richieste affiliazione PENDING, richieste piantina PENDING, club attivi, utenti finali esclusi platform_admins) e auto-refresh 30s via `AdminDashboardAutoRefresh` (visibility API: pausa in background, refresh al return). Rewrite `/app/admin/affiliations`: header `pageHead` + count pill amber, colonne `Locale | Città | Email | Data | Azioni`. Nuovo `AffiliationRow` con bottoni outline soft **Più info** (icon-only `IconInfo` come "i" tipografica) → modale dettagli (`clubName`, `city`, `address`, `instagram`, `contactPhone`, email mono, data, `noteFromUser`), **Approva** (amber), **Rifiuta** (danger). Modale con backdrop blur 4px, ESC + click backdrop, body scroll lock. Pagine `/app/admin/clubs` e `/app/admin/users` con query SQL reali (esclusi platform_admins via `WHERE NOT EXISTS`), componenti client con toolbar **Cerca** (search lente integrata) + **Ordina** (Più recente/Meno recente/A–Z) + count pill. `AdminNav` rifatto: 6 voci con icone SVG inline, bottone **Esci** in fondo via `sidebarFoot` con hover destructive. Pulizia residui blu (`.dashboardCard`, `.adminHeader`) a warm-dark.

  **14.C — Header globale `/app`: campanella notifiche unificata.** Nuovo `NotificationBell` (`src/app/app/NotificationBell.tsx`): icona campanella con dot amber quando ci sono unread, polling 30s con visibility API pause, dropdown 380px con 8 notifiche più recenti, bottone "Segna tutte come lette", footer link "Vedi tutte". Animazione fade+slide. Endpoint nuovi: `GET /api/me/notifications/unread-count` → `{count}`, `POST /api/me/notifications/mark-all-read` → `{updated}`. Repo `notifications.repo.ts` esteso con `countUnread` e `markAllRead`. `ShellAccountMenu` (dropdown avatar) snellito a 3 voci: `Customer Area` (condizionale) + `Profilo e impostazioni` + `Esci`. `AppHeader` ora monta `NotificationBell` + `ShellAccountMenu` in `.appHeaderRight`. Escluso da `/app/admin`, `/app/club`, `/app/personal` (shell dedicate ciascuna).

  **14.D — Customer Area `/app/personal`: shell verticale.** Nuovo `layout.tsx` server che monta `PersonalShell` (client). Pattern coerente con dashboard club: shell `height: 100vh` + `overflow: hidden`, body flex row con `overflow: hidden`, main unico elemento con `overflow: auto`. Header sticky con `backdrop-filter: blur(14px)` (logo Tavò + badge "Customer Area" + `NotificationBell` + `ShellAccountMenu`). Sidebar `display: flex; flex-direction: column; align-self: stretch` e `.sidebarInner` con `display: grid; grid-template-rows: 1fr auto` (nav prende lo spazio, Esci in fondo). `PersonalNav` 2 voci (Panoramica, Liste) + Esci. **Panoramica**: hero personalizzato + card "Liste" con count via `SELECT COUNT(DISTINCT pr_list_id) FROM pr_list_entries WHERE user_id = ?`. Banner CTA affiliazione condizionale. **Liste** (`/app/personal/liste`): server component `force-dynamic`, query con JOIN su `pr_lists JOIN events JOIN tenants`. Bottone "+ Unisciti ad una lista" sempre presente, empty state `"Non fai parte a nessuna lista"`. **Unisciti ad una lista** (`/app/personal/liste/unisciti`): `ClubSearchList` (client) con search nome/città, grid card discoteche affiliate (`type='club' AND status='active'`). **Dettaglio club** (`[clubSlug]`): liste PR pubbliche (`pl.visibility='PUBLIC'` + `e.visibility='PUBLIC'` + status valido + non scadute). `JoinListButton` → `POST /api/me/pr-list-entries` con `{prListId, pax}`. Endpoint nuovo: validazione lista PUBLIC + evento PUBLIC + non scaduto + anti-duplicato (409). Insert con `status='REQUESTED'`. Vetrina deprecata (redirect).

  **14.E — Area Locale `/app/club/[clubSlug]` redesign + calendario.** `ClubCollapsibleShell` riscritto seguendo il pattern personal: rimossi `ClubSpaceSwitcher`, `SearchBar`, toggle sidebar collassabile. Header allineato: logo Tavò + badge `Area locale — [nome]` + `NotificationBell` + `ClubAccountMenu`. Sidebar fissa con grid + Esci in fondo. **Dashboard** `/app/club/[clubSlug]/page.tsx` con 4 KPI reali (Serate aperte, Serate programmate `WHERE status='scheduled'`, Iscrizioni da approvare, Staff = `memberships WHERE revoked_at IS NULL AND role != 'customer'`). Auto-refresh 30s. **Calendario serate** `ClubCalendar.tsx`: vista mensile 7×6 lun-dom, navigazione mese + bottone "Oggi", chip eventi su giorni con **nome serata + format** (fallback "Nessun Format" italic se `format_id` null). Click giorno: 0 serate → no-op (button disabled), 1 → `router.push("/serate/[eventId]")`, 2+ → pannello sotto. Calendario `flex: 1` + `grid-auto-rows: 1fr` riempie tutto lo spazio verticale. Cell `min-height: 56px`, chip 12.5px bold + format 10.5px uppercase amber-muted. **Serate**: rimosso gradient blu `.tableFrame` (`rgba(20,24,38) → rgba(11,13,22)`) a `var(--bg-elev)` piatto. Badge `scheduled` sostituiti da palette amber. Empty: `Elenco vuoto → Nessuna serata`. **Tavoli**: header essenziale con sub-line dinamica. **Sedi**: titolo `Sedi e piantine → Sedi`, descrizione lunga rimossa, blocco "Richieste piantina" disabilitato (spostato in Piantine). **Piantine**: nuovo `PiantineHeader` con bottone "+ Richiedi piantina" che apre modale (form `locationId` + `noteFromUser` → `POST /api/club/[clubSlug]/floorplan-requests`). Voce "Richiesta piantina" rimossa da `ClubNav`. Pagina `/layout-request` ridotta a redirect.

  **14.F — Rinominazione modulo Cambusa → Ordini.** Decisione di prodotto: "Cambusa" risultava poco chiaro per gli operatori dei locali. Rinominato in **"Ordini"** in tutte le UI label visibili (ClubNav, `account/locali`, `(legal)/termini`, `prezzi`, `ServiziBook`, commenti `SerataLiveMap`/`SerataOrderComposerModal`/`OrdiniSerataReservations`, pagina `cambusa/ordini-serata/nuovo`). Sostituite 114 occorrenze "Cambusa" → "Ordini" in 7 file docs (`IMPLEMENTATION_ROADMAP.md`, `STYLE_TOKENS.md`, `TAVO_SYSTEM_SPEC.md`, `cambusa-fase0-vocabulary.md`, `Tavo_Roadmap_Master.md`, `Tavo_funzionamento_completo_a_z.md`, `cambusa-spec.md`). Lasciati invariati i path tecnici interni `/app/club/[slug]/cambusa/*`, namespace `src/lib/cambusa/*`, variabili `cambusaActive`/`IconCambusa`, nomi funzione `CambusaOrdiniSerataPage`, classi CSS `.demoCambusaHead`. Rinaming completo delle rotte rimandato a refactor dedicato (richiede redirect + link update massivi).

  **14.G — Regola business: 1 sola serata per club per giorno.** Vincolo hard in `createEvent` (`src/services/event.service.ts`): se esiste già un evento `scheduled` o `open` nello stesso giorno (fuso Europe/Rome) per quel club, creazione fallisce. Errore: `code: "EVENT_DAY_TAKEN"`, status HTTP **409 Conflict**. Eventi `draft` e `cancelled` NON considerati conflitti. Modulare: configurabile tramite `EVENT_RULES.oneEventPerDayPerTenant` in `src/lib/events/rules.ts`. Per allargare in futuro (aperitivo+serata, multi-day, after-party) basta cambiare il flag o spostarlo in DB per tenant. Day-key calcolata in fuso Europe/Rome via `dayKeyRome(iso)` → risolve correttamente il caso "evento alle 02:00 del 16 maggio locale" che in UTC sarebbe il 15.

  **14.H — Pattern UI condivisi.** `BackLink` (`src/app/app/BackLink.tsx`): bottone "Torna indietro" unificato per `/app/notifiche`, `/app/account/*`, `/app/personal/*`. Pill outline coerente (warm-dark surface + line border). Senza `href` → `<button>` con `router.back()` + fallback `/app`. Con `href` → `<Link>` verso URL fisso. **Stile bottoni standardizzato**: tutti i CTA nell'area autenticata seguono il pattern outline soft + accent (background tint 10%, border 35%, color amber 92%). Niente gradient amber pieni con box-shadow glow (vedi memoria `feedback_buttons_style.md`). **Centro notifiche** `/app/notifiche`: header alleggerito (rimossi badge "Inbox piattaforma" e "Tutti letti"). Toolbar Cerca (largo) + Stato (3 icon-only segments). Filtro data singolo (era range Dal/Al). Sfondo `.inbox` ora `var(--bg-elev)` warm-dark (era `linear-gradient(#14182a → #090c14)` blu). **Sidebar account** pattern Vercel-like: label + icona small inline, niente desc, hover tint sottile. Voci: Profilo · Sicurezza · **Notifiche** (link inbox `/app/notifiche`) · **Preferenze notifiche** (link settings `/app/account/notifiche`) · Locali e ruoli · Privacy e dati. Distinzione chiara tra "Notifiche" e "Preferenze notifiche".

  **14.I — Cleanup blu in area autenticata.** Rimossi gradient blu residui in `admin.module.css` (`.dashboardCard`, `.adminHeader`), `club.module.css` (`.clubToast` da `#1e2438 → #12151f` a `var(--bg-elev)`), `notifiche.module.css` (`.inbox`, `.inboxHeader`, `.filterBar`), `serate/SerateList.module.css` (`.tableFrame`, badge status, button info). Tutta l'area autenticata aderisce ora alla palette v2 warm-dark + amber.

  **14.J — Strumenti dev.** Nuovo `scripts/wipe-discoteche.ts`: cancellazione safe di tutti i tenant `type='club'` con discovery automatica delle FK (via `PRAGMA foreign_key_list`), transaction con `defer_foreign_keys = ON`, backup pre-esecuzione automatico, dry-run di default, `--confirm` per eseguire. Comando npm: `wipe:discoteche`.

  **14.K — Rifinitura pagina dettaglio serata `/app/club/[clubSlug]/serate/[eventId]`.**
  - Rimossi 2 paragrafi descrittivi statici ("Nessuna piantina attiva per la sede..." + "C'è una piantina attiva ma non è ancora configurata...") che il sistema risolveva via componenti già visivi.
  - `FloorplanCapabilityBanner` snellito: testi essenziali (1 riga per stato), bottone "Vai a Richiesta piantina" → **"Richiedi piantina"** con stile `pageCta` (outline soft amber), link aggiornato a `/app/club/[slug]/piantine` (la pagina `/layout-request` è ora un redirect).
  - Spacing `marginTop: var(--space-6)` aggiunto tra header serata e card piantina (era schiacciato sul titolo).
  - **Card prenotazione**: rimosso `transform: translateY(-1px)` al hover → la card resta ferma. Restano gli effetti su border-color e box-shadow per stati `RESERVED`/`SEATED`/`NEUTRAL`.
  - **Form Pagamento per pax** allineato in larghezza al form Modifica prenotazione: `maxWidth: "min(40rem, 100%)"` + `flex: "1 1 20rem"` (era `min(24rem, 100%)` + `1 1 22rem`). Modificato in `UnifiedVenueTableModal.tsx` (modifica/view) e `EventTavoliSection.tsx` (crea). I due form ora si dispongono 50/50 quando c'è spazio o si impilano verticalmente se la viewport è stretta.

  **14.L — Rifinitura UX/UI sezioni Area Locale (post-batch sessione).**
  - **Spacing globale ridotto**: `.dashHead` margin-bottom da `var(--space-6)` a `var(--space-4)`, `.sectionStack` margin-top da `var(--space-6)` a `var(--space-2)`. Distanza tra titolo pagina e prima sezione passa da ~48px a ~24px in tutte le pagine club.
  - **Pagina Tavoli `/app/club/[clubSlug]/tavoli`**: refactor `TavoliClient.tsx`. Header con bottone "+ Nuovo tavolo" toggle che apre form inline collassabile (progressive disclosure, era sezione separata "Aggiungi tavolo"). Tabella tavoli in card warm-dark con border + radius L, header colonne stile dashboard (muted, uppercase, font-size 12, letter-spacing). Empty state in `emptyBox` centrato con solo titolo "Nessun tavolo". Rimossi paragrafi descrittivi ("Elenco di tutti i tavoli del club...", "Crea un tavolo a livello club...") e pill ridondante "Tutti i tavoli". Bottone Crea da `btn primary` (gradient) → `pageCta` (outline soft). Bottone Elimina da `btn small` → `btnGhost` compatto.
  - **Pagina Sedi `/app/club/[clubSlug]/sedi`**: rimossa descrizione "Configura le zone di questa sede: compariranno nel campo Zona...". Tutti i bottoni della sezione Zone (Rinomina, Elimina, Aggiungi/Nuova zona, Salva, Annulla) e del form Nuova sede allineati al pattern Tavò: `pageCta` (outline amber soft) per primary, `btnGhost` per secondary. Form con `autoFocus` sull'input, errori in danger soft `#f8b4b4`, gap ridotto.
  - **Pagina Piantine `/app/club/[clubSlug]/piantine`**: `PiantineListClient.tsx` riscritto. Empty states snelliti (solo titolo, non più paragrafi 3-righe). Lista piantine in **grid card responsive** (minmax 320px, auto-fill) coerente con admin/customer: card con border + radius L, hover tinted amber, nome bold + meta su una riga (`Sede · vVersione · WxH`). Bottone "Vedi piantina" → **"Apri"** stile `pageCta`. Nuove classi CSS condivise `.emptyBox`, `.emptyTitle`, `.piantineList`, `.piantineCard`, `.piantineCardBody`, `.piantineCardName`, `.piantineCardMeta`.

  **14.M — Admin "Piantine" unificato + sidebar fissa + email richiesta piantina + editor Figma-style.**
  - **Email transazionali per richiesta piantina** (3 nuove funzioni in `src/lib/mailer.ts`):
    - `sendFloorplanRequestReceivedEmail`: conferma "noreply" al richiedente subito dopo il submit. Invocata in `floorplan-requests.service.ts → createRequestForTenant` fire-and-forget. Subject: "Richiesta piantina ricevuta — Tavò".
    - `sendFloorplanRequestApprovedEmail`: notifica approvazione. Invocata in `api/admin/floorplan-requests/[id]/route.ts PATCH` quando `status='APPROVED'`. Subject: "Piantina approvata — Tavò".
    - `sendFloorplanRequestRejectedEmail`: notifica rifiuto + `noteFromAdmin` opzionale. Invocata su `status='REJECTED'`. Subject: "Richiesta piantina — Tavò".
    - Tutte fire-and-forget, lookup email via `sqliteDb.prepare("SELECT email, display_name FROM users WHERE id = ?")` + nome tenant da `tenants`. Passano per `resolveRecipient` (dev override `EMAIL_DEV_OVERRIDE_TO`).
  - **Unificazione sezione admin "Piantine"** (`/app/admin/piantine`): le 2 voci sidebar "Richieste piantina" + "Assegnazioni layout" → un'unica voce **"Piantine"** con 3 tab orizzontali stile Vercel/Linear:
    - **Tab "Piantine create"** (default) — `FloorplanLibraryClient` con tabella stile dashboard + bottoni "Apri" (`btnGhost`) e "Elimina" (`btnReject`). Bottone top-right "+ Nuova piantina" linka a `floorplan-editor`. **Rename "Layout" → "Piantina"** in tutte le label UI visibili (alert, conferme, empty state) — i path tecnici (`layoutId`, API `global-floorplan-layouts`) restano invariati.
    - **Tab "Assegnazioni"** — `FloorplanAssignmentsClient` con selettori discoteca/sede/piantina compatti, bottoni "Assegna" (`btnApprove`) e "Rimuovi" (`btnGhost`). Rimossa descrizione "Assegnazione a sede" e mostro tenant ID UUID.
    - **Tab "Richieste"** — `FloorplanRequestsListClient` riscritto. Rimossa colonna "Sede" dalla tabella (mostrava ID location). Bottone "Esamina" → apre **modale** (era form inline sotto la tabella) con: dettagli richiesta + select esito (Approva/Rifiuta) + select piantina opzionale se approvazione + textarea note per il club. Bottone azione cambia colore in base all'esito (Approva = `btnApprove`, Rifiuta = `btnReject`). Stati richiesta mostrati in italiano (`In attesa` / `Approvata` / `Rifiutata`).
    - Stili nuovi: `.adminTabs` con underline accent attivo + `.adminTabPrimary` outline soft amber per il bottone "+ Nuova piantina".
    - Pagine vecchie `/floorplan-requests`, `/floorplan-assignments`, `/floorplan-library` ridotte a `redirect("/app/admin/piantine?tab=...")` per non rompere bookmark/link esterni. Aggiornati link interni in `admin/page.tsx` (KPI card "Richieste piantina") e nel `floorplan-editor` (bottoni Back).
  - **Sidebar admin ancorata** allo scroll: applicato stesso pattern di `/app/personal` e `/app/club`. `.adminShell` `height: 100vh; overflow: hidden`, `.adminBody` `overflow: hidden`, `.sidebar` `display: flex; flex-direction: column; align-self: stretch`, `.navList` `overflow-y: auto; min-height: 0` + scrollbar nascosta (`scrollbar-width: none` + `::-webkit-scrollbar { display: none }`). Solo il main scrolla.
  - **Floorplan editor Figma-style** (`/app/admin/floorplan-editor`):
    - **Page wrapper svuotato**: rimosso titolo "Editor layout globali" + paragrafo descrittivo "Crea layout riutilizzabili...". La pagina monta solo `FloorplanEditorClient`.
    - **Top bar Figma**: `back icon` (32×32) + input "Nome piantina" inline (transparent, focus border amber) + a destra badge "✓ Salvato" / errore + bottone **"Salva / Crea"** (`editorSaveBtn` outline soft amber). Stato `Draft`/`New Draft` rimosso (rumore).
    - **Canvas full-height**: il `FloorPlanTemplateEditor` riempie tutto lo spazio sotto la top bar (`flex: 1`), niente più riquadro 70vh stretto al centro. CSS `.editorRoot` con `margin: calc(-1 * var(--space-8))` per neutralizzare il padding del `.main` e ottenere full-bleed.
    - **Campi avanzati canvas W/H** spostati in `<details>` collapsibile fluttuante in basso a sinistra (raro uso, era nel form principale a 3 campi verticali).
    - **Inspector pulito**: rimosso titolo "Inspector" + sottotitolo "Properties panel contestuale", rimossa sezione "Layout" con `Canvas W/H` readonly (duplicato), rimosso badge "Background presente" / "Nessun background" (ridondante con i bottoni).
    - **Hint poligono** lungo "Invio o doppio click: chiudi • Esc: annulla • Alt+click edge: nuovo vertice" → pill compatta **"Poligono attivo"** con tooltip al hover (`title`).
    - **CSS rewrite completo** (`FloorPlanTemplateEditor.module.css`): rimossi TUTTI i blu pre-palette v2 (`#0b0f17`, `#0f1420`, `#121a28`, `#0d131f`, `#121927`). Sostituiti con `var(--bg)`, `var(--bg-elev)`, `var(--surface)`, `var(--line)`. Tool buttons trasparenti di default, hover amber 6%, attivo amber 12% (no più riquadri pieni). Workspace bar a 40px altezza (era ~50). Left toolbar 56px (era 64). Inspector con scrollbar custom 6px line. Empty state e floating hint con `backdrop-filter: blur(8px)` e `color-mix(var(--bg-elev) 92%, transparent)`.

  **14.N — Post-batch fix: floorplan request flow + viewer read-only + Ordini tabs + indicator (2026-05-15, fine sessione).**
  - **Bug fix flusso approvazione richiesta piantina** (`/api/admin/floorplan-requests/[id]/route.ts`): la colonna `floorplan_requests.assigned_template_id` ha una FK su `floorplan_templates.id` (binario legacy). Approvando con un `global_floorplan_layouts` id l'UPDATE falliva con FOREIGN KEY constraint (con `PRAGMA foreign_keys = ON`). Soluzione: tracciamento di `assignedKind = "layout" | "template" | null`; persisto `assigned_template_id` SOLO se è davvero un template legacy, altrimenti `NULL`. La fonte di verità per il "cosa è stato creato" resta `created_floorplan_id`.
  - **Atomicità approvazione**: l'intero blocco (INSERT `floorplans` + INSERT `floorplan_objects` + UPDATE `floorplan_requests`) ora avvolto in `sqliteDb.transaction(...)` con SQL raw. Se l'UPDATE finale fallisce → rollback completo → niente più orfane. Pre-fetch async (template/layout/location/parse documentJson/conversione oggetti) fuori dalla transazione. Email post-approvazione fire-and-forget invariata.
  - **Cleanup orphan floorplans**: nuovo `scripts/cleanup-orphan-floorplans.ts` (TypeScript + better-sqlite3). Definizione orfana: `floorplans` non referenziata da nessuna `floorplan_requests.created_floorplan_id`. Raggruppa per `(tenant_id, location_id, name)`, per ogni cluster con N>1 retry-residui tiene il più recente, cancella gli altri. Flag `--confirm` per eseguire (dry-run di default), `--relink` per legare la riga tenuta alla request APPROVED corrispondente. Backup automatico pre-esecuzione. Pattern allineato a `wipe-discoteche.ts`.
  - **Floorplan viewer read-only `/app/club/[clubSlug]/piantine/[id]`** — refactor `ClubFloorplanEditor.tsx`:
    - Rimosso paragrafo descrittivo "Piantina assegnata dal platform admin..." dalla page wrapper.
    - Rimosso hint floating "Ctrl + rotella per zoom".
    - Pulsante "← Torna alle piantine" sostituito con "← Indietro" stile `nav-link` testuale (era pill `.btn small`), allineato al pattern serate.
    - Spacing tra titolo piantina e canvas portato a `var(--space-6)` (era 0, canvas attaccato).
    - **Strumento lente con Z tenuto premuto** (Photoshop/Figma-style, stesso pattern dell'editor admin): `keydown` Z → `readZoomToolActive = true`, cursor `zoom-in`; drag orizzontale = scrubby zoom (`deltaX * 0.005 → scale`), ancorato al world point sotto il cursore iniziale (resta fermo durante lo zoom); `keyup` Z → reset. Ignora se focus su input/textarea/contenteditable.
    - **Zoom controls riprogettati come pill segmentata** stile editor: `−` | `xx%` o `Adatta` (clickable per reset a fit) | `+`. Border 1px line, blur 12px, ombra, height 32px uniforme. Posizionata top-right del canvas.
    - Senza Z e con zoom > 1: drag classico per pan (cursor `grab`/`grabbing`).
  - **Pagina Ordini con tab orizzontali (area locale)** — pattern allineato all'admin Piantine:
    - Nuove classi `.clubTabs`, `.clubTab`, `.clubTabActive`, `.clubTabContent` in `src/app/app/club/club.module.css`.
    - `cambusa/ordini-serata/page.tsx` e `cambusa/storico-ordini/page.tsx` mostrano entrambe il titolo `<h1>Ordini</h1>` + `<OrdiniTabsNav>` (tab "Ordini serata" / "Storico ordini") con tab attivo determinato dalla route.
    - **Sidebar club**: la voce "Ordini" non è più espandibile con submenu. Singolo link che punta a `ordini-serata` (default). `ClubNav.tsx` semplificato (rimossi `cambusaExpanded`, `NavChevron`, `useEffect`).
  - **Tab indicator amber via pseudo-elemento** (sia admin sia club): la `border-bottom: var(--accent)` sul tab attivo non era visibile in alcuni casi (sospetto cascade/overflow clip su `.adminTabs { overflow-x: auto }`). Soluzione bulletproof: `.adminTab::after` / `.clubTab::after` block assoluto `bottom: -1px`, `height: 2px`, `background: transparent` di base → `var(--accent)` su classe active. Niente più dipendenza da border-bottom. **Admin tabs nav** estratta in `PiantineTabsNav.tsx` client component che usa `useSearchParams()` per reattività istantanea al click dei `<Link>` (il render server-side del page con `searchParams` non sempre rerendera, lasciando l'underline stale).
  - **«Crea ordine» nascosto a serata chiusa** (era visible disabled con toast). Tre file:
    - `EventTavoliSection.tsx`: condizione `r.operationalMatter === "ACTIVE" && serataIsOpen`.
    - `UnifiedVenueTableModal.tsx`: aggiunto `props.serataIsOpen` al check render.
    - `OrdiniSerataReservations.tsx`: `canOrder = r.operationalMatter === "ACTIVE" && serataIsOpen`.
    - Rimosso import e logica `showSerataClosedOrderToast` dove non più usata.
  - **Admin Assegnazioni piantine** (`/app/admin/piantine?tab=assegnazioni`) — `FloorplanAssignmentsClient.tsx` + `admin-floorplan-assignment.service.ts`:
    - Nuovo `AssignmentStatus = "assigned" | "legacy" | "not_assigned"`. **Legacy** = floorplan creato via flusso richiesta approvata (senza `floorplan_assignments` row corrispondente). `listLocationsForClub` ora carica anche `floorplans` per detectarle e popola `floorplanByLocation` map (senza filtro `isActive`, perché lato club l'eventuale `is_active=0` residuo va comunque rimosso).
    - **Tabella "Piantine assegnate"** sopra il form di assegnazione: mostra tutte le sedi del club con piantina (sia assigned sia legacy), badge amber `LEGACY` con tooltip per le legacy, bottone `Rimuovi` per riga.
    - **Regola business: una sede = una piantina**. Bottone `Assegna` è `disabled` se la sede selezionata ha già una piantina (assigned o legacy), con `title` esplicativo. Backend protetto in modo difensivo: `requestAssign` blocca con messaggio rosso se forzato.
    - **Modale di conferma custom** (sostituisce `window.confirm` che non permette di rinominare bottoni). `pendingConfirm` state con `{ title, message, confirmLabel, tone: "primary"|"danger", onConfirm }`. Usa le classi `.modalBackdrop` / `.modal` / `.modalHead` / `.modalBody` / `.modalFoot` esistenti. ESC + click backdrop + X chiudono. `autoFocus` sul bottone primario. Per la rimozione: label `Rimuovi` (red, `.btnReject`), conferma "Rimuovere «X» da «Y»? L'azione è definitiva.".
    - **Cleanup completo `unassignLayoutFromLocation`**: dopo `unassignAndRemoveSnapshot` standard, esegue `sqliteDb.transaction` che per ogni `floorplans` (anche `is_active=0`) della sede: 1) sgancia `venue_tables.floorplan_id` e `floorplan_object_id` → NULL; 2) **nullifica `floorplan_requests.created_floorplan_id`** (FK verso `floorplans.id`, era la causa del `FOREIGN KEY constraint failed` sul DELETE); 3) DELETE `floorplan_objects`; 4) DELETE `floorplans`. Atomic, no residui.
  - **Listing piantine lato club** (`/api/club/[clubSlug]/floorplans/route.ts`): aggiunto filtro `fp.isActive` (mostra solo piantine attive). Le `is_active=0` (residuo unassign passati) non appaiono più al club. Semantica corretta: `is_active=0` = "soft-deleted".
  - **File toccati (high level)**: `src/app/api/admin/floorplan-requests/[id]/route.ts`, `src/services/admin-floorplan-assignment.service.ts`, `src/app/app/admin/floorplan-assignments/FloorplanAssignmentsClient.tsx`, `src/app/app/admin/piantine/{page.tsx,PiantineTabsNav.tsx}`, `src/app/app/admin/admin.module.css`, `src/app/app/club/{ClubNav.tsx,club.module.css}`, `src/app/app/club/[clubSlug]/piantine/[floorplanId]/page.tsx`, `src/app/app/club/[clubSlug]/piantine/PiantineListClient.tsx`, `src/app/app/club/[clubSlug]/cambusa/ordini-serata/{page.tsx,OrdiniSerataReservations.tsx}`, `src/app/app/club/[clubSlug]/cambusa/storico-ordini/page.tsx`, `src/app/app/club/[clubSlug]/serate/[eventId]/EventTavoliSection.tsx`, `src/components/floor-plan/{ClubFloorplanEditor.tsx,UnifiedVenueTableModal.tsx}`, `src/app/api/club/[clubSlug]/floorplans/route.ts`, `scripts/cleanup-orphan-floorplans.ts`.

  **13.1 — Schema DB e migration.** Migration `0040_oauth_and_password_reset.sql` introduce 3 tabelle nuove: `oauth_accounts` (link tra `users` e provider OAuth, unique `(provider, provider_account_id)`), `oauth_states` (state CSRF + PKCE code_verifier monouso, durata 10 min) e `password_reset_tokens` (token monouso, durata 1h, hash SHA-256). Migration `0041_marketing_opt_in.sql` aggiunge `users.marketing_opt_in_at` (timestamp consenso) e `pending_users.marketing_opt_in` (booleano propagato al user dopo verify email).

  **13.2 — OAuth (Google / Apple / Microsoft).** Helper unificato in `src/lib/oauth/providers.ts` con flusso OpenID Connect + PKCE S256 per Google e Microsoft; Apple usa `response_mode=form_post` con `client_secret` JWT firmato ES256 generato al volo via `jose.importPKCS8`. Coppia di route dinamiche `src/app/api/auth/oauth/[provider]/{start,callback}/route.ts` gestisce sia GET (Google/MS) che POST (Apple form_post). Service `auth.service.ts → oauthLogin` con politica di **auto-link su email verificata**: 1) se l'account OAuth (provider, sub) esiste già → login utente collegato; 2) se non esiste → cerca user per email — se verificata e `emailVerified` del provider = true → linka, altrimenti rifiuta; 3) se l'utente non esiste → crea nuovo user con `password_hash = "oauth-only:noop"` (placeholder non matchabile da bcrypt) e `email_verified_at = now`. 2FA TOTP rispettata anche su flusso OAuth (challenge separato). Setup credenziali documentato in `docs/AUTH_SETUP.md`.

  **13.3 — Password reset.** Pagine `/password/dimenticata` e `/password/reset?token=...` sotto group `(auth)`. Endpoint `/api/auth/password/{forgot,reset}/route.ts`. Anti-enumeration: forgot ritorna sempre 200 anche se l'email non esiste. Reset valido 1h, monouso, dopo conferma invalida tutti gli altri token reset dell'utente e resetta lockout. Per utenti OAuth-only (placeholder password) il reset marca anche l'email come verificata. Endpoint autenticato `/api/auth/password/change` per cambio password con verifica della corrente.

  **13.4 — Marketing opt-in GDPR-compliant.** Checkbox separato e non pre-flaggato in `/registrati`. Backend persiste in `pending_users.marketing_opt_in` e propaga ad `users.marketing_opt_in_at` al verify email. Endpoint admin/self-service per toggle pianificato in iterazione successiva quando integri provider mailing list (Brevo/Resend Audience).

  **13.5 — Ricordami + sicurezza password.** Login accetta `rememberMe`: cookie + JWT exp passano da 7gg (default) a 30gg. Per utenti con 2FA il flag è ignorato (sessione 7gg sempre) — limitazione documentata, richiede campo dedicato sul `auth_challenges` per essere superata. Componente `PasswordInput` esteso con indicatore forza password (4 livelli, calcolo client-side basato su lunghezza + classi caratteri), Caps Lock warning durante focus, toggle occhio con pupilla che segue il cursore in modo fluido (rAF + lerp).

  **13.6 — Area /app/account 360°.** Layout con sidebar fissa a sinistra (collapsa in tab orizzontali su mobile) + content a destra. 6 sezioni:
  - `/app/account` (Profilo): summary con avatar amber, badge stati (email verificata, 2FA attiva), form modifica nome + telefono, email read-only.
  - `/app/account/sicurezza`: cambio password autenticato, 2FA setup/disable, lista provider OAuth collegati con link/unlink (guard "ultimo metodo di accesso" per utenti OAuth-only).
  - `/app/account/notifiche`: toggle email/push per 5 categorie (sicurezza, attività locali, prenotazioni, aggiornamenti prodotto, marketing). Persist localStorage (backend definitivo arriva col sistema notifiche).
  - `/app/account/aspetto`: densità interfaccia (porta `/impostazioni/aspetto` in area authenticated con UI ricoerente).
  - `/app/account/locali`: lista memberships con ruolo, link diretto a `/app/club/[slug]`, CTA nuova affiliazione.
  - `/app/account/privacy`: export dati GDPR (`/api/me/export` ritorna JSON con profilo + memberships + oauth_accounts), danger zone soft-delete account (`/api/me/delete` setta `users.disabled_at`).

  **13.7 — Pagine legali.** `/termini` e `/privacy` (group `(legal)`) con scaffold DRAFT GDPR-friendly in italiano. Da revisionare da legale prima della pubblicazione produzione. Tipografia coerente con design v2.

  **13.8 — Redesign /app split fullscreen.** `/app/page.tsx` riscritta come 2 aree fullscreen (Customer Area sinistra | Locale destra) con animazione hover via `:has()` (flex-basis 56/44, glow amber, icona scale + rotation, CTA arrow shift). Su mobile stack verticale. Pattern HTML "cover link" perché `<Link>` dentro `<Link>` non è HTML valido.

  **13.9 — Restyle navbar /app.** `AppHeader` con branding Tavò a sinistra (logo + wordmark) + space switcher come pill ghost Linear/Vercel; `ShellAccountMenu` con avatar circolare amber con iniziali del nome + chevron; dropdown account con header (avatar grande + nome + email) e 5 voci collegate alle nuove sezioni `/app/account/*` + logout in stile danger.

  **13.10 — SMTP e setup.** `src/lib/mailer.ts` esteso con `sendPasswordResetEmail`. `.env.example` esteso con vars OAuth (3 provider) + SMTP completo + `NEXT_PUBLIC_APP_URL`. `docs/AUTH_SETUP.md` riscritto con quick checklist + guide passo-passo per Google Cloud Console / Microsoft Azure AD / Apple Developer Program.

  **Stato setup operativo (8 mag 2026):** Google OAuth attivo end-to-end (Client OAuth in progetto "TavoAuth", Test users configurati, flusso login verificato). SMTP Resend attivo (sandbox, invia solo al proprio account fino a verifica dominio). Microsoft OAuth rimandato (subscription Azure bloccata lato Omar). Apple OAuth rimandato a quando il dominio prod `tavo.app` sarà attivo (Apple non accetta `localhost` né `http://`). Pagine `/termini` e `/privacy` DRAFT in attesa di revisione legale.

  **File toccati (high level):** `src/db/schema.ts`, `src/services/auth.service.ts`, `src/lib/auth.ts`, `src/lib/oauth/{providers,pkce}.ts`, `src/lib/mailer.ts`, `src/repos/{users,userTenants,pendingUsers,oauthAccounts,oauthStates,passwordResetTokens}.repo.ts`, `src/app/(auth)/**`, `src/app/(legal)/**`, `src/app/app/account/**`, `src/app/app/{AppHeader,AppSpaceSwitcher,ShellAccountMenu,layout,page}.tsx`, `src/app/app/app.module.css`, `src/app/api/auth/oauth/[provider]/**`, `src/app/api/auth/password/{change,forgot,reset}/route.ts`, `src/app/api/me/{profile,oauth-accounts/**,export,delete}/route.ts`, `drizzle/0040*.sql`, `drizzle/0041*.sql`, `docs/AUTH_SETUP.md`, `.env.example`. Migrazioni applicate e typecheck pulito (`npm run typecheck:scoped` passing).

### Canonical club routing (current behaviour)

- **Canonical routes:** `/app/club/[clubSlug]` (dashboard), `/app/club/[clubSlug]/serate` (event list), `/app/club/[clubSlug]/serate/[eventId]` (event detail), `/app/club/[clubSlug]/layout-request`. Context from URL; layout resolves tenant by slug and enforces membership; only `type === "club"` allowed.
- **Club shell:** Header + ClubNav + main under `[clubSlug]/layout.tsx`; ClubNav uses `useParams().clubSlug` for in-club links.

### Backward-compatible redirects in place

- **`/app/club`** — One club membership → `/app/club/{clubSlug}`; otherwise → `/app`. Only club tenants counted.
- **`/app/club/layout-request`** — One club → `/app/club/{clubSlug}/layout-request`; otherwise → `/app`. No duplicate content; canonical under slug route.

- **UX/UI Restyle — palette v2 + dashboard Linear/Vercel** — **Status: Completed (2026-05-07).** Ridefinizione del design system attorno al colore del logo. **Palette:** dal blu-nero `#0a0b10` + ocra antico `#d4af37` → warm-dark `#0b0a08` + amber logo `#f5b921` (più `--accent-2 #ffc73d`, `--accent-deep #d49b0a`, `--accent-ink #2a1a02`). Backgrounds warm: `--bg-elev #131210`, `--surface #1a1814`, `--surface-2 #221f18`. Border `--line #2c281f`/`--line-strong #3d3729`. Text: `--text #f5f1e8`, `--muted #a39b89`, `--subtle #6f6856`. Semantic completo (`--success/warning/danger/info` + `*-bg`). **Token gap risolti:** `--danger`, `--danger-bg`, `--space-5`, `.stack-md`, `.h3`, `.h4`, `.eyebrow`, `.card-body`, `.pill-*`. **Dashboard shell** (`ClubCollapsibleShell.tsx` + `ClubNav.tsx`): icone in sidebar, sezioni "Operativo"/"Struttura", placeholder `presto` per Magazzino e Analytics, search globale `⌘K` (`SearchBar.tsx` placeholder + shortcut), tipografia Linear-density. **Densità adattiva** (nuovo): toggle a `/impostazioni/aspetto` che imposta `data-density="comoda"|"compact"` su `<html>` con persistenza `localStorage` (`tavo-density`). Boot script `DensityScript.tsx` applica la preferenza prima del paint per evitare FOUC. Le variabili `--density-*` vengono consumate da nav, label, righe tabella. **Mobile:** `apps/mobile/src/theme/{colors,spacing,typography}.ts` allineati 1:1 al web; `Screen.tsx` gradient warm-dark; `_layout.tsx` header/content colors aggiornati. **Files toccati:** `src/app/globals.css`, `src/app/components/DensityScript.tsx`, `src/app/impostazioni/aspetto/page.tsx`, `src/app/app/club/{ClubCollapsibleShell,ClubNav,SearchBar,NavIcons,club.module.css}`, `apps/mobile/src/theme/*.ts`, `apps/mobile/src/components/Screen.tsx`, `apps/mobile/app/_layout.tsx`, `docs/STYLE_TOKENS.md`. **Scope:** area autenticata + landing pubblica (`src/app/page.tsx` + `home.module.css`).

**Home riscritta da zero (2026-05-07, iter 2).** Architettura informativa pensata per "show, don't tell" sul modello Vercel/Linear marketing.

**Iter 1 — testo + struttura** (mattina): hero product-page, sezioni "Il problema" (pain→fix), "Cosa fa" (6 module cards con `presto` su Magazzino/Analytics), Come funziona (3 step), Per chi è (3 personas), Sotto il cofano (4 tech cards: tenant, RBAC, 2FA, concorrenza), Dove gira (4 platform chip), FAQ, CTA finale, footer.

**Iter 2 — interactive demo + Vercel-style CTA** (pomeriggio): (a) sostituiti CTA hero/finali/topbar con stile **Vercel** — primary white pieno (`var(--text)` su `var(--bg)`, weight 500, padding compatto), secondary transparent + border sottile, niente più gradient amber gigante; introdotte classi `.btn-cta` / `.btn-cta-primary` in `globals.css`. `nav-btn` ridisegnato bianco compatto. (b) Aggiunto componente client `src/app/components/HomeDashboardDemo.tsx` — finestra browser-style (titlebar con 3 dot, URL `tavò.app/club/sirio/serate/sabato-16-05`, badge "Demo") subito sotto l'hero. Sidebar Tavò mockup (Eventi/Tavoli/Ordini cliccabili, Magazzino/Analytics disabled `presto`). Tabs interattivi: Tavoli (5 righe cliccabili che ciclano stato `libero → attesa → aperto → servito` con pill colorate), Eventi (3 righe statiche con pill stato lifecycle), Ordini (lista ordini con CTA "Segna consegnato" e "+ Nuovo ordine"). KPI strip che si aggiorna live in funzione delle azioni. Toggle "Apri/Chiudi serata" in topbar. **Tutto fittizio** in `useState` locale: zero auth, zero API, zero persistence. (c) **FAQ rimossa** completamente dal page.tsx + link FAQ rimosso dal nav e footer. Aggiunto link "Sicurezza" nel nav (anchor `#sotto-il-cofano`).

**File:** `src/app/page.tsx` (455 righe), `src/app/components/HomeDashboardDemo.tsx` (344 righe, client component), `src/app/home.module.css` (1130 righe, esteso con stili demo window/sidebar/topbar/kpi/table), `src/app/globals.css` (505 righe, restaurato dopo troncamento del linter, con btn-cta + nav-btn ridisegnato bianco).

Link e route esistenti preservati al 100% (`/`, `/accedi`, `/registrati`, `/discoteche`, `#come-funziona`); aggiunti anchor interni `#cosa-fa` e `#sotto-il-cofano`. Demo è completamente offline-first: l'utente può "guidare" Tavò nella landing senza accedere. `/discoteche` eredita solo la palette via cascade.

### Next recommended step

- **Step 11** and **Step 11.5** are complete. **Step 12A/12B/12C are deprecated** (see §6 deprecation block) and the corresponding code/tables (`floorplan_layouts`, `floorplan_layout_tables`, `floorplan-layouts.service`, `floorplan-layouts.repo`, `floorplan-layout-tables.repo`, `floorplan-layout-schema`, `/api/admin/floorplans/[layoutId]*`, `/app/admin/floorplans/*`, `/api/club/[clubSlug]/floorplan` singolare) have been removed. The operational floorplan domain is the **binario A**: `global_floorplan_layouts` + `floorplan-editor` UI under `/app/admin/floorplan-editor` + `admin-floorplan-assignment.service` + runtime `floorplans` / `floorplan_objects` / `venue_tables`. **Next:** PR one-list-per-event (Step 9 in §5) and editorial→operational bridge alignment.

### Step 15 — Ordini: modello dati + ciclo di vita ordini + MVP Magazzino (in corso, 2026-05-17)

**Stato modulo Ordini (ex-Cambusa): ~30%.** Esiste lo schema minimale `event_orders` (solo BOZZA), creazione bozza idempotente da Cambusa/Serata, framework permessi e UI shell con tab `ordini-serata` / `storico-ordini`. Manca tutto il dominio reale: stati post-BOZZA, righe ordine, audit, storico funzionante.

**Stato modulo Magazzino: 0%.** Lo Step 15 lo porta a ~25% includendo il **MVP necessario a Ordini**: zone per (tenant, location), stock per (zona, prodotto) con modello doppio, CRUD admin minimale. Restano fuori: bolla OCR, trasferimenti tra zone, storico movimenti, alert soglia, reportistica.

**Decisioni di design fissate con il founder (2026-05-17), allineate in `cambusa-spec.md` → "Amendment 2026-05-17 — Decisioni operative vincolanti":**

A. **Stati confermati**: `BOZZA → INVIATO → LETTO → TERMINATO` + `ANNULLATO`. Niente `IN_PREPARAZIONE`/`PRONTO`.

B. **Concorrenza con optimistic concurrency** via campo `version int default 1` su `event_orders`. **Cancellato** il modello lock-prenotazione-TTL-120s della spec 1.0: nessun lock pessimistico, nessuna sessione di editing, nessuna riacquisizione. Mutazione → `UPDATE … WHERE id=? AND version=?`; 0 righe → 409 Conflict. Mutazioni sulle righe (`event_order_items`) incrementano `version` dell’ordine padre.

C. **BOZZA senza scadenza per inattività**. Cancellato il capitolo "Gestione BOZZA (scadenza, lock, cleanup)" della spec 1.0. Pulizia solo a chiusura serata.

D. **Niente edit post-INVIATO**, anche cambusiere. Aggiunte successive → nuovo ordine sulla stessa `reservation_id`. La UI deve raggruppare per prenotazione.

E. **Nuova tabella `products`** per tenant (id, tenant_id, name, category text libero, `default_price_cents` integer, `active` 0/1 per soft archive, `sort_order`, created_at, updated_at). Prezzi in centesimi. IVA inclusa, non modellata. Sostituisce il "Menu esistente" citato nella spec 1.0, che nel DB non esiste.

F. **Nuova tabella `event_order_items`** (righe): id, order_id FK, product_id FK, `name_snapshot`, `unit_price_cents_snapshot`, quantity ≥ 1, notes nullable, created_at. **Snapshot all’aggiunta della riga**, non all’invio dell’ordine.

G. **Modifiche a `event_orders`**: aggiungere `version`, `total_cents` (denormalizzato), `status_changed_at`, `status_changed_by_user_id` FK users, `cancelled_reason` nullable, **`zone_id` FK → `magazzino_zones`** (immutabile dopo creazione); CHECK su `status` esteso ai 5 valori.

H. **Integrazione Magazzino**: i prodotti di un ordine vengono erogati da **una zona di magazzino**, scelta dal cameriere all'apertura BOZZA. Flow: prenotazione → scelta zona (tra quelle abilitate `active_for_orders=1`) → vista prodotti con stock real-time → quantità → conferma → stock della zona scala.

I. **Nuova tabella `magazzino_zones`**: id, tenant_id FK, location_id FK → `locations`, name, `active_for_orders` 0/1 (flag globale, toggle owner), sort_order, created_at, updated_at. UNIQUE(tenant_id, location_id, name).

J. **Nuova tabella `magazzino_stock` con modello doppio**: id, tenant_id, zone_id FK, product_id FK, `quantity` (stock fisico), `qty_reserved` (impegnato in INVIATO/LETTO), `default_quantity` nullable (default al primo inserimento prodotto-in-zona), updated_at. UNIQUE(zone_id, product_id). **Disponibile = quantity − qty_reserved**.

K. **Semantica scalo stock (vincolante, transazione atomica)**:
- `BOZZA → INVIATO`: per ogni riga `UPDATE magazzino_stock SET qty_reserved = qty_reserved + N WHERE zone_id = ordine.zone_id AND product_id = item.product_id AND (quantity - qty_reserved) >= N`. Zero righe per anche solo una riga → **blocco hard** `STOCK_INSUFFICIENT` con dettaglio, rollback completo.
- `INVIATO/LETTO → TERMINATO`: per ogni riga `UPDATE … SET quantity = quantity - N, qty_reserved = qty_reserved - N`. Consumo fisico qui.
- `INVIATO/LETTO → ANNULLATO`: per ogni riga `UPDATE … SET qty_reserved = qty_reserved - N` (ripristino).
- BOZZA: nessun effetto stock.

**Scope concreto Step 15 (in ordine di esecuzione):**

1. Migration drizzle (`0043_orders_full_model.sql`): crea `products`, `warehouse_zones`, `warehouse_stock`, `event_order_items`; ALTER `event_orders` (6 colonne nuove incluso `zone_id`). Status enum esteso a TS-only (no CHECK SQL su `event_orders.status`). ✅ Completato 2026-05-17.
2. Repo + service per `products` (CRUD + soft archive). Pagina **`/app/club/[clubSlug]/magazzino/catalogo`** (tab del modulo Magazzino). ✅ Completato 2026-05-17. File: `src/lib/products/categories.ts`, `src/repos/products.repo.ts`, `src/services/products.service.ts`, 4 route API sotto `src/app/api/club/[clubSlug]/products/`, struttura pagine `src/app/app/club/[clubSlug]/magazzino/{page,catalogo,zone,stock}/`, `MagazzinoTabsNav`, `CatalogoProdottiClient`. Voce sidebar Magazzino attivata in `ClubNav.tsx` (rimosso badge `presto`). CSS aggiunto in fondo a `club.module.css` (pattern outline soft amber). Fix successivi 2026-05-17: font bottoni allineato a `ctaPrimary` di SerateList (12px/600/letter-spacing 0.02em), toggle "Mostra archiviati" come pill stilato, underline amber tab via `::after { bottom:0; z-index:2 }` (fix overflow-y implicit hidden), input/select del modale stilati con `.modalFieldInput`/`.modalFieldSelect`, spinner type=number rimosso.

2-bis. **Estensione modello Magazzino — magazzino centrale buffer + campi catalogo estesi (2026-05-17 v2)**. Migration `0044_main_warehouse_and_product_fields.sql`: ALTER `products` ADD `description`, `volume_label`, `notes`, `image_url`; ALTER `warehouse_zones` ADD `is_main_warehouse` + partial UNIQUE index `(tenant_id) WHERE is_main_warehouse=1`. Estendere Catalogo UI con form per i nuovi campi + upload foto (`POST /api/club/[clubSlug]/products/[productId]/image`, storage filesystem locale `public/uploads/products/<uuid>.<ext>`, validazione MIME + max 2MB). Drill-down per zona: click su prodotto nel Catalogo → vista breakdown quantità per zona + quantità in magazzino centrale.

**Refinement 2026-05-17 (post-prima implementazione):** rimossa creazione prodotti dal Catalogo (decisione 20 in memoria). Catalogo è ora SOLO R/U/D — i prodotti nascono nel flusso "Nuovo carico" dello Stock (sub-step 4), insieme alla quantità del carico stesso. Il modale create esistente viene riutilizzato in Stock come sotto-form "Crea prodotto inline". Empty state Catalogo mostra hint: "I prodotti nascono caricando una bolla in Stock".

3. **Zone — CRUD + dettaglio + smistamento dal magazzino centrale (RIDEFINITO 2026-05-17 v2)**. Repo + service per `warehouse_zones` (CRUD zone fisiche per location, toggle `active_for_orders`). Auto-creazione zona `is_main_warehouse=1` al primo accesso al modulo (`ensureMainWarehouse(tenantId)` idempotente). Pagina **`/app/club/[clubSlug]/magazzino/zone`**: lista zone fisiche del club + "+ Nuova zona". Click su zona → dettaglio: tabella prodotti presenti con `quantity` / `qty_reserved` / `default_quantity` per (zona, prodotto). Da qui: "+ Aggiungi prodotto a questa zona dal magazzino" (trasferimento atomico da zona main_warehouse a zona target) e modifica `default_quantity` per (zona, prodotto). NIENTE azioni di add da Stock.

4. **Stock — lista carichi/bolle (RIDEFINITO 2026-05-17 v2)**. Pagina **`/app/club/[clubSlug]/magazzino/stock`**: lista bolle/carichi (storico). "+ Nuovo carico manuale" → form con righe prodotto + quantità → in transazione: aggiorna stock zona `is_main_warehouse=1` (incremento `quantity`). Niente smistamento qui (avviene in Zone). OCR rimandato a sub-step successivo dedicato (parser bolla automatico). ✅ **Completato 2026-05-17**. File: migration `0045_stock_loads.sql` (tabelle `stock_loads` + `stock_load_items`), `src/repos/stock-loads.repo.ts`, `src/services/stock-loads.service.ts`, API `GET/POST /api/club/[clubSlug]/stock-loads` e `PATCH/DELETE /api/club/[clubSlug]/stock-loads/[loadId]`, pagina `magazzino/stock/page.tsx` + `StockListClient.tsx`. CSS aggiunto: `.searchInput`, `.dateInput`, `.btnLg`, `.loadItemsCell`, `.stockLinesSection`, `.stockLineRow`, `.stockNewProductCard`, `.modalLg`.

**Refinement 2026-05-17 — Modifica/Elimina carico (sub-step 4-quater):**
- **Modifica carico:** SOLO metadati (fornitore, n. bolla, note). Righe (prodotti + quantità) immutabili dopo creazione. Per correggere, fare nuovo carico correttivo.
- **Elimina carico:** consentito SOLO se la merce caricata è ancora interamente nel magazzino centrale. Pre-check per ogni prodotto del carico: `warehouse_stock.quantity >= riga.quantity` E `qty_reserved == 0`. Se anche una unità è stata smistata o impegnata in ordini → 409 `LOAD_NOT_REVERSIBLE` con messaggio specifico (es. "di 'Greygoose 0.7L' sono già stati consumati 4 unità"). Altrimenti: transazione sync, decremento centrale + DELETE testata (cascade su righe).
- **Crea prodotto inline:** dentro il modale "Nuovo carico", dropdown prodotto con opzione "+ Crea nuovo prodotto…" che apre sub-card (Nome/Categoria/Litraggio/Prezzo). In transazione singola: INSERT product + load_item + UPSERT warehouse_stock. Niente foto inline (la foto si aggiunge dopo dal Catalogo).
- **UI filtri Stock:** input ricerca (fornitore/bolla/autore) + input data singola (filtra il giorno esatto). Tabella mostra Data / Fornitore / N. bolla / **Prodotti** (lista compatta nomi separati da `·`, ellipsis + tooltip con lista completa) / Qt. totale / Caricato da / Azioni.
- **Bottone "+ Nuovo carico":** modifier CSS `.btnLg` (padding orizzontale 18px + min-width 150px) per dare presenza al CTA principale senza alterare `.btnPrimary` standard.

**Lezione architetturale (2026-05-17):** better-sqlite3 (driver SQLite di Tavò) richiede **transactions SINCRONE**. `db.transaction(async (tx) => ...)` di Drizzle fallisce a runtime con "Transaction function cannot return a promise". Pattern corretto in tutto il codebase: `sqliteDb.transaction(() => { sqliteDb.prepare(SQL).run/.get/.all })` con raw SQL prepared statements. Pre-checks fuori transazione possono usare Drizzle async; mutazioni dentro = sync raw SQL. Applicato a: `stock-loads.service.createLoad/deleteLoad`, `warehouse-stock.repo.transferStock/addStockToZone`.

### Step 15-bis — Tassonomie Magazzino (Categorie + Litraggi da DB) + Prezzo via Menù futuro (2026-05-17, completato)

**Migration `0046_product_categories_and_volumes.sql`:**
- Tabelle `product_categories` e `product_volumes` per tenant: id, name/label, sort_order, active 0/1, timestamps; UNIQUE (tenant_id, name|label).
- **Backfill automatico al migrate:** per ogni tenant esistente create le 7 categorie hard-coded (bottiglie/shot/birre/cocktail/analcolici/ingressi/extra). Per i litraggi: backfill di tutti i `volume_label` distinct già presenti nei prodotti del tenant.

**Backend (Fase 1):**
- Repo: `src/repos/product-categories.repo.ts`, `src/repos/product-volumes.repo.ts` (CRUD + count prodotti che usano).
- Service condiviso: `src/services/product-taxonomies.service.ts` — listCategories/createCategory/updateCategory/deleteCategory + analogo per volumes. Error code `TAXONOMY_IN_USE` (409, contiene `productCount` nei details).
- API: GET/POST + PATCH/DELETE sotto `/api/club/[clubSlug]/product-categories` e `/product-volumes`.

**UI Fase 1 — 5° e 6° tab Magazzino:**
- `MagazzinoTabsNav.tsx`: 5 tab → **Catalogo / Zone / Stock / Categorie / Litraggi**.
- `magazzino/categorie/page.tsx` + `CategorieListClient.tsx`, `magazzino/litraggi/page.tsx` + `LitraggiListClient.tsx`.
- Tabelle ordinate alfabeticamente (no colonna "Posizione"), modali CRUD semplici, blocco elimina con messaggio specifico se in uso.

**UI Fase 2 — Dropdown da DB ovunque (completata 2026-05-17):**
- **Catalogo:** server component carica `categories` + `volumes` attivi; client component sostituisce filtro hard-coded `PRODUCT_CATEGORIES` con dropdown da DB. Aggiunto filtro nuovo "Tutti i litraggi" (popolato da DB).
- **Modale modifica prodotto Catalogo:** dropdown categoria e dropdown litraggio popolati da DB. Pattern safety: se un valore è stato archiviato dopo (es. categoria rimossa) viene mostrato come `"X (rimossa)"` per non sparire al render.
- **Stock sub-form "+ Crea nuovo prodotto inline":** dropdown categoria e litraggio popolati da DB. Validation client + server.
- **Validazione service-side:** `productsService.createProduct/updateProduct` ora usa `validateCategoryAgainstDb(tenantId, name)` invece di `isProductCategory()` hard-coded. Idem `stockLoadsService.createLoad` riga "kind=new". Rimosso import di `PRODUCT_CATEGORIES` da client e service.

**Prezzo rimosso da UI Magazzino (decisione 32, 2026-05-17):**
- Decisione architetturale: i prezzi sono **concetto di vendita** (pagina Menù futura), NON inventario. Modello A semplice: prodotto = voce menù = un prezzo solo.
- **UI rimossa:** colonna "Prezzo cad." dalla tabella Catalogo, dropdown sort "Prezzo crescente/decrescente" dai filtri Catalogo, campo prezzo dal modale modifica prodotto, campo prezzo dal sub-form "+ Crea nuovo prodotto inline" in Stock.
- **Backend retro-compatibile:** `products.default_price_cents` resta nel DB. Service accetta `defaultPriceCents` opzionale con default 0. Validazione applicata solo se passato esplicitamente.
- Quando arriverà la pagina **Menù** (`/app/club/[clubSlug]/menu`, voce sidebar separata accanto a Magazzino — decisione 29), edit prezzo si farà solo lì.

**Elimina prodotto con check storico (decisione 33, 2026-05-17):**
- Distinzione semantica: **Archivia** (`active=0`, soft, reversibile, mantiene storico) vs **Elimina** (hard DELETE, possibile solo se nessuna riga in `event_order_items` né in `stock_load_items`).
- Service `productsService.deleteProduct` con pre-check COUNT su entrambe le tabelle → 409 `PRODUCT_IN_USE` con dettagli e messaggio user-friendly ("Archivialo invece di eliminarlo").
- Cascade automatica su `warehouse_stock` (lo stock è derivato).
- API: `DELETE /api/club/[clubSlug]/products/[productId]`.
- UI Catalogo: bottone "Elimina" rosso accanto a Modifica + Archivia/Ripristina, modale conferma.

4-bis. **Voce sidebar Magazzino** ✅ Completato 2026-05-17 (vedi sub-step 2).
5. Service `addOrderItem` / `updateOrderItem` / `removeOrderItem` con: snapshot prezzo all'INSERT, ricalcolo `total_cents` ordine, incremento `version` ordine in transazione. **Nessun effetto stock in BOZZA.**
6. Service di transizione con effetto stock atomico (K):
   - `sendOrder` (BOZZA→INVIATO) con check stock + reserved increment.
   - `markRead` (INVIATO→LETTO): solo cambio stato, nessun effetto stock.
   - `markDone` (LETTO/INVIATO→TERMINATO) con quantity decrement + reserved decrement.
   - `cancelOrder` con reserved restore (se l'ordine era INVIATO/LETTO).
   - Tutte con check `version` + check permessi (framework `lib/cambusa/permissions.ts`).
7. Route API: `POST /event-orders/:id/items`, `PATCH /event-orders/:id/items/:itemId`, `DELETE …`, `POST /event-orders/:id/send`, `POST /event-orders/:id/mark-read`, `POST /event-orders/:id/mark-done`, `POST /event-orders/:id/cancel`. Endpoint stock: `GET /api/club/:slug/magazzino/zones`, `GET /api/club/:slug/magazzino/stock?zoneId=`.
8. UI "Ordini serata": creazione ordine con **selezione zona obbligatoria** prima dei prodotti, lista prodotti con stock disponibile real-time, lista ordini raggruppata per prenotazione, dettaglio ordine con righe, azioni stato in base al ruolo, gestione 409 con toast "Ricarica", gestione `STOCK_INSUFFICIENT` con messaggio chiaro.
9. UI "Storico ordini": query su eventi `status != "open"`, sola lettura.

**Versioni `.docx` di roadmap e spec rimandate al prossimo batch documentale** (regola standard: aggiornamento batch a fine sprint, ma queste decisioni rientrano nelle eccezioni "regole funzionali fondanti + modifiche al modello dati DB" → propagate subito ai `.md`).

**Fuori scope Step 15** (rimandati a sprint Magazzino successivo): bolla OCR di carico prodotti, trasferimenti tra zone, storico movimenti (`stock_movements`), alert su soglia bassa, reportistica avanzata magazzino, override zone abilitate per-serata.

### Step 15-ter — Refinement post-batch Magazzino (UX/UI + scroll chain + Info per zona) — 2026-05-18

**Stato Magazzino consolidato: ~45%.** Tutte le 5 tab del modulo (Catalogo / Zone / Stock / Categorie / Litraggi) sono operative, fluide e visivamente coerenti. Resta fuori: OCR bolla, trasferimenti tra zone, storico movimenti, alert soglia, reportistica (vedi "Fuori scope Step 15").

**A. Stock — refetch catalogo dopo crea-prodotto-inline.** Bug: dopo aver salvato un "Nuovo carico" con un prodotto creato inline tramite "+ Crea nuovo prodotto…", il dropdown del modale riapero NON mostrava il nuovo prodotto fino a CTRL+Shift+R. Causa: `products` arrivava al `StockListClient` come prop dal server component e veniva chiusa nello state iniziale; `refetch()` post-submit ricaricava solo `/stock-loads`. Fix: `products` portato a `useState<ProductLite[]>(initialProducts)` nel client, e `refetch()` ora fa due fetch in parallelo (`Promise.all` su `/stock-loads` + `/products`) mappando la response del GET `/api/club/[slug]/products` a `ProductLite`. Stessa funzione `refetch()` viene chiamata sia dopo creazione carico sia dopo eliminazione, quindi il catalogo resta allineato in entrambi i flussi. File: `src/app/app/club/[clubSlug]/magazzino/stock/StockListClient.tsx`.

**B. Catalogo — "Mostra archiviati" diventa filtro esclusivo.** Comportamento precedente: toggle inclusivo (attivi + archiviati). Nuovo: ON = SOLO archiviati, OFF = SOLO attivi. Implementato come `if (showArchived ? p.active : !p.active) return false;` in `visibleProducts`. File: `src/app/app/club/[clubSlug]/magazzino/catalogo/CatalogoProdottiClient.tsx`.

**C. Catalogo — bottone "Info" + modale breakdown quantità per zona.** Inserito un quarto pulsante "Info" prima di "Modifica" nelle action della tabella prodotti. Apre un modale che mostra:
- titolo = nome prodotto
- box in evidenza "Quantità totale"
- lista completa zone del tenant in cui: prima riga **Magazzino centrale**, poi le zone fisiche ordinate per `sortOrder` + nome. Zone in cui il prodotto non ha mai avuto stock vengono mostrate con `0` (non saltate), così la lista è esaustiva.

**Catena dati nuova:**
- Repo `warehouse-stock.repo.ts` — aggiunta `getQuantitiesByProductByZone(tenantId)` che fa JOIN `warehouse_stock ↔ warehouse_zones` e ritorna `Map<productId, Array<{ zoneId, zoneName, isMainWarehouse, quantity }>>`. Ordine: `is_main_warehouse DESC`, poi `sort_order ASC`, nome ASC.
- Page `catalogo/page.tsx` — `Promise.all` esteso con `warehouseStockRepo.getQuantitiesByProductByZone(tenant.id)` e `warehouseZonesRepo.listByTenantId(tenant.id, { includeMainWarehouse: true })`. Passate al client come `zonesByProduct` (breakdown reale) e `allZones` (lista completa zone, centrale-prima, per il fallback "0 se mai toccata").
- Client `CatalogoProdottiClient.tsx` — nuovi tipi `ZoneQuantity`, `ZoneLite`, prop `zonesByProduct` e `allZones`, state `infoTarget: Product | null`, modale Info con merge `qtyByZoneId.get(z.zoneId) ?? 0` su `allZones`. ESC handler esteso al nuovo modale.

**D. Catalogo — header colonna "Quantità" → "Totale" + nuova colonna "Magazzino Centrale".** Colonna 5 rinominata. Colonna 6 nuova tra Totale e Stato, allineata a destra, popolata pescando `zones[p.id].find(z => z.isMainWarehouse)?.quantity ?? 0` dal breakdown già in memoria (zero round-trip aggiuntivi).

**E. Zone — rimossi 2 hint nei modali.**
- Modale "Aggiungi a Cambusa" (trasferimento dal magazzino centrale a una zona): rimossa frase "Trasferisce unità dal magazzino centrale a questa zona."
- Modale "Quantità default" (target per zona/prodotto): rimossa frase "Quantità 'target' da tenere in zona X per Y. Lascia vuoto per rimuoverla."
File: `src/app/app/club/[clubSlug]/magazzino/zone/[zoneId]/ZoneDetailClient.tsx`.

**F. Scroll chain — `.clubTabContent` come container di scroll verticale.** Bug: una tabella che si allungava (es. Magazzino con molti carichi, Catalogo con molti prodotti) non si poteva scrollare per intero. Causa: nel layout shell→page main entrambi `.main` (`flex: 1; overflow: auto; display: flex; flex-direction: column; min-height: 0`) il flex chain era corretto ma `.clubTabContent` non aveva `flex: 1` né `min-height: 0`, quindi non scrollava né stretchava il contenuto. Fix in `club.module.css`:

```css
.clubTabContent {
  margin-top: var(--space-2);
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  /* scrollbar custom dark — vedi punto H */
}
```

Effetto collaterale positivo: h1 "Magazzino" e i tab (Catalogo / Zone / Stock / Categorie / Litraggi) restano fissi mentre scorre solo la tabella. Pattern Linear/Vercel-style, coerente con direction palette v2.

**Scope del cambio:** `.clubTabContent` è condiviso da 8 pagine — Magazzino (Catalogo, Stock, Categorie, Litraggi, Zone, Zone/[zoneId]) e Cambusa/Ordini (Storico, Ordini-serata). Tutte usano il pattern `<main class="main"> → h1 → MagazzinoTabsNav/OrdiniTabsNav → clubTabContent → contenuto`, quindi il fix vale uniformemente.

**G. `.tableWrap` — scroll orizzontale per tabelle larghe.** `.tableWrap` era `overflow: hidden`: su finestre strette o tabelle con molte action buttons (Info/Modifica/Archivia/Elimina) la riga sforava a destra e i bottoni venivano clippati. Cambiato in `overflow-x: auto; overflow-y: hidden` (lo scroll Y resta al `.clubTabContent`). Header e righe scrollano insieme orizzontalmente (sono nella stessa `<table>`).

**H. Scrollbar custom dark sul `.clubTabContent`.** La scrollbar di sistema su Windows è "classic" e usa colori che staccano dal dark theme dell'app; creava l'illusione di "linee disallineate" a destra del wrap della tabella (la strip della scrollbar restava con un altro tono accanto al border-bottom delle righe). Custom thin + colori del design system:

```css
.clubTabContent { scrollbar-width: thin; scrollbar-color: var(--line) transparent; }
.clubTabContent::-webkit-scrollbar { width: 8px; height: 8px; }
.clubTabContent::-webkit-scrollbar-track { background: transparent; }
.clubTabContent::-webkit-scrollbar-thumb { background: var(--line); border-radius: 4px; }
.clubTabContent::-webkit-scrollbar-thumb:hover { background: var(--muted); }
```

Niente `scrollbar-gutter: stable` — su Windows riserva sempre ~15px a destra creando una strip vuota visibile quando la scrollbar non c'è. Accettiamo il piccolo shift di 15px quando la scrollbar appare/scompare (poco percepibile su contenuto statico).

**I. `.tdActions` — fix border-bottom spezzato.** Le tabelle del club mostravano "linee spezzate" sulla colonna actions: il `border-bottom` della riga non veniva disegnato correttamente sul td actions. Causa: `display: flex` direttamente su un `<td>` rompe il box model `table-cell` (comportamento noto in Chromium su Windows). Fix: rimosso `display: flex` / `justify-content: flex-end` dal td, sostituiti con `text-align: right` + `white-space: nowrap` (i bottoni sono `display: inline-flex`, quindi inline-level all'esterno e si allineano correttamente). `gap: var(--space-3)` rimpiazzato da `> * + * { margin-left: var(--space-3) }`. Il `<td>` resta una vera table-cell e il border-bottom torna continuo.

**File toccati (high level):** `src/app/app/club/[clubSlug]/magazzino/stock/StockListClient.tsx`, `src/app/app/club/[clubSlug]/magazzino/catalogo/{page.tsx,CatalogoProdottiClient.tsx}`, `src/app/app/club/[clubSlug]/magazzino/zone/[zoneId]/ZoneDetailClient.tsx`, `src/repos/warehouse-stock.repo.ts`, `src/app/app/club/club.module.css`.

**Spec Ordini (`cambusa-spec.md`) invariata** — queste rifiniture non toccano modello dati, decisioni operative, semantica scalo stock o ciclo vita ordini. Nessun aggiornamento richiesto a `cambusa-spec.md`. I `.docx` (`Tavo_Roadmap_Master.docx`, `Tavo_funzionamento_completo_a_z.docx`) restano da rigenerare al prossimo batch documentale; questa rifinitura non rientra nelle eccezioni "regole funzionali fondanti + modifiche al modello dati DB" che richiederebbero propagazione immediata.

### Step 15-quater — Ordini Fase 1+2+3 completo (editing, transizioni con scalo stock, composer modal, walk-in, performance) — 2026-05-18

**Stato modulo Ordini: ~30% → ~90%** in una sessione. Chiusi tutti i pezzi pianificati nello Step 15 sub-step 5/6/7/8 più Walk-in (decisione architetturale aggiuntiva).

**Decisioni di prodotto/architettura (fissate in questa sessione, 2026-05-18):**

- **Ordini volatili (WALKIN)**: introdotti come tipologia distinta da TABLE. Reservation NON obbligatoria. Migration `0047_event_orders_walkin_support.sql`: `event_orders.reservation_id` nullable + colonna `order_type` enum `'TABLE' | 'WALKIN'` default 'TABLE' + CHECK constraint invariante `(order_type='TABLE' AND reservation_id IS NOT NULL) OR (order_type='WALKIN' AND reservation_id IS NULL)`. Index `event_orders_order_type_idx(event_id, order_type)`. Schema Drizzle aggiornato (`reservationId: text("reservation_id")` nullable + `orderType: text("order_type", { enum: [...] }).notNull().default("TABLE")`). Repo `event-orders.repo.ts`: `insertEventOrder` accetta `reservationId: string | null` + `orderType`; `listByTenantAndEventId` switched from INNER JOIN → LEFT JOIN su tableReservations + venueTables (walk-in con campi join NULL); type `EventOrderListRow.venueTableCode: string | null`. Service `event-orders.service.ts`: nuovo `createWalkinDraftOrder` (sempre nuova bozza, NIENTE idempotenza — pulizia bozze walk-in non inviate a chiusura serata, futuro).
- **Bozza vuota = DELETE definitivo (non ANNULLATO)**: in `cancelOrder`, se `status='BOZZA' && items.length === 0` → `DELETE FROM event_orders WHERE id=? AND version=?` invece di UPDATE a ANNULLATO. Reason non obbligatoria in questo caso. Response include `deleted: boolean`. UX coerente: nessuna traccia di bozze "stupide" senza righe nello storico. Composer skip-pa il submodale motivo per bozze vuote (`handleCancelDraftClick`).
- **Stesso editor da Serate e da Ordini**: che il cameriere entri dal click "Crea ordine" su una prenotazione (Serate) o dal bottone "+ Nuovo ordine" in Ordini Serata, il risultato è lo stesso `OrderComposerModal`. La differenza è solo `source_ui` (SERATA_PRENOTAZIONE vs CAMBUSA_ORDINI_SERATA), tracciato in DB per analytics.
- **Click Crea ordine = composer diretto**: rimosso lo step intermedio di conferma "Nuovo ordine". `SerataOrderComposerModal` ora fa POST bozza al mount via `useEffect`, niente UI di conferma. L'utente clicca "Crea ordine" e vede direttamente il composer (con ~50-200ms di apertura per la POST in background).
- **Click stesso prodotto = somma quantità**: in `handleAddItem` del composer, prima di creare una nuova riga si cerca riga esistente per quel `productId`. Se esiste → `handleUpdateItemQuantity(existingItem.id, existingItem.quantity + 1)`. Niente duplicati sotto.
- **Titolo modale dinamico**: "Nuovo ordine" SOLO se BOZZA + zoneId null + 0 items (vera bozza appena nata). Altri casi → "Ordine" (con suffisso "— Walk-in" se applicabile). Status badge accanto al titolo gestisce la distinzione di stato.

**Fase 1 — Editing righe BOZZA + scelta zona (~500 LOC):**

- **Repo `event-order-items.repo.ts` (new)**: `listByOrderId`, `getById`, `computeTotalCentsByOrderId` (async per READ); `insertItemSync`, `updateItemSync`, `deleteItemSync`, `computeTotalCentsByOrderIdSync` (raw SQL via better-sqlite3 per uso in transazione SYNC).
- **Repo `event-orders.repo.ts` (ext)**: `getById`, `updateZoneIdSync`, `updateTotalAndBumpVersionSync`, `updateStatusSync` — tutte raw SQL con optimistic concurrency `WHERE id=? AND version=?`, ritornano `boolean`.
- **Service `event-orders.service.ts` (ext)**: 17 nuovi error codes (`ORDER_NOT_BOZZA`, `ORDER_NOT_IN_STATE`, `ITEM_NOT_FOUND`, `VERSION_CONFLICT`, `PRODUCT_ARCHIVED`, `ZONE_NOT_FOUND`, `ZONE_DISABLED`, `ZONE_NOT_SET`, `EMPTY_ORDER`, `STOCK_INSUFFICIENT`, `CANCEL_REASON_REQUIRED`, `EVENT_NOT_OPEN`, etc.) + helper `getHttpStatusForEventOrderErrorCode`. Nuove funzioni: `setOrderZone`, `addOrderItem`, `updateOrderItem`, `removeOrderItem`, `getOrderWithItems`. Snapshot `nameSnapshot` + `unitPriceCentsSnapshot` congelati all'INSERT riga (decisione spec 2026-05-17). Vincoli: BOZZA-only per mutazioni; zona deve essere non-centrale + `active_for_orders=1`; prodotto non archiviato; tenant scoping via `getByIdAndTenant` su products/zones. Pattern `sqliteDb.transaction(() => {...})` SYNC per ogni mutazione + sentinel `VersionConflictError` per rollback su 409.
- **Endpoint API (5 new)**: `GET /api/club/[clubSlug]/event-orders/[orderId]` (detail + items), `PATCH /event-orders/[orderId]/zone`, `POST /event-orders/[orderId]/items`, `PATCH /event-orders/[orderId]/items/[itemId]`, `DELETE /event-orders/[orderId]/items/[itemId]` (expectedVersion via query o body).

**Fase 2 — Transizioni stato con scalo stock atomico (decisione K, ~400 LOC):**

- **Service (ext)**: 4 nuovi metodi `sendOrder` (BOZZA→INVIATO), `markOrderRead` (INVIATO→LETTO), `markOrderDone` (INVIATO|LETTO→TERMINATO), `cancelOrder` (→ANNULLATO). Tutti dentro `sqliteDb.transaction()` SYNC. Helper `ensureEventIsOpen` per check `event.status='open'`. Sentinel `StockInsufficientError` con `StockInsufficientLine` detail per UI.
- **Decisione K1 (sendOrder)**: per ogni riga `UPDATE warehouse_stock SET qty_reserved = qty_reserved + N, updated_at=? WHERE zone_id=? AND product_id=? AND (quantity - qty_reserved) >= N`. Se `changes === 0` → leggo la riga per dare errore preciso (`STOCK_INSUFFICIENT` con `productName`, `requested`, `available`) → throw → rollback completo. Blocco hard: anche UNA sola riga insufficiente impedisce l'invio.
- **Decisione K2 (markOrderDone)**: `UPDATE warehouse_stock SET quantity = quantity - N, qty_reserved = qty_reserved - N`. Consumo fisico, CHECK constraint DB (quantity ≥ 0, qty_reserved ≥ 0) come safety net.
- **Decisione K3 (cancelOrder)**: BOZZA → cambio stato (o DELETE se vuota); INVIATO|LETTO → `qty_reserved -= N` (ripristino); TERMINATO|ANNULLATO → rifiutato con `ORDER_NOT_IN_STATE`.
- **Endpoint API (4 new)**: `POST /event-orders/[orderId]/{send,mark-read,mark-done,cancel}`. Cancel response: `{ ok, newVersion, deleted: boolean }`.

**Fase 3.1 — Walk-in migration + adattamento codice esistente (~250 LOC):**

- **Migration `0047_event_orders_walkin_support.sql`**: table recreation (SQLite non supporta ALTER MODIFY NOT NULL) via `PRAGMA foreign_keys=OFF` + create `event_orders_new` + INSERT FROM old (con `order_type='TABLE'` per tutte le righe legacy) + DROP old + RENAME new. Re-create indexes (3 totali, incluso il nuovo `event_orders_order_type_idx`). Migration validata in produzione.
- **Schema Drizzle + repo**: dettagli sopra in "decisioni".
- **Service**: nuovo `createWalkinDraftOrder`. Endpoint `POST /api/club/[clubSlug]/event-orders/walkin` (sourceUi hard-coded CAMBUSA_ORDINI_SERATA).

**Fase 3.2 — Endpoint composer (~150 LOC):**

- **Repo `warehouse-stock.repo.ts` (ext)**: `StockWithProduct` ora include `productDefaultPriceCents`. Usato dal composer come snapshot prezzo all'INSERT riga.
- **Service `warehouse.service.ts` (ext)**: `listZones` accetta opt `activeForOrdersOnly`. Quando true filtra `active_for_orders=0` (zona disabilitata temporaneamente non visibile al cameriere).
- **Endpoint (1 ext, 1 new)**:
  - `GET /api/club/[clubSlug]/warehouse-zones?locationId=...&forOrders=1` — zone abilitate filtrate per location.
  - `GET /api/club/[clubSlug]/warehouse-stock?zoneId=...` — stock per zona con `available` precalcolato e prodotti archiviati esclusi.

**Fase 3.3 — Composer modal + integrazione UI (~1500 LOC):**

- **`src/lib/orders/composer-client.ts` (new)**: wrapper tipato attorno alle 12 API REST di Ordini. Result-pattern uniforme `{ ok: true, data } | { ok: false, code, message, details? }`. 12 funzioni: `fetchZonesForOrders`, `fetchStockForZone`, `fetchOrderDetail`, `createWalkinDraft`, `setOrderZone`, `addOrderItem`, `updateOrderItem`, `removeOrderItem`, `sendOrder`, `markOrderRead`, `markOrderDone`, `cancelOrder`.
- **`src/components/orders/OrderComposerModal.tsx` (new, ~750 LOC)**: modale completo con header (titolo + status badge), toolbar zone selector, body 2-col (picker prodotti con search + filtro categoria + stock disponibile real-time / righe ordine con qty +/− e remove), footer con totale + azioni di stato per stato (BOZZA: annulla bozza + invia; INVIATO: annulla + segna letto + segna consegnato; LETTO: annulla + segna consegnato; TERMINATO/ANNULLATO: chiudi). Submodale annullo con motivo obbligatorio (skip per bozze vuote).
- **`src/components/orders/OrderComposerModal.module.css` (new, ~450 LOC)**: stili dedicati, pattern outline soft amber del design system v2 (no gradient pieni, no glow).
- **`src/components/orders/OrderTypePickerModal.tsx` (new, ~200 LOC)**: modale "Nuovo ordine" con scelta Walk-in (card amber soft con omino che cammina, pittogramma "directions_walk") vs Prenotazione (search + lista prenotazioni operative). Spinner inline sul bottone cliccato + altri disabled (no blocker globale).
- **`src/app/api/club/[clubSlug]/event-orders/walkin/route.ts` (new)**: endpoint POST per bozza WALKIN.
- **`src/app/app/club/[clubSlug]/cambusa/ordini-serata/OrdiniSerataReservations.tsx` (refactor profondo)**: rimossa intera sezione "Prenotazioni — eventLabel" (era ridondante con Serate); bottone "+ Nuovo ordine" apre `OrderTypePickerModal`; tabella ordini cliccabile (anche da tastiera) apre `OrderComposerModal` per la riga selezionata; lista `orders` in `useState(initialOrders)` (non più prop diretta) con `refreshOrders()` client-side dopo creazione bozza o cambio status (no più `router.refresh()` server-side).
- **`src/app/app/club/[clubSlug]/serate/[eventId]/SerataOrderComposerModal.tsx` (refactor completo)**: trasformato da wrapper passivo a flow completo. `useEffect` su `open` triggera POST bozza al mount (no UI di conferma intermedia). Apre `OrderComposerModal` con orderId della bozza creata. Idempotente via `from-cambusa` endpoint preesistente. Toast + onClose su `EVENT_NOT_OPEN` e altri errori.
- **`EventOrderDraftModal.tsx` (deprecated nel flow ma mantenuto)**: nuova prop `onCreated?: (orderId) => void` chiamata dopo bozza creata. Pulizia bottoni allineati al design system (`btnPrimary` + `btnSecondary` di club.module.css). Footer azioni `flex-end`. Rimosso paragrafo descrittivo superfluo.

**Fase 3-extra — Performance + UX polish:**

- **Optimistic UI ovunque** (composer + Magazzino): tutte le mutazioni applicano lo stato locale al frame successivo, POST in background, rollback su errore. 4 mutazioni veloci nel composer (`handleSetZone`, `handleAddItem`, `handleUpdateItemQuantity`, `handleRemoveItem`) + 4 transizioni stato + cancel bozza vuota. Catalogo, Stock (delete carico), Categorie, Litraggi, Zone (trasferimento + default quantity) tutti optimistic con rollback + toast errore.
- **Coda FIFO per race condition VERSION_CONFLICT**: click rapidi consecutivi su prodotti diversi (+1, +1, +1, …) facevano partire POST in parallelo, network race poteva servirle al server fuori ordine → `VERSION_CONFLICT` su quelle ricevute dopo. Helper `enqueueMutation(fn)` con `pendingChainRef = useRef<Promise<unknown>>(Promise.resolve())` serializza FIFO le 9 mutation server-side del composer. L'optimistic UI lato client resta non-bloccante: l'utente non vede il delay. Cattura errori per non bloccare la catena (`next.catch(() => {})`).
- **Loading skeleton globale**: `src/app/app/club/[clubSlug]/loading.tsx` con shimmer leggero (titolo + tab nav + toolbar + 6 righe table placeholder). Mostrato da Next.js come Suspense fallback durante OGNI navigazione tra sub-route del club. CSS dedicato con `prefers-reduced-motion` rispettato.
- **Prefetch on hover sidebar**: `ClubNav.tsx` e `MagazzinoTabsNav.tsx` aggiungono `onMouseEnter` + `onFocus` → `router.prefetch(href)`. Deduplicato via `Set`. Quando arriva il click, la route è già cached.
- **Performance metrics** (production mode, localhost): click sidebar 50-100ms (vs 500-2000ms dev), apertura composer 100-200ms (vs 300-600ms prima), mutazioni 0ms percepiti (optimistic).
- **Niente più "Versione obsoleta — ricarica la pagina"** in flussi singolo-utente normali grazie alla coda. Resta solo per drift multi-client (altro utente modifica stesso ordine da altro dispositivo) — caso raro e atteso.

**Stato modulo Ordini ora: ~90%.** Resta:
- Fase 4 — UI Storico ordini read-only (~150 LOC). Cosmetica/lettura, non blocca operatività.
- Filtraggio ruoli sui bottoni transizione del composer (decisione di product da fissare).
- Pulizia bozze walk-in non inviate a chiusura serata (cleanup automatico in `closeEvent`).

**Stato modulo Magazzino: ~45% consolidato** (invariato da Step 15-ter).

**Decisioni propagate al `.md`:** modello dati DB (migration 0047, `order_type`, `reservation_id` nullable, CHECK invariante) → eccezione "modifiche al modello dati DB" → propagazione immediata a `cambusa-spec.md` (Amendment 2026-05-18 — Walk-in + bozza vuota = DELETE). I `.docx` restano da rigenerare al prossimo batch documentale.

**File toccati (high level, ~3000 LOC nuovi/modificati):**
- **Migration**: `drizzle/0047_event_orders_walkin_support.sql`, `drizzle/meta/_journal.json`.
- **Schema/Repo**: `src/db/schema.ts`, `src/repos/event-order-items.repo.ts` (new), `src/repos/event-orders.repo.ts` (ext), `src/repos/warehouse-stock.repo.ts` (ext).
- **Service**: `src/services/event-orders.service.ts` (ext con ~700 LOC), `src/services/warehouse.service.ts` (ext).
- **API**: `src/app/api/club/[clubSlug]/event-orders/[orderId]/{route,zone/route,items/route,items/[itemId]/route,send/route,mark-read/route,mark-done/route,cancel/route}.ts` (9 endpoint), `src/app/api/club/[clubSlug]/event-orders/walkin/route.ts` (1 endpoint), `src/app/api/club/[clubSlug]/warehouse-zones/route.ts` (ext), `src/app/api/club/[clubSlug]/warehouse-stock/route.ts` (new).
- **UI**: `src/lib/orders/composer-client.ts` (new), `src/components/orders/{OrderComposerModal,OrderTypePickerModal,EventOrderDraftModal}.tsx` (new/ext) + CSS modules, `src/app/app/club/[clubSlug]/cambusa/ordini-serata/{page,OrdiniSerataReservations}.tsx`, `src/app/app/club/[clubSlug]/serate/[eventId]/SerataOrderComposerModal.tsx`, `src/app/app/club/[clubSlug]/loading.tsx` + module CSS.
- **Performance / nav**: `src/app/app/club/ClubNav.tsx`, `src/app/app/club/[clubSlug]/magazzino/MagazzinoTabsNav.tsx`.
- **Optimistic Magazzino**: `src/app/app/club/[clubSlug]/magazzino/{catalogo/CatalogoProdottiClient,stock/StockListClient,categorie/CategorieListClient,litraggi/LitraggiListClient,zone/[zoneId]/ZoneDetailClient}.tsx`.

### Step 15-quinquies — OCR bolla: pack size + UX matching + scroll modale (2026-05-19, in calibrazione su DDT reali)

**Contesto.** Prima sessione di test OCR su una bolla DDT reale (Nobis/Superhoreca, 3 righe). Tre problemi emersi sul campo, fixati nello stesso giro:

**A. Fuzzy match pre-selezione + badge confidence.** Bug: `applyOcrToForm` in `StockListClient.tsx` pre-selezionava il prodotto suggerito solo se `match.shouldAutoSelect` (score ≥ 80). Sotto soglia metteva `kind="new"` ignorando completamente `match.suggested`. Sul caso italiano ("ERISTOFF LT.1" vs "Eristoff · 1L") lo score Levenshtein+token-set scende a ~50 perché i tokens differiscono molto: `lt.1` vs `1l`, `cl.70` vs `70cl`. Il match era giusto ma il client lo buttava via, costringendo l'utente a riselezionare manualmente prodotti che esistono già in catalogo. Fix: `applyOcrToForm` pre-seleziona ora sempre il `suggested` se presente (≥ `MIN_SCORE_FOR_SUGGESTION = 40`), e sotto 80 salva lo score in `LineForm.matchScore` per mostrare un badge "Match probabile · X%" inline accanto al label "Prodotto #N". `handleProductSelect` azzera matchScore al primo cambio manuale (silenziamento = conferma). Badge stilato in `club.module.css` `.stockLineMatchBadge` con pattern outline soft amber (no glow, no gradient pieni, coerente `feedback_buttons_style`).

**B. Scroll modale form bloccato.** Bug: nel modale "Nuovo carico" step 2 (form pre-popolato), lo scroll della pagina sotto si attivava al posto dello scroll interno del modale. Causa: il wrapper `<form>` introdotto tra `.modal` (con `max-height: calc(100vh - 64px); display: flex; flex-direction: column; overflow: hidden`) e `.modalBody` (con `overflow-y: auto`) interrompeva la catena flex senza propagare il vincolo di altezza. Senza `flex: 1; min-height: 0; overflow: hidden` sul `<form>`, `.modalBody` non aveva un'altezza massima da contenere e `overflow-y: auto` non scattava. Fix: nuova classe `.modalForm { display: flex; flex-direction: column; flex: 1; min-height: 0; overflow: hidden }` applicata al `<form>` step 2. Lo step "choose" non è interessato perché il `.modalBody` lì è figlio diretto di `.modal`.

**C. Modale non si chiude più cliccando fuori.** Decisione UX (2026-05-19): il modale "Nuovo carico" contiene dati estratti dall'OCR + modifiche utente; un click accidentale sul backdrop perdeva tutto il lavoro. Rimosso `onClick={closeModal}` dal `.modalBackdrop`; chiusura **solo** via X in alto a destra (o tasto ESC se attivo). Regola NON estesa al modale "Elimina carico" (azione semplice di conferma, click-out tollerabile).

**D. Pack size sul prodotto (Migration 0048) + propagazione in OCR e UI carico.** Problema reale visto sulla bolla: "RED BULL ENERGY DRINK CL.25 X 24 LAT" → quantity sulla bolla = 10 CT, ma le lattine effettive in magazzino sono 10 × 24 = 240. Senza una nozione di "pezzi per cassa", l'utente deve moltiplicare a mano ogni volta. Soluzione strutturale a 3 livelli:

- **DB (Migration `0048_products_pack_size.sql`):** ALTER TABLE products ADD COLUMN `pack_size INTEGER` nullable. NULL = prodotto singolo (× 1, comportamento attuale, retrocompatibile). N > 0 = quando arriva una bolla in CT, totale pezzi = quantity × pack_size. SQLite ADD COLUMN nativo (nullable senza default), nessuna table recreation, nessun cambio di comportamento per righe esistenti.
- **Catalogo (form prodotto):** in `CatalogoProdottiClient.tsx` nuovo campo "Pezzi per cassa (opz.)" sotto Litraggio nel modale Modifica. Input numerico con placeholder "Es. 24 per Red Bull in cassa" e hint `.modalFieldHint` "Lascia vuoto se il prodotto è venduto singolarmente. Quando una bolla arriva in CT (cassa), il magazzino calcolerà quantità × pezzi per cassa." Validazione client: intero 1-10000. Service `products.service.ts` con `validatePackSize` + `PACK_SIZE_MAX = 10_000` (limite di sanità per bicchierini in cartoni grossi).
- **OCR (`bolla-ocr.service.ts`):** `BollaLineSchema` esteso con `packSize: z.number().int().positive().max(10000).nullable().optional().default(null)`. Prompt SYSTEM aggiornato con regola esplicita per estrarre il moltiplicatore dalla rawName quando presente con uno dei pattern "X 24", "X24", "DA 6", "PER 12", "CONF. 6", "CT 24". Esempi nel prompt: "RED BULL CL.25 X 24 LAT" → packSize=24, "BIRRA 33CL DA 6 BT" → packSize=6, "VODKA GREY GOOSE CL.70" → packSize=null (singolo, no moltiplicatore esplicito). Istruzione cardine: "NON inventare il packSize: meglio null che un numero sbagliato."
- **UI Carico (`StockListClient.tsx`):** `LineForm` esteso con `packSize: string`. `ProductLite` esteso con `packSize: number | null` (ridondato anche nel server-side `page.tsx`). Grid `.stockLineMain` riallargato a `1fr 80px 90px 32px` per ospitare la nuova colonna "× Pezzi" accanto a Quantità. Logica di pre-popolamento (priorità: **OCR > catalogo > vuoto**): se `line.packSize` dall'OCR è valorizzato vince (specifica della singola bolla, es. promo "X 12" vs "X 24" standard); altrimenti fallback su `product.packSize` dal catalogo; altrimenti vuoto. Cambio manuale di prodotto in dropdown auto-popola packSize dal catalogo. Hint riepilogo `.stockLineTotalHint` "10 × 24 = **240 pezzi** in magazzino" mostrato solo quando pack > 1. `handleSubmit` calcola `totalPieces = qty × (packMultiplier || 1)` e lo manda al server come `quantity` (coerente con la semantica esistente di `stock_load_items.quantity` = pezzi singoli totali). Limite di sanità `totalPieces ≤ 1_000_000` per evitare errori di battitura catastrofici.

**Decisioni propagate al `.md`:** modello dati DB (migration 0048, `products.pack_size` nullable) → eccezione "modifiche al modello dati DB" → propagazione immediata a questo file. I `.docx` restano da rigenerare al prossimo batch documentale, con un capitolo specifico sull'OCR (calibrazione su bolle reali).

**File toccati:**
- **Migration**: `drizzle/0048_products_pack_size.sql`, `drizzle/meta/_journal.json`.
- **Schema/Repo/Service prodotti**: `src/db/schema.ts`, `src/repos/products.repo.ts`, `src/services/products.service.ts` (+ `validatePackSize`, `PACK_SIZE_MAX`).
- **API prodotti**: `src/app/api/club/[clubSlug]/products/route.ts` (POST), `src/app/api/club/[clubSlug]/products/[productId]/route.ts` (PATCH).
- **OCR**: `src/services/bolla-ocr.service.ts` (schema + prompt).
- **UI catalogo**: `src/app/app/club/[clubSlug]/magazzino/catalogo/CatalogoProdottiClient.tsx` (FormState, openEdit, handleSubmit, render nuovo campo).
- **UI stock (carico)**: `src/app/app/club/[clubSlug]/magazzino/stock/page.tsx` (passa packSize a client), `src/app/app/club/[clubSlug]/magazzino/stock/StockListClient.tsx` (ProductLite, LineForm, applyOcrToForm, handleProductSelect, handleSubmit, render colonna × Pezzi + totale).
- **CSS**: `src/app/app/club/club.module.css` (.modalForm, .modalFieldHint, .stockLineMatchBadge, .stockLineLabelRow, .stockLineTotalHint, grid .stockLineMain).

**Stato OCR bolla:** infrastruttura completa (PDF→PNG client via pdfjs-dist, Claude Sonnet 4.6 Vision, schema Zod, fuzzy match Levenshtein+token-set, badge confidence, pack size end-to-end). Resta da calibrare sul campo: prossime bolle daranno feedback su (i) qualità estrazione fornitore/data/numero su layout DDT diversi, (ii) edge cases pack size (notazioni regionali "x6", "da 12 pz", multipli annidati "6 pacchi da 4 lattine"), (iii) se serve estendere a multi-pagina (oggi solo prima pagina del PDF). Aggiornamento `project_tavo_overview` quando l'OCR è dichiarato production-ready.

### Step 15-sexies — Trasferimenti tra zone (zona ↔ zona, centrale ↔ zona, resi al centrale) — 2026-06-01

**Contesto.** Pezzo mancante per chiudere il flusso operativo del Magazzino. Prima dello step, i pezzi entravano in una zona (via carico bolla → magazzino centrale, poi smistati da centrale → zona ordini con il flusso "Aggiungi dal magazzino") ma una volta nella zona ordini erano **bloccati lì**: nessun modo per spostarli da Bar1 → Bar2 senza passare per il database, e nessun modo per fare resi (es. fine serata: la vodka non consumata torna al centrale). Casi operativi reali scoperti durante il test di Ordini: bar finisce un prodotto mentre quello accanto ne ha abbastanza → operatore deve poter spostare manualmente; fine serata → reso al centrale per tracciabilità.

**Decisioni di design (riepilogo decisioni 2026-06-01).**

- **Trasferimento atomico immediato, no PENDING.** Niente workflow di approvazione: è azione gestionale interna, simmetrica al "Default" o al "Rinomina zona". 2 UPDATE su `warehouse_stock` (decremento origine + upsert destinazione) in `sqliteDb.transaction()` SYNC. Pattern coerente con `transferFromMainWarehouse` esistente.
- **Generico in tutti i sensi.** Centrale → zona, zona → zona, zona → centrale (reso post-serata). Niente flusso dedicato "Smistamento batch" centrale → N zone: YAGNI, il caso d'uso batch è speculativo finché un locale pilota non si lamenta di smistare uno alla volta. Quando arriverà la richiesta → Step 16-bis "Smistamento batch", non prima.
- **Solo `available = quantity - qty_reserved` trasferibile.** I pezzi `qty_reserved` appartengono a un ordine `INVIATO`/`LETTO` che si aspetta i pezzi proprio in quella zona — spostarli rompe la promessa. UI mostra "Disponibile: N" come hint sotto il campo quantità, server fa il check definitivo con `INSUFFICIENT_STOCK`.
- **Vincoli enforced lato server (nell'ordine):** quantity intero ≥ 1, `fromZoneId ≠ toZoneId` (`SAME_ZONE`), entrambe le zone tenant-scoped (`ZONE_NOT_FOUND`), **stessa locationId** (`LOCATION_MISMATCH`: non si trasferisce tra sedi diverse), prodotto esiste in tenant (`PRODUCT_NOT_FOUND`), prodotto non archiviato (`PRODUCT_ARCHIVED`), disponibilità ≥ quantity (`INSUFFICIENT_STOCK`). Tutti mappati a 409 in HTTP.
- **Niente migration `stock_movements` in questo step.** Decisione esplicita 2026-06-01: i trasferimenti fatti tra ora e Step 17 NON saranno tracciati. Lo storico parte da zero nello Step 17. Razionale: 0 locali in produzione → storico pre-Step17 sarebbe stato comunque vuoto. Si evita una migration "anticipata" che dovrebbe poi essere estesa.
- **Permessi:** `owner`, `admin`, `manager`. Cassa, PR, customer no — è gestione magazzino, non operatività di sala.
- **Optimistic UI con rollback** sul mount in ZoneDetailClient (modale outbound da una riga specifica) — pattern allineato a `feedback_optimistic_ui_pattern`. La pagina Stock globale (modale free) non gestisce lo stato locale → niente optimistic, solo refresh logico al successo (nessun riflesso visibile lì comunque).
- **Click-out NON chiude il modale.** Pattern coerente con OCR bolla (decisione 2026-05-19): il modale contiene dati editati (quantità, prodotto, zone scelti), un click accidentale sul backdrop perderebbe il lavoro. Chiusura solo via X / ESC. Submit disabilitato finché tutti i 4 campi non sono validi.

**Riuso vs nuova logica.**

- **Riuso integrale di `warehouseStockRepo.transferStock`** (esistente, già generico from→to, atomico con upsert su destinazione, ritorna `INSUFFICIENT_STOCK`/`ORIGIN_NOT_FOUND`).
- **Nuova funzione service `transferBetweenZones`** che aggiunge le validazioni mancanti rispetto al wrapper esistente `transferFromMainWarehouse` (che permetteva solo centrale → zona): `SAME_ZONE`, `LOCATION_MISMATCH`, `PRODUCT_ARCHIVED`. Il wrapper centrale → zona resta in piedi per l'UX esistente "Aggiungi dal magazzino" in ZoneDetailClient (modale "inbound" già presente).
- **Nuovo endpoint generico** `POST /api/club/[clubSlug]/warehouse-stock/transfer` con body `{fromZoneId, toZoneId, productId, quantity}`. L'endpoint legacy `POST /warehouse-zones/[zoneId]/transfer` resta in piedi per il flusso "Aggiungi dal magazzino" (non rotto).
- **`listZones` esteso** con opt `includeMainWarehouse: boolean` (default false per non rompere consumer esistenti). Quando true, il magazzino centrale appare nel dropdown — necessario per scegliere centrale come `fromZoneId` (smistamento) o `toZoneId` (resi).

**UI — 2 entry point per lo stesso modale.**

- **Da ZoneDetailClient** (`/magazzino/zone/[zoneId]`): bottone **"Trasferisci"** su ogni riga stock, accanto a "Default". Disabilitato se `available = 0` (tooltip "Nessun pezzo disponibile da spostare (tutti impegnati)"). Apre il modale con `prefill = { fromZoneId: zone.id, productId: row.productId, productName, productVolumeLabel, maxAvailable: row.quantity - row.qtyReserved }` → FROM e prodotto bloccati (input disabled readonly), l'utente sceglie solo TO + quantità. Optimistic UI sulla riga origine via `refetchZone` al successo.
- **Da StockListClient** (`/magazzino/stock`): bottone **"+ Trasferimento"** in toolbar accanto a "+ Nuovo carico". Apre il modale in modalità **free** (no prefill): l'utente sceglie tutti i 4 campi. Niente refresh locale al successo (la pagina Stock mostra carichi, non stock per zona — gli effetti si vedono in Catalogo e Zone, che rifetchano alla navigazione).

**Lazy fetch del prodotto.** In modalità free, quando l'utente cambia FROM, il modale fa lazy fetch dello stock di quella zona (`GET /warehouse-stock?zoneId=...`) per popolare il dropdown prodotto con `(disp. N)` accanto a ogni voce. Filtra prodotti con `available > 0` (no senso scegliere un prodotto con disponibilità zero). Reset del productId se il prodotto corrente non è disponibile nella nuova FROM. TO si filtra in tempo reale per `locationId === from.locationId` (no chiamata server, solo client-side filter sul fetch zones iniziale).

**Componente riusabile.** `StockTransferModal` (`src/components/warehouse/StockTransferModal.tsx`) usa `createPortal` per montarsi su `document.body` (evita issue z-index con modali innestati / overflow del genitore). Pattern coerente con `OrderComposerModal`. CSS module dedicato (`StockTransferModal.module.css`) con pattern outline soft amber (no gradient pieni, no glow — `feedback_buttons_style`). Backdrop blur 4px, header sticky, body con scroll interno, footer con Annulla + Trasferisci (primary outline). Hint disponibilità si colora di rosso (`hintWarning`) se la quantità inserita eccede il disponibile.

**Stato modulo Magazzino ora: ~60%.** Era 45%. Resta:
- Storico movimenti (`stock_movements`) + aggiustamenti manuali → **Step 17 (prossimo, monolitico)**
- Alert soglia bassa per (prodotto, zona) → Step 18
- Reportistica (consumo per periodo, slow movers, valore inventario) → Step 19

**File toccati:**
- **Service**: `src/services/warehouse.service.ts` (+ `transferBetweenZones`, 3 nuovi error codes `SAME_ZONE`/`LOCATION_MISMATCH`/`PRODUCT_ARCHIVED`, `listZones` esteso con `includeMainWarehouse`).
- **API**: `src/app/api/club/[clubSlug]/warehouse-stock/transfer/route.ts` (new), `src/app/api/club/[clubSlug]/warehouse-zones/route.ts` (ext con `?includeMain=1`).
- **Client wrapper**: `src/lib/warehouse/transfer-client.ts` (new, result-pattern).
- **Componente modale**: `src/components/warehouse/StockTransferModal.tsx` (new, ~450 LOC) + `.module.css`.
- **Integrazione UI**: `src/app/app/club/[clubSlug]/magazzino/zone/[zoneId]/ZoneDetailClient.tsx` (bottone "Trasferisci" su ogni riga + mount modale outbound), `src/app/app/club/[clubSlug]/magazzino/stock/StockListClient.tsx` (bottone "+ Trasferimento" toolbar + mount modale free).

**Verifica:** typecheck pulito su tutti i file toccati. Smoke test live: trasferimento Bar1 → Bar2 OK, reso Bar1 → centrale OK, modale prefill da riga zona OK, modale free da toolbar OK, click-out NON chiude, ESC chiude, quantità che eccede disponibile mostra hint rosso + submit disabilitato.

**Decisioni propagate al `.md`:** propagazione esplicita richiesta da product owner (no DB migration, no regola fondante → fuori dalle eccezioni "obbligatorie" di [[feedback_roadmap_dual_format]], ma richiesta puntuale). I `.docx` restano da rigenerare al prossimo batch documentale.

### Step 17 — Storico movimenti stock + Rettifiche manuali — 2026-06-01

**Contesto.** Secondo pezzo del piano "terminiamo Magazzino" (decisione 2026-06-01: 4 sotto-sprint incrementali, vedi [[project_magazzino_trasferimenti]]). Step 15-sexies aveva chiuso il flusso operativo (trasferimenti tra zone) senza tracciabilità: una volta che un pezzo si muoveva, l'evento si perdeva. Step 17 introduce un **feed unico** di tutti i cambiamenti netti allo stock fisico + la **rettifica manuale** con motivo da lista chiusa.

**Migration 0049 `stock_movements`.** Tabella unica per 4 tipi di movimento:
- **LOAD** : carico bolla → `from=NULL`, `to=centrale`, `source_type='stock_load'`, `source_id=stockLoadId`
- **TRANSFER** : trasferimento tra zone → `from=zonaA`, `to=zonaB`, `source_type=NULL`
- **ORDER_CONSUMED** : scalo ordine TERMINATO → `from=zonaOrdini`, `to=NULL`, `source_type='event_order'`, `source_id=orderId` (1 riga per item)
- **ADJUSTMENT +N** : rettifica positiva → `from=NULL`, `to=zonaX`
- **ADJUSTMENT -N** : rettifica negativa → `from=zonaX`, `to=NULL`

**Modello dati notevole.** `quantity` SEMPRE positiva (≥ 1). Il **segno** della variazione è derivato dalla presenza/assenza di `from_zone_id` / `to_zone_id`. Questo elimina ambiguità e permette CHECK constraint forti:
- `CHECK (from_zone_id IS NOT NULL OR to_zone_id IS NOT NULL)` — almeno uno dei due
- `CHECK` invariante per ogni `type` (es. LOAD ha `from=NULL` ∧ `to=NOT NULL`; TRANSFER ha entrambi non null e diversi)
- `CHECK (reason IS NULL OR reason IN ('ROTTURA','INVENTARIO','OMAGGIO','ERRORE_CARICO','ALTRO'))`

Impossibile inserire un movimento incoerente senza che SQLite faccia rollback. Pattern coerente con la filosofia "vincoli a livello DB" già usata per `events.status` e `event_orders.order_type` nelle migration precedenti.

**Atomicità: callback `extraInTx` su `transferStock` del repo.** Decisione di design (2026-06-01): per garantire che ogni movimento sia scritto nella **stessa transazione SQLite** della mutazione sullo stock, abbiamo esteso `warehouseStockRepo.transferStock` con un parametro opzionale `extraInTx?: () => void`. Il callback viene eseguito alla fine della transazione, dopo i 2 UPDATE. Se lancia (es. CHECK constraint su `stock_movements`), tutta la transazione viene rollbackata. Alternativa più invasiva (modifica firme di tutti i repo + servizi) scartata in favore di questo pattern minimale. Replicato esplicitamente in `markOrderDone` e `stock-loads.service.ts` con `stockMovementsRepo.insertSync(...)` chiamato dentro il loop della transazione.

**`stockMovementsRepo.insertSync`.** Wrapper raw-SQL via better-sqlite3 prepared statement. Genera UUID v4 internamente, accetta `actorUserId` obbligatorio (propagato da `auth.session.uid` lungo tutta la chain endpoint → service → repo). Niente Drizzle ORM per restare compatibile con le transazioni SYNC degli altri repo `warehouse-*`.

**Logging integrato in 3 mutazioni esistenti (+ 1 nuova).**

| Mutazione | Service | Type |
|---|---|---|
| Carico bolla | `stock-loads.service.createLoad` (loop su righe) | `LOAD` con `sourceType='stock_load'`, `sourceId=loadId` |
| Trasferimento zona ↔ zona | `warehouse.service.transferBetweenZones` (via `extraInTx`) | `TRANSFER` con `sourceType=NULL` |
| Trasferimento centrale → zona (legacy "Aggiungi dal magazzino") | `warehouse.service.transferFromMainWarehouse` (via `extraInTx`) | `TRANSFER` con `sourceType=NULL` |
| Scalo ordine TERMINATO | `event-orders.service.markOrderDone` (loop su items, dentro transazione esistente) | `ORDER_CONSUMED` con `sourceType='event_order'`, `sourceId=orderId` (1 movimento per item) |
| **Rettifica manuale (nuovo)** | `stock-movements.service.adjustStock` | `ADJUSTMENT` con `reason` da lista chiusa + `note` opzionale |

**Decisioni sui flussi NON ancora tracciati.** Reservation/release di `qty_reserved` (sendOrder / cancelOrder) **non** genera movimenti — decisione esplicita: vogliamo un feed "cambiamenti netti di stock fisico", non un audit log esaustivo di ogni microoperazione. Razionale: ogni ordine `INVIATO` genererebbe N righe (una per prodotto), un ordine `ANNULLATO` altrettante → feed rumoroso senza valore operativo. Se in futuro serve l'audit completo si farà tabella separata `stock_reservations_log`.

**Rettifiche manuali — `adjustStock` (decisioni 2026-06-01).**

- **`delta` signed** (positivo o negativo, intero ≠ 0, `|delta| ≤ 1_000_000`). Modello a delta singolo, non quantità finale (decisione: l'opzione "inventario completo" che riallinea una zona intera è bonus, non MVP).
- **`reason` da lista chiusa** : `ROTTURA | INVENTARIO | OMAGGIO | ERRORE_CARICO | ALTRO`. Valore obbligatorio per ogni rettifica. CHECK a DB + validazione lato service.
- **`note` opzionale** (max 1000 char, trimmed). Dettagli liberi (es. "bottiglia rotta durante chiusura cassa").
- **Solo `available` può essere tolto.** Se `delta < 0` e `|delta| > available`, errore `INSUFFICIENT_AVAILABLE`. I pezzi `qty_reserved` non sono toccabili — bisogna prima annullare l'ordine corrispondente. Stesso principio del trasferimento.
- **Upsert in upgrade**: se la riga stock non esiste e `delta > 0`, viene creata (come `addStockToZone`). Se `delta < 0` e la riga non esiste, errore `STOCK_NOT_FOUND` (non si può togliere da zero).
- **Atomico in una transazione**: UPDATE/INSERT `warehouse_stock` + INSERT `stock_movements` insieme.

**UI — 1 pagina + 1 modale.**

- **Nuova tab "Movimenti"** in `MagazzinoTabsNav` (6° dopo Catalogo/Zone/Stock/Categorie/Litraggi). Pagina `/magazzino/movimenti` server-rendered (fetch iniziale `listMovements` + zones (`includeMainWarehouse:true`) + products). Client component `MovimentiListClient` con:
  - **Toolbar filtri**: dropdown tipo (`Tutti` / `Carichi` / `Trasferimenti` / `Consumi ordini` / `Rettifiche`), dropdown prodotto, dropdown zona, date range (`dateFrom` / `dateTo`), bottone Reset visibile solo con filtri attivi.
  - **Debounce 250ms** sul refetch al cambio filtri (evita flood se l'utente cambia 3 dropdown in fila).
  - **Tabella** con colonne `Quando | Tipo | Prodotto | Qt. | Direzione | Motivo/Note | Operatore`. Direzione renderizzata in modo compatto:
    - `LOAD` → `→ Magazzino centrale`
    - `ORDER_CONSUMED` → `Bar 1 →`
    - `TRANSFER` → `Bar 1 → Bar 2`
    - `ADJUSTMENT +N` → `+ Bar 1` (verde)
    - `ADJUSTMENT -N` → `- Bar 1` (rosso)
  - Limit 500 righe (paginazione vera arriverà se serve — feed mensile di un singolo locale è nell'ordine delle migliaia).

- **Modale `StockAdjustModal`** (riusa CSS module di `StockTransferModal` per coerenza). Apertura via bottone **"Rettifica"** su ogni riga in `ZoneDetailClient`, accanto a "Trasferisci" e "Default". Campi: prodotto (disabled, pre-popolato), delta (input testo numerico con segno, validato), motivo (select obbligatorio), nota (textarea opzionale). Hint dinamico "Nuova quantità in zona: N pezzi" sotto il delta, colorato rosso se eccede `available`. Click-out NON chiude (coerente con altre modali Magazzino).

**Endpoints API:**
- `GET /api/club/[clubSlug]/warehouse-movements?productId=&zoneId=&type=&dateFrom=&dateTo=` — lettura aperta a tutti i membri del tenant.
- `POST /api/club/[clubSlug]/warehouse-stock/adjust` — body `{zoneId, productId, delta, reason, note?}`. Solo owner/admin/manager.

**Stato modulo Magazzino ora: ~75%.** Era ~60%. Resta:
- Alert soglia bassa per (prodotto, zona) → Step 18
- Reportistica (consumo per periodo, slow movers, valore inventario) → Step 19

**Non ricalcolo retroattivo dei movimenti pre-Step 17.** Decisione esplicita 2026-06-01: lo storico parte da zero (data 0 locali in produzione). I carichi/ordini pre-migration non saranno visibili nel feed. Razionale: il "backfill" avrebbe richiesto di assumere `actor_user_id` (spesso non disponibile per dati seed/test) e di scegliere arbitrariamente i timestamp. Non vale la pena.

**File toccati (high level, ~1500 LOC):**
- **Migration**: `drizzle/0049_stock_movements.sql`, `drizzle/meta/_journal.json`.
- **Schema**: `src/db/schema.ts` (+ `stockMovements` table, types `StockMovement`/`StockMovementType`/`StockMovementReason`).
- **Repo**: `src/repos/stock-movements.repo.ts` (new, `insertSync` + `listByTenantWithFilters` con JOIN su products/zones/users). `src/repos/warehouse-stock.repo.ts` (ext, `transferStock` con `extraInTx?`).
- **Service**: `src/services/stock-movements.service.ts` (new, `listMovements` + `adjustStock` + 8 error codes). `src/services/warehouse.service.ts` (ext, `transferBetweenZones` e `transferFromMainWarehouse` con `actorUserId` + `extraInTx`). `src/services/stock-loads.service.ts` (ext, insertSync LOAD nel loop). `src/services/event-orders.service.ts` (ext, insertSync ORDER_CONSUMED in `markOrderDone`).
- **API**: `src/app/api/club/[clubSlug]/warehouse-movements/route.ts` (new GET), `src/app/api/club/[clubSlug]/warehouse-stock/adjust/route.ts` (new POST), `src/app/api/club/[clubSlug]/warehouse-stock/transfer/route.ts` (ext, passa `actorUserId`), `src/app/api/club/[clubSlug]/warehouse-zones/[zoneId]/transfer/route.ts` (ext, passa `actorUserId`).
- **UI**: `src/app/app/club/[clubSlug]/magazzino/MagazzinoTabsNav.tsx` (+ tab Movimenti), `src/app/app/club/[clubSlug]/magazzino/movimenti/page.tsx` + `MovimentiListClient.tsx` (new), `src/components/warehouse/StockAdjustModal.tsx` (new, riusa CSS di StockTransferModal), `src/app/app/club/[clubSlug]/magazzino/zone/[zoneId]/ZoneDetailClient.tsx` (+ bottone Rettifica + mount modale).

**Decisioni propagate al `.md`:** Migration DB → eccezione di [[feedback_roadmap_dual_format]] → propagazione immediata. I `.docx` restano da rigenerare al prossimo batch documentale, con capitolo dedicato a "Storico magazzino e rettifiche".

### Step 18 — Alert soglia bassa per (prodotto, zona) + fix UX globali Magazzino — 2026-06-01

**Contesto.** Terzo pezzo del piano "terminiamo Magazzino" (vedi [[project_magazzino_trasferimenti]] e [[project_magazzino_storico_movimenti]]). Senza alert, il gestore scopre di essere a corto solo quando il cameriere lo chiama dalla zona ordini — troppo tardi. Step 18 introduce la **soglia minima per (zona, prodotto)** con feed alert globale e bottone diretto di **Rifornimento**.

**Migration 0050 `warehouse_stock.low_threshold`.** Nuova colonna `INTEGER NULL` sulla tabella esistente. Semantica:
- `NULL` → nessuna soglia configurata, nessun alert mai. Default per tutto lo stock pre-esistente (retrocompatibile).
- `N ≥ 0` → alert quando `available = (quantity - qty_reserved) < low_threshold`. `N=0` significa "alert solo a esaurimento totale".

Strategia: `ALTER TABLE ADD COLUMN` nativo (niente table recreation). Index partial `WHERE low_threshold IS NOT NULL` per la query alert: il volume di righe con soglia configurata è una frazione piccola del totale.

**Detection on-demand, NO tabella `alerts` separata.** Lo stato di alert è derivato dallo stock: `SELECT WHERE low_threshold IS NOT NULL AND (quantity - qty_reserved) < low_threshold`. Sempre fresco, niente cron, niente staleness, niente race condition col logging dei movimenti. Decisione esplicita (2026-06-01): aggiungere una tabella alerts sarebbe stato over-engineering — lo stato è sempre calcolabile dai dati canonici.

**Repo + service.**

- **`warehouseStockRepo.updateLowThreshold(zoneId, productId, value, updatedAt)`** — UPDATE puntuale via Drizzle.
- **`warehouseStockRepo.listAlerts(tenantId): Promise<StockAlertRow[]>`** — query raw via better-sqlite3 con JOIN su `warehouse_zones` + `products`, filtro `p.active = 1`, calcolo `severityPct` server-side, ordinamento per gravità DESC poi alfabetico prodotto. Severity: `100%` per `threshold=0` con esaurito, altrimenti `(threshold - available) / threshold * 100`.
- **`warehouseStockRepo.countAlerts(tenantId)`** — count rapido per badge contatore (non ancora montato in UI, hook pronto).
- **`warehouseService.setLowThreshold(tenantId, zoneId, productId, value)`** — valida intero 0–1.000.000 oppure null, tenant-scope su zone+prodotto, deferisce all'UPDATE del repo.

**Endpoints API.**

- **`GET /api/club/[clubSlug]/warehouse-stock/alerts`** — lista alert, lettura aperta a qualsiasi membro del tenant (cassa/manager/owner devono tutti poter sapere "manca Red Bull al Bar1"). Query param `?countOnly=1` per il badge.
- **`PATCH /warehouse-zones/[zoneId]/stock/[productId]`** — endpoint già esistente, esteso da gestire solo `defaultQuantity` a accettare ANCHE `lowThreshold`. Pattern **PATCH parziale**: l'assenza di un campo significa "non toccarlo", `null` significa "rimuovi il valore". Almeno uno dei due campi obbligatorio nel body.

**UI — `Default e soglia` + colonna + badge inline + tab Alert.**

- **Modale "Default" in ZoneDetailClient → "Default e soglia"**: titolo aggiornato, 2 input invece di 1. Hint sotto soglia: *"Quando la disponibilità in zona scende sotto questo numero, il prodotto appare nella tab Alert."*. Salvataggio in un solo PATCH parziale con entrambi i campi.
- **Tabella zona**: nuova colonna **"Soglia"** + badge ⚠ rosso inline accanto alla quantità quando `available < lowThreshold` (tooltip con dettagli: *"Sotto soglia: disponibile X, soglia Y"*).
- **Nuova tab "Alert"** in `MagazzinoTabsNav` (7° dopo Movimenti). Pagina `/magazzino/alert` server-rendered con `listAlerts` iniziale + `AlertListClient` per il refresh manuale.
- **Badge severità per riga:** `Esaurito` (rosso scuro, ≥100%), `Critico` (rosso medio, 50–99%), `Sotto soglia` (arancione, 1–49%). Tabella colonne: Stato | Prodotto | Zona | Disponibile | Soglia | Sotto soglia % | Azioni.
- **Bottone "Rifornisci" su ogni riga in alert** (decisione 2026-06-01 dopo prima sessione di test): apre `StockTransferModal` con prefill **inbound** (vedi sotto). UX: il gestore clicca sull'alert "Bar1 Red Bull sotto soglia" → modale già impostato con destinazione = Bar1 e prodotto = Red Bull, sceglie solo da quale zona prendere e quanti pezzi. Su success refresha la lista alert (la riga sparisce se torna sopra soglia).

**`StockTransferModal` esteso a 3 modalità (discriminated union su `prefill.kind`).**

- **free** — no prefill, tutti i campi liberi. Usata da StockListClient ("+ Trasferimento" toolbar).
- **outbound** — `prefill.kind === "outbound"`, FROM + prodotto bloccati. Usata da ZoneDetailClient (bottone "Trasferisci" su riga).
- **inbound** *(nuovo Step 18)* — `prefill.kind === "inbound"`, TO + prodotto bloccati. Usata da AlertListClient (bottone "Rifornisci"). Hint "Disponibile in origine: N" dopo lazy fetch dello stock della FROM scelta. Bottone submit cambia label: "Rifornisci" invece di "Trasferisci".

Il modale ora invariante sul caso d'uso: stessa transazione `transferBetweenZones` + stesso movimento `TRANSFER` in `stock_movements`. Solo l'UX iniziale cambia.

**Fix UX globale: toolbar sticky in tutte le sezioni Magazzino.**

Problema riportato durante il test (2026-06-01): scrollando una lista lunga (es. Movimenti con centinaia di righe) la toolbar (search + filtri + bottoni "+ Nuovo carico"/etc.) usciva dallo schermo, costringendo l'utente a tornare in cima ogni volta per cambiare filtro.

Fix CSS in `club.module.css` su 2 classi condivise da TUTTE le 8 pagine del Magazzino:

- **`.catalogoHeader`** (usata da Catalogo, Stock, Categorie, Litraggi, Movimenti, Alert, ZoneList): `position: sticky; top: 0; z-index: 5; background: var(--bg); padding-block; border-bottom`.
- **`.zoneDetailHeader`** (usata da ZoneDetailClient): stesso pattern.

Lo scroll container è `.clubTabContent` con `overflow-y: auto` + `min-height: 0` + `flex: 1` (vedi [[feedback_css_authenticated_area]]). Il sticky si ancora a quel container, non al viewport. Una sola modifica CSS → fix automatico su tutte le tab Magazzino senza toccare i componenti React.

**Stato modulo Magazzino ora: ~85%.** Era ~75%. Resta solo:
- **Reportistica** (consumo per periodo, slow movers, valore inventario, esportazione CSV/PDF) → Step 19.

**Decisioni di product fissate.**

- **Soglia singola "bassa"** (no "alta"/"max"). Casi reali da locale: la scorta scende, mai sale eccessivamente. Se servisse warning su sovrastock (es. magazzino al limite fisico) si aggiunge `highThreshold` come campo gemello.
- **Per (prodotto, zona)** non per prodotto totale: una soglia globale "Red Bull 50" non distingue tra "il Bar 1 deve avere 30, il Bar 2 deve averne 20". La granularità per coppia copre tutti i casi.
- **No backfill retroattivo** delle soglie su stock esistente. Ogni gestore configura le soglie quando vuole (UI nel modale "Default e soglia"). Default vuoto = no alert.
- **No notifiche email/push** in Step 18. Solo visibilità UI. Se in futuro serve un alert email "ogni mattina alle 10 invia il riassunto degli alert attivi", si aggiunge cron job che chiama `listAlerts` + email transazionale.

**File toccati (high level, ~1200 LOC):**
- **Migration**: `drizzle/0050_warehouse_stock_low_threshold.sql`, `drizzle/meta/_journal.json`.
- **Schema**: `src/db/schema.ts` (`warehouseStock` + col `lowThreshold` + index `thresholdIdx`).
- **Repo**: `src/repos/warehouse-stock.repo.ts` (+ `updateLowThreshold`, `listAlerts`, `countAlerts`, type `StockAlertRow`, `lowThreshold` aggiunto al SELECT di `listByZoneId`).
- **Service**: `src/services/warehouse.service.ts` (+ `setLowThreshold`, `listAlerts`, `countAlerts`).
- **API**: `src/app/api/club/[clubSlug]/warehouse-stock/alerts/route.ts` (new GET), `src/app/api/club/[clubSlug]/warehouse-zones/[zoneId]/stock/[productId]/route.ts` (ext con PATCH parziale + lowThreshold).
- **UI**: `src/app/app/club/[clubSlug]/magazzino/MagazzinoTabsNav.tsx` (+ tab Alert), `src/app/app/club/[clubSlug]/magazzino/alert/{page,AlertListClient}.tsx` (new), `src/app/app/club/[clubSlug]/magazzino/zone/[zoneId]/ZoneDetailClient.tsx` (modale + colonna + badge), `src/components/warehouse/StockTransferModal.tsx` (refactor 3 modalità con discriminated union).
- **CSS**: `src/app/app/club/club.module.css` (`.catalogoHeader` + `.zoneDetailHeader` sticky).

**Verifica live (2026-06-01).** Smoke test OK su:
- Impostazione soglia da modale Default e soglia → riga in alert immediato se sotto.
- Click Rifornisci da Alert → modale inbound aperto con destinazione e prodotto fissati → trasferimento da centrale → riga sparisce dalla lista alert (torna sopra soglia).
- Scroll lungo Movimenti / Stock con tante righe → toolbar resta in cima.

**Decisioni propagate al `.md`:** Migration DB + regola funzionale fondante ("soglia per coppia prodotto-zona") → eccezione di [[feedback_roadmap_dual_format]] → propagazione immediata. I `.docx` al prossimo batch documentale, con capitolo "Alert scorta bassa".

### Step 19 — Reportistica magazzino (consumi periodo, slow movers, valore inventario) + esport CSV — 2026-06-01

**Contesto.** Quarto e ultimo pezzo del piano "terminiamo Magazzino" (vedi [[project_magazzino_trasferimenti]], [[project_magazzino_storico_movimenti]], [[project_magazzino_alert_soglia]]). Dopo Storico (Step 17) e Alert (Step 18), restava la domanda gestionale: **quanto consumo, cosa non si muove, quanto valgo a magazzino**. Step 19 introduce 3 report di sola lettura calcolati on-demand dai dati esistenti, con esport CSV Excel-friendly (BOM UTF-8, separatore `;`, virgola decimale).

**Decisioni.**
- **3 report, niente cache.** Volumi piccoli (un tenant ha al massimo qualche migliaio di righe `stock_movements` + qualche centinaio di righe `warehouse_stock`). Calcolo on-demand a ogni apertura tab/scarica CSV: nessuna tabella materializzata, nessuna view, nessun job notturno. Se in futuro un locale ha numeri dieci volte più alti si valuta caching, ma è speculativo finché non capita.
- **Consumi per periodo.** Aggregato di `stock_movements` con `type='ORDER_CONSUMED'`, raggruppato per (prodotto, zona) sul range date scelto dall'utente. Mostra quantità consumata, non valore (il prezzo è ancora futuro Pagina Menù).
- **Slow movers.** Stock con quantità residua > 0 e zero movimenti `ORDER_CONSUMED` negli ultimi N giorni (default 30). Ordinato per "fermo da" decrescente.
- **Valore inventario.** Snapshot della valorizzazione attuale `quantity × ultimo prezzo di carico` (da `stock_load_items.unit_cost_cents`). Pagina Menù futura potrà sostituire con prezzo di vendita per ottenere margine.
- **CSV Excel-friendly italiano.** Header `Content-Type: text/csv; charset=utf-8`, BOM iniziale, separatore `;` (Excel italiano), virgola decimale (`12,50` non `12.50`). Helper centralizzato `src/lib/csv-builder.ts` perché il pattern tornerà utile.
- **Niente PDF Step 19.** Il PDF "Report serata terminata" resta nello Step 16 (pianificato): è un report sul **singolo evento** chiuso, non sul magazzino aggregato.

**Architettura.**
- **Service**: `src/services/warehouse-reports.service.ts` con `getConsumption(tenantId, { from, to })`, `getSlowMovers(tenantId, { daysThreshold })`, `getInventoryValue(tenantId)`. Nessun side effect, query puramente di lettura.
- **CSV helper**: `src/lib/csv-builder.ts` → `buildExcelItalianCsv(headers, rows)`.
- **API**: `src/app/api/club/[clubSlug]/warehouse-reports/{consumption,slow-movers,inventory-value}/route.ts` — GET con query param di range/threshold, `?format=csv` per scaricare invece di JSON.
- **UI**: nuova tab "Report" in `MagazzinoTabsNav.tsx` + pagina `src/app/app/club/[clubSlug]/magazzino/report/{page,ReportListClient}.tsx` con 3 sezioni accordion-like e bottone "Esporta CSV" per ognuna.

**Stato modulo Magazzino a fine Step 19: ~95%.** Restano fuori solo: pagina Menù futura (sostituisce prezzo di vendita), reporting PDF magazzino oltre i CSV (eventuale), override zone per-serata (rimandato finché non chiesto da locale pilota).

**Decisioni propagate al `.md`:** nessuna migration DB, niente regole funzionali fondanti (solo lettura). Propagazione standard in batch a fine sprint (sia `.md` che `.docx`).

### Ondata 1 — UX fixes Magazzino + badge stato colorato Ordini Serata — 2026-06-01

**Contesto.** Mini-sprint UX raccolto durante il test guidato di fine Magazzino. Lista di micro-difetti che bloccavano la fluidità d'uso ma non meritavano uno Step intero ciascuno. Tutte le voci con foto di Omar a supporto.

**Voci chiuse.**
- **Cella "+N altri" cliccabile.** Nella tabella stock per zona, le righe con prodotto in più sotto-zone mostravano "+N altri" come testo morto. Ora apre un modale `StockDetailZonesModal` con la breakdown completa per zona.
- **Autocomplete prodotti su Nuovo carico.** L'autocomplete proponeva solo prodotti già in catalogo. Adesso include anche prodotti suggeriti da OCR su pack_size match, con badge confidence.
- **Modale Modifica Catalogo orizzontale.** Riordinati campi in grid 2 colonne (NOME + PEZZI PER CASSA affiancati, CATEGORIA + LITRAGGIO affiancati, FOTO/DESCRIZIONE/NOTE full-width). Tutta la modale ora ci sta in viewport senza scroll su laptop 13".
- **Walk-in rimosso da bottoni gestionali.** Era ancora visibile in alcune toolbar dopo lo spostamento in pagina dedicata.
- **Badge stato colorato Ordini Serata.** Tabella OrdiniSerataReservations: badge BOZZA grigio, INVIATO amber, LETTO blu (#6ad4ff), TERMINATO verde (#5ee08b), ANNULLATO rosso (#f87171). Stesso pattern del composer ordini, allineato a [[project_palette_v2]].

**Voce REVERTED.**
- **Thead sticky tabelle Magazzino.** Tentato `position: sticky` su `<th>`, ma bug noto Chrome con `border-collapse: collapse` faceva apparire l'header "in mezzo alle righe" durante lo scroll. Revert; sticky resta solo su toolbar (Step 18).

### Ondata 2A — Refactor flow Ordini su prenotazione: "Crea ordine" → "Ordini (N)" + lista per tavolo — 2026-06-01

**Contesto.** Il vecchio flow "Crea ordine" su una prenotazione faceva POST diretta della bozza e apriva il composer, nascondendo gli ordini esistenti per quel tavolo. Cameriere creava un secondo ordine "fantasma" quando in realtà ce n'era già uno aperto, perdeva visibilità sullo storico durante la serata, non poteva tornare facilmente su un ordine già inviato. Ondata 2A separa **lista ordini del tavolo** (read view per tutti) da **editing singolo ordine** (composer).

**Decisioni.**
- **Bottone "Ordini (N)".** Sostituisce "Crea ordine" in tutti i 3 entry-point (lista Elenco prenotazioni, vista Piantina, modale modifica prenotazione). Visibile sempre, anche a serata chiusa, per consultare storico. Il contatore N è calcolato server-side da `event_orders WHERE event_id=? AND reservation_id=?` e riempito in SSR su `page.tsx`.
- **TableOrdersListModal.** Nuovo componente `src/components/orders/TableOrdersListModal.tsx`. Mostra lista ordini del tavolo con badge stato colorato, totale, ora, creatore. Click su riga → apre `OrderComposerModal`. Bottone "+ Crea ordine" → POST bozza + apre composer. Chiusura solo via X / backdrop (non ESC se composer aperto, niente perdita dati).
- **autoCloseOnTransition.** Nuova prop di `OrderComposerModal`: dopo Invia/Letto/Terminato/Annulla il composer chiude e si torna alla lista, anziché restare aperto. Solo da TableOrdersListModal — il composer da Ordini-Serata standalone resta aperto come prima.
- **hideMarkActions.** Nuova prop di `OrderComposerModal`: nasconde i bottoni "Segna letto" / "Segna consegnato" nei footer INVIATO/LETTO. Separa il flusso cameriere (dalla Serata: solo creare/inviare) dal flusso gestionale (dalla pagina Ordini Serata: anche marcare). Ondata 2A passa `true` da TableOrdersListModal, `false` (default) da Ordini Serata.
- **Backend: filtro reservationId.** `event-orders.repo.ts:listByTenantAndEventId` esteso con `opts: { reservationId?: string }`. Nuova `countByEventGroupedByReservation` → `Map<reservationId, count>` per riempire il contatore N. Service: `countOrdersByReservation` wrapper. API `GET /event-orders?reservationId=...` accetta il filtro.
- **Dead code rimosso.** `SerataOrderComposerModal.tsx` e `EventOrderDraftModal.tsx` (più il suo test) eliminati: l'editing parte sempre da TableOrdersListModal.

**Bug fix laterali.**
- **"Ordini (5)" sbagliato.** Inizialmente `EventTavoliSection` bumpava `orderCountByRes[id] += 1` ad ogni `onChange` del composer. Ma `onChange` parte per OGNI transizione (setZone, addItem, send, markRead, ...) non solo per creazione: si arrivava a "Ordini (5)" con solo 2 ordini reali. Fix: rimosso bumping ottimistico, affidato a `router.refresh()` server-side.
- **Bottone "+ Crea ordine" font diverso.** Stile inline senza `fontFamily: "inherit"` → browser usava font UI di sistema invece di quello del body Tavò. Aggiunto `fontFamily: "inherit"`, `lineHeight: 1`, `letterSpacing: 0`.

**File toccati.**
- **Backend**: `src/repos/event-orders.repo.ts`, `src/services/event-orders.service.ts`, `src/app/api/club/[clubSlug]/event-orders/route.ts`.
- **Componenti nuovi**: `src/components/orders/TableOrdersListModal.tsx` (~483 LOC).
- **Componenti estesi**: `src/components/orders/OrderComposerModal.tsx` (+ `autoCloseOnTransition`, `hideMarkActions`).
- **Entry-point modificati**: `src/app/app/club/[clubSlug]/serate/[eventId]/page.tsx` (SSR count), `src/app/app/club/[clubSlug]/serate/[eventId]/EventTavoliSection.tsx` (bottone "Ordini (N)", mount TableOrdersListModal), `src/app/app/club/[clubSlug]/serate/[eventId]/SerataLiveMap.tsx` (sostituito SerataOrderComposerModal), `src/components/floor-plan/UnifiedVenueTableModal.tsx` (label "Crea ordine" → "Ordini").
- **Eliminati**: `src/app/app/club/[clubSlug]/serate/[eventId]/SerataOrderComposerModal.tsx`, `src/components/orders/EventOrderDraftModal.tsx`, `src/test/component/event-order-draft-modal.test.tsx`.

**Stato modulo Ordini a fine Ondata 2A: ~92%.** Restano: Pagina Menù vera (Ondata 2B, prossima), UI Storico ordini read-only post-chiusura serata (Step 16), filtraggio ruoli su bottoni transizione composer, cleanup automatico bozze walk-in non inviate.

**Decisioni propagate al `.md`:** nessuna migration DB, ma regola funzionale fondante ("la creazione di ordine passa sempre dalla lista del tavolo, mai più POST diretta") → eccezione di [[feedback_roadmap_dual_format]] → propagazione immediata. I `.docx` al prossimo batch documentale, con capitolo "Ordini su prenotazione: lista del tavolo".

### Ondata 2B — Pagina Menù v1 (Modello A: prodotto = voce menù) — 2026-06-02 (superato da 2C lo stesso giorno)

**Contesto.** Primo MVP della Pagina Menù come UI di gestione "sales" separata da "inventory" (Magazzino). Implementato con Modello A semplice: il prodotto del catalogo È la voce di menù; un solo prezzo (`products.default_price_cents`), flag `menu_visible` per scegliere cosa esporre al cameriere. Stesso giorno Omar ha chiarito che servono **menù multipli** (es. "Serata Normale" e "Serata Ospite" con prezzi diversi) → vedi Ondata 2C che ribalta il modello dati.

**Cosa è stato fatto e cosa è sopravvissuto.**
- Migration 0051 `products.menu_visible` (INTEGER NOT NULL DEFAULT 0) + index parziale → **resta in DB** ma non più letta da nessun consumer dopo 2C. Backfill 2C ha popolato `menu_items` partendo da questo flag, quindi era load-bearing per la transizione.
- Voce sidebar "Menù" tra Ordini e Magazzino in `ClubNav.tsx` + icona `IconMenu` in `NavIcons.tsx` → **conservata**.
- Pagina `/app/club/[slug]/menu` + `MenuListClient.tsx` (~700 LOC con toggle + modale Modifica + upload foto) → **rimpiazzata da `MenuPageClient.tsx`** in 2C.
- API `GET /menu` (lista raggruppata) + `PATCH /products/[id]/menu-visibility` → **eliminate in 2C** (sostituite da `/menus/*`).
- Composer ordini: `fetchStockForZone` passa `?menuVisibleOnly=1`, endpoint filtra `products.menu_visible=1` → **semantica riusata in 2C** ma ora il filtro è su `menu_items` del menù attivo, non sul flag.

**Lesson learned.** Il "Modello A vs Modello B" andava chiarito chiedendo "vuoi un solo prezzo per prodotto o menù multipli con prezzi diversi?" PRIMA di toccare migration. La domanda chiusa che ho fatto in 2B ("Modello A semplice oppure B con tabella separata?") era già la domanda giusta ma la formulazione non aveva evocato il caso d'uso "DJ ospite con drink premium" che ha reso evidente il bisogno di Modello B. Verbalizzare un caso d'uso concreto per ogni opzione, non solo l'astratto schema dati.

**Decisioni propagate al `.md`:** migration DB → eccezione [[feedback_roadmap_dual_format]] → propagazione immediata. La entry resta nel roadmap come **storia del modello v1**: non eliminarla, serve a capire perché 0051 esiste senza essere usata.

### Ondata 2C — Multi-menù (Modello B: tabelle `menus` + `menu_items`) — 2026-06-02

**Contesto.** Omar ha chiarito lo stesso giorno il vero requisito: il club ha N menù distinti (es. "Serata Normale" / "Serata Ospite") con prezzi e selezione prodotti diversi, ma **solo 1 attivo alla volta** sul composer ordini. Esempio operativo: Vodka Belvedere a €150 nel "Normale", €250 più drink premium aggiuntivi nel "Ospite". Modello A (un prodotto = un prezzo) non basta: serve la separazione "catalogo fisico" vs "listino di vendita parametrizzabile".

**Decisioni 2026-06-02.**
- **Attivazione globale per tenant**, non per serata. 1 solo menù `is_active=1 AND archived_at IS NULL` per tenant alla volta — enforced a DB con partial unique index. UI: bottone "Attiva" sostituisce automaticamente quello prima attivo in transazione. *Why:* per-serata aggiungerebbe UI extra in apertura serata + fallback per "serate aperte senza menù scelto"; con il vincolo "1 evento al giorno" il costo del cambio manuale è basso.
- **Soft archive** via `archived_at`. Un menù attivo non si può archiviare direttamente (errore `MENU_IS_ACTIVE` 409) — devi prima disattivarlo o attivarne un altro. *Why:* storia ordini referenzia `menu_items` (anche se via snapshot prezzo); meglio non rompere il grafo.
- **Prezzo SOLO da `menu_items.price_cents`**, niente fallback su `products.default_price_cents`. Il composer ordini esige che il prodotto sia in `menu_items` del menù attivo: niente menu_items, niente vendita. *Why:* pulizia. "Perché compare X nel composer se non l'ho messo in nessun menù?" è una domanda che non vogliamo dover spiegare.
- **`products.menu_visible` lasciato a DB** ma non più letto. Non rimosso per evitare migration extra (drop column SQLite = recreate table). Documentato come legacy nello schema.
- **Backfill nella migration 0052**: per ogni tenant con almeno un prodotto `menu_visible=1`, crea automaticamente un menù "Predefinito" attivo + voci da quei prodotti con prezzo = `default_price_cents`. Idempotente. Zero data loss durante il passaggio 2B → 2C.

**Modello dati.**

```sql
menus(id, tenant_id, name, description, is_active, archived_at, sort_order, created_at, updated_at)
  -- partial unique (tenant_id) WHERE is_active=1 AND archived_at IS NULL  → max 1 attivo per tenant
  -- partial unique (tenant_id, name) WHERE archived_at IS NULL            → nomi unici tra non archiviati

menu_items(id, tenant_id, menu_id, product_id, price_cents, sort_order, is_visible, created_at, updated_at)
  -- FK menu_id CASCADE   → archiviare/eliminare menù pulisce le voci
  -- FK product_id RESTRICT → un prodotto con voci in menù non si elimina hard
  -- UNIQUE (menu_id, product_id) → un prodotto compare al massimo 1 volta per menù
  -- CHECK (price_cents >= 0)
```

**Architettura.**
- **Repo nuovi**: `src/repos/menus.repo.ts` (`listByTenantId`, `getActiveByTenantId`, `findNonArchivedByName`, `activateMenuSync` SYNC transazionale, `setArchived`, `deactivateMenu`), `src/repos/menu-items.repo.ts` (`listByMenuId` joinato con products, `listByMenuWithZoneStock` per il composer ordini, `findByMenuAndProduct`, `listProductsNotInMenu` per il picker).
- **Service nuovi**: `src/services/menus.service.ts` (createMenu, updateMenu, activateMenu, deactivateMenu, archiveMenu, restoreMenu — con codici errore `MENU_NOT_FOUND` / `DUPLICATE_MENU_NAME` / `MENU_ARCHIVED` / `MENU_IS_ACTIVE`), `src/services/menu-items.service.ts` (addMenuItem, updateMenuItem, removeMenuItem — con codici `MENU_ITEM_DUPLICATE` / `PRODUCT_NOT_FOUND`).
- **API nuovi**: `GET/POST /api/club/[slug]/menus`, `PATCH/DELETE /api/club/[slug]/menus/[id]`, `POST/DELETE /api/club/[slug]/menus/[id]/activate`, `GET/POST /api/club/[slug]/menus/[id]/items`, `PATCH/DELETE /api/club/[slug]/menus/[id]/items/[itemId]`.
- **UI**: `src/app/app/club/[slug]/menu/page.tsx` (server SSR) + `MenuPageClient.tsx` (~900 LOC). Toolbar con dropdown menù + bottoni "+ Nuovo menù / Attiva / Disattiva / Archivia" + badge "Attivo" amber. Lista voci raggruppate per categoria con prezzo inline (onBlur PATCH) + toggle visibilità + bottone Rimuovi. Modale "Nuovo menù" (nome + descrizione). Modale "+ Aggiungi prodotto" (search + dropdown prodotti non in menù + prezzo prepopolato da `default_price_cents`).
- **Composer ordini** (`/api/club/[slug]/warehouse-stock?menuVisibleOnly=1`): query param semantica riusata, ma il filtro ora è JOIN `menu_items` del menù attivo + sostituzione `defaultPriceCents` con `menu_items.price_cents`. Se nessun menù attivo → errore `NO_ACTIVE_MENU` (409) con messaggio "Attiva un menù dalla pagina Menù".
- **Dead code rimosso da 2B**: `/api/club/[slug]/menu/route.ts`, `/api/club/[slug]/products/[id]/menu-visibility/route.ts`, `src/app/app/club/[slug]/menu/MenuListClient.tsx`. Il service `productsService.setMenuVisibility` + `listMenuGroupedByCategory` restano nel codice come dead code, non chiamati da nessuno; verranno rimossi nel prossimo batch di cleanup se non emergono use case.

**File toccati.**
- **DB**: `drizzle/0052_menus_and_menu_items.sql` (60+ LOC con backfill), `src/db/schema.ts` (2 nuove tabelle).
- **Backend**: 4 nuovi file repo+service, 5 nuovi file API route.
- **UI**: pagina + client rifatto.
- **Composer**: refactor di `src/app/api/club/[slug]/warehouse-stock/route.ts` (filtro per menù attivo + override prezzo).

**Stato moduli post-Ondata 2C.**
- **Menù**: nuovo modulo, **~95%** (manca: duplicate-menù wizard "copia da" + drag&drop ordinamento voci + audit log su attivazione, tutti rimandabili).
- **Ordini**: invariato ~92% — la dipendenza sul menù attivo è gestita lato composer con errore chiaro, non rompe nulla esistente.
- **Magazzino**: invariato ~95%.

**Decisioni propagate al `.md`:** migration DB + regola funzionale fondante ("1 menù attivo per tenant" + "prezzo SOLO da menu_items") → eccezione [[feedback_roadmap_dual_format]] → propagazione immediata. I `.docx` al prossimo batch documentale con capitolo "Menù multipli e attivazione".

### Ondata 3 — Pagina Ruoli: gestione membri club + matrice permessi visibile (pianificato, non ancora iniziato)

**Contesto.** Il sistema permessi esiste già a livello tecnico — tabella `memberships` con `role` enum (`owner | admin | manager | staff | cambusa | cassa | pr | customer`), costanti gate (`SERATA_OPERATIONAL_ROLES`, `RESERVATION_CREATE_ROLES`, `LIVE_TABLE_EDIT_ROLES`, `WRITE_ROLES`), permission check sparsi in service/API. Quello che manca è la **UI per il gestore del locale**: oggi non c'è alcuna pagina in `/app/club/[slug]/*` che permetta di vedere chi ha accesso al club, di invitare un nuovo membro, di cambiare ruolo a uno esistente, di revocare. Tutto avviene a database o tramite memberhip generate al momento della creazione club. Il numero "Staff" nella dashboard club è un count senza dettaglio.

**Esigenza del locale.** *"Ogni persona ha un ruolo diverso, non fanno tutti tutto."* Il PR deve poter creare prenotazioni per la sua lista, ma non aprire/chiudere serate. Il cassa deve poter chiudere il pagamento di un tavolo ma non eliminare il listino prezzi. Il barista (cambusa) deve poter marcare un ordine come consegnato, ma non modificare l'anagrafica prodotti. Oggi il gestore non ha modo di assegnare questi profili a un nuovo membro del team senza intervento tecnico.

**Scope proposto.**

1. **Pagina `/app/club/[slug]/ruoli`** (nuova voce in ClubNav, posizione "dopo Sedi" oppure dentro un menu Account+Team). Visibile solo a owner/admin/manager.
2. **Elenco membri attuali** — tabella card stile dashboard club con: foto/avatar, nome, email, ruolo (badge colorato per ruolo), scope (`ALL` / `LIMITED` con elenco sedi), data ingresso, ultima attività. Filtro per ruolo + ricerca per nome/email. Per gli owner viene mostrato il badge "Owner" non rimovibile.
3. **Invito nuovo membro** — modale "+ Invita persona" con campi: email (autocomplete su utenti esistenti se già registrati su Tavò), ruolo (select tra gli 8), scope (ALL di default, opzionale LIMITED con multiselect sedi). Email transazionale di invito con magic link `/invite/[token]` (nuovo endpoint + tabella `membership_invites` con scadenza 7 giorni).
4. **Cambio ruolo** — bottone "Modifica" su riga membro apre modale con select ruolo + scope. Owner non può downgradare se stesso (deve esserci sempre almeno 1 owner per tenant: hard check in service).
5. **Revoca** — bottone "Revoca accesso" → conferma → `memberships.revoked_at = now()`. Soft delete, lo storico azioni resta intatto. Non si può revocare l'ultimo owner.
6. **Matrice "Ruolo × Capability"** — pagina o tab "Cosa può fare ogni ruolo": tabella read-only con righe = ruoli (8), colonne = aree funzionali (Serate, Tavoli, Ordini, Magazzino, Sedi, ecc.), celle = check/cross. Serve al gestore per capire cosa concedere prima di invitare. Generata da una single source-of-truth in `src/lib/permissions/role-capability-matrix.ts` allineata alle costanti `*_ROLES` esistenti.

**Decisioni da prendere prima dell'implementazione.**

- **Granularità ruoli v1.** Restiamo sugli 8 ruoli già a schema (`owner | admin | manager | staff | cambusa | cassa | pr | customer`) oppure consolidiamo? Proposta: tenere gli 8 per non rompere logiche esistenti, ma in UI mostrare solo i 6 operativi al gestore (owner, admin, manager, cambusa, cassa, pr) — staff è troppo generico e customer non si invita (è il cliente finale che usa Customer Area).
- **Ruoli custom (LIMITED scope).** v1 supporta lo scope già a schema (`scope_type = LIMITED` + `scope_location_ids_json`)? Proposta: sì, ma UX minimale (multiselect sedi). Niente custom role builder (definire un ruolo nuovo con set capabilities a piacere) — sarebbe v2.
- **Invito email vs aggiunta diretta.** Se l'utente è già su Tavò: aggiunta diretta (membership creata subito, notifica in-app). Se non è registrato: email con magic link → registrazione + auto-accept membership. Proposta confermata.
- **Tabella `membership_invites` o riutilizzare `memberships` con stato pending?** Proposta: tabella separata `membership_invites(id, tenant_id, email, role, scope_*, token, expires_at, created_by_user_id, accepted_at, rejected_at, revoked_at)`. Migration nuova. Niente memberships fantasma con stato pending → evita join condizionali ovunque.
- **Audit log delle modifiche ruolo.** Ogni cambio ruolo / revoca / invito va in `audit_logs` con actor + before/after. Proposta confermata: la stessa infrastruttura usata da `event.service.ts`.

**Architettura proposta.**

- **DB.** Migration `0051_membership_invites.sql` con tabella + indici (`tenant_id`, `email`, `token unique`, `expires_at`).
- **Repo.** `src/repos/memberships.repo.ts` esteso + `src/repos/membership-invites.repo.ts` nuovo.
- **Service.** `src/services/memberships.service.ts` (esiste già? verificare) con `listByTenant`, `inviteByEmail`, `acceptInvite`, `changeRole`, `revokeMembership`, hard check su "almeno 1 owner".
- **API.** `GET/POST/PATCH/DELETE /api/club/[clubSlug]/memberships`, `POST /api/invite/[token]/accept`, `POST /api/club/[clubSlug]/membership-invites`.
- **Email.** Nuova `sendMembershipInviteEmail` in `src/lib/mailer.ts` con magic link.
- **UI.** Nuovo modulo `src/app/app/club/[clubSlug]/ruoli/` con `page.tsx`, `MembersListClient.tsx`, `InviteMemberModal.tsx`, `EditMemberRoleModal.tsx`, `CapabilityMatrixSection.tsx`.
- **Permessi gate.** Pagina Ruoli accessibile solo a `["owner", "admin", "manager"]` (manager può invitare ruoli ≤ proprio, non può creare altri owner/admin → enforcer in service).
- **Capability matrix source-of-truth.** `src/lib/permissions/role-capability-matrix.ts` con definizione strutturata `Record<Role, Record<Capability, boolean>>` derivata o allineata alle costanti `*_ROLES` esistenti. Test snapshot per evitare drift quando le costanti cambiano.

**Stato modulo Ruoli/Team al termine: ~100%** (modulo nuovo, parte da 0%).

**Decisioni propagate al `.md`:** entry "pianificata" — propagazione standard in batch a fine sprint (sia `.md` che `.docx`) quando l'implementazione partirà.

### Step 16 — Storico Ordini (Fase 4) + Report serata terminata (PDF) (pianificato, non ancora iniziato)

**Contesto.** Due esigenze accoppiate: (i) chiudere la Fase 4 di Ordini con la **UI Storico ordini read-only** (~150 LOC, già menzionata come residua nello Step 15-quater), (ii) dare al gestore una **vista report sulla serata terminata** + esportazione **PDF scaricabile** consultabile offline (consegna al locale, archiviazione fiscale, condivisione con il proprietario). Entrambe condividono lo stesso aggregato di dati e gli stessi vincoli di lettura su evento `closed`.

**Vincolo operativo.** Disponibile **solo per eventi con `status='closed'`** — coerente con Step 9/10 (serata chiusa = Panoramica only, no live operational actions). In `draft`/`scheduled`/`open` il bottone "Scarica report PDF" non compare. Niente report parziali "live" in questa fase (eventualmente in uno step successivo).

**Modello dati.** Nessuna nuova tabella necessaria — tutto già presente: `event_orders` + `event_order_items` (con snapshot `nameSnapshot`/`unitPriceCentsSnapshot` congelati all'INSERT riga, decisione spec 2026-05-17 → il report resta corretto anche se il prodotto viene rinominato o eliminato dopo la chiusura), `events`, `event_walkin_orders`, `event_reservations`, `warehouse_zones`. Nessuna migration. L'aggregato vive come **vista logica** calcolata on-demand dal service (nessuna materializzazione cache in v1 — volumi piccoli, serata = qualche centinaio di righe max).

**Architettura.**

- **Service `event-orders-report.service.ts` (new)**: `buildEventReport(tenantId, eventId)` con guard `requireClosedEvent(tenantId, eventId)` (nuovo helper) che ritorna `EVENT_NOT_CLOSED` se status ≠ closed. Aggrega in 1 sola transazione READ tutti i dati necessari. Output tipato `EventReport`:
  - **Header**: tenant (clubName, location), event (name, format, dateStart/dateEnd, durata effettiva minuti, currency, n° staff in serata via `event_staff` se esiste, altrimenti omesso).
  - **KPI**: `ordersTotal`, `ordersByStatus` (TERMINATO/ANNULLATO conteggiati separati), `ordersByType` (TABLE vs WALKIN), `tablesServed` (distinct `reservation_id` su ordini TERMINATO), `walkinCount`, `revenueCents` (somma `total_cents` ordini TERMINATO), `cancelledCount` + `cancelledRevenueCents` (revenue persa).
  - **Top prodotti**: `SELECT name_snapshot, SUM(quantity) qty, SUM(unit_price_cents * quantity) revenue FROM event_order_items WHERE order.status='TERMINATO' GROUP BY name_snapshot ORDER BY revenue DESC` (top 20 per UI, top 50 per PDF).
  - **Breakdown per zona**: stessa query GROUP BY `zone_id` (warehouse_zones.name + tipo: centrale/zona ordini).
  - **Lista ordini riga per riga**: ogni ordine TERMINATO/ANNULLATO con `id`, `orderType`, `reservationName` (snapshot prenotazione se TABLE, "Walk-in" se WALKIN), `zoneName`, righe (`nameSnapshot`, `qty`, `unitPriceCents`, `lineTotal`), `totalCents`, `status`, `cancelReason` se ANNULLATO, `createdAt`/`closedAt`.
  - **Timeline (opzionale, v2)**: bucket 30min con count ordini per fascia oraria. Fuori scope v1.
- **API**:
  - `GET /api/club/[clubSlug]/events/[eventId]/report` → JSON `EventReport` per alimentare la card "Report serata" in UI (rendering server component).
  - `GET /api/club/[clubSlug]/events/[eventId]/report.pdf` → streaming PDF (`Content-Type: application/pdf`, `Content-Disposition: attachment; filename="report-serata-${slug}-${dateStart}.pdf"`).
- **PDF rendering**: **`@react-pdf/renderer`** (server-side, supporto Next.js App Router via route handler). Layout dichiarativo, font custom (mantenere coerenza con tipografia palette v2: Inter o equivalente), tabelle native, paginazione automatica. Alternativa: `pdfkit` (più basso livello, più verbose). Decisione spostata a inizio sprint. Componenti PDF in `src/lib/reports/event-report-pdf/` (Header, KpiGrid, TopProductsTable, OrdersList, Footer con `tavoclub.it` + n° pagina).
- **Storico Ordini UI (Fase 4)** — Pagina `/app/club/[clubSlug]/cambusa/ordini-serata` con tab/filtro "Storico": elenco read-only tutti gli ordini della serata (TERMINATO + ANNULLATO), tabella con colonne `Ordine | Tipo | Tavolo/Walk-in | Zona | Totale | Stato | Orario`. Click riga apre `OrderComposerModal` in **modalità read-only** (riusa il modale esistente, prop nuova `readOnly: boolean` che nasconde toolbar/bottoni transizione/azioni qty e mostra solo header + righe + totale). Niente nuovo modale dedicato, niente duplicazione.
- **UI serata chiusa** — Pagina `/app/club/[clubSlug]/serate/[eventId]` quando `status='closed'`: nuova **card "Report serata"** sotto Panoramica con 4 KPI mini (Ordini, Tavoli serviti, Walk-in, Incasso) + bottone primary "Scarica report PDF" (outline soft amber, no glow, pattern `feedback_buttons_style`) + link secondario "Vedi storico ordini" → naviga a `/cambusa/ordini-serata?event=${eventId}&tab=storico`. La card non appare per `draft`/`scheduled`/`open`/`cancelled`.

**Decisioni di design.**

- **Snapshot vs live**: il report usa SEMPRE gli snapshot `name_snapshot`/`unit_price_cents_snapshot` delle righe ordine, mai i valori live di `products`. Se domani il prodotto viene rinominato "Vodka A → Vodka B" o eliminato, il report della serata di ieri resta corretto. Stessa filosofia di uno scontrino fiscale.
- **Ordini ANNULLATI inclusi nel report**: visibili come sezione separata con count + revenue persa + motivo. Utile per il gestore (capire quanti errori/ripensamenti ci sono stati). NON conteggiati nei KPI di revenue totale.
- **Lingua report**: italiano (UI gestionale Tavò). Locale `it-IT` per date (`DD/MM/YYYY HH:mm`) e numeri (`1.234,56 €`).
- **Currency**: usa `event.currency` (default EUR), formatter centralizzato `formatCents(value, currency)` riusato da OrderComposerModal.
- **Generazione PDF on-demand vs cache**: on-demand v1 (genera al click). Se volumi/tempi diventano problematici → cache in `event_reports` table con `generated_at` + invalidate su nuovo accesso ordini chiusi (raro post-close). Decisione spostata a quando emerge il problema (YAGNI).
- **Permessi**: stesso pattern di lettura ordini — `owner`/`manager`/`cassa` vedono e scaricano. PR no (non hanno accesso a ordini-serata oggi). Da confermare a inizio sprint.
- **Riusabilità**: l'aggregato `EventReport` è utile anche per Analytics futuro (aggregazioni cross-serata). Strutturare il service in modo da poterlo richiamare in batch su più eventId senza refactor.

**Stato modulo Ordini al termine dello Step 16: ~95%.** Resta filtraggio ruoli sui bottoni transizione del composer + cleanup automatico bozze walk-in non inviate a chiusura serata (entrambi non-blocchi-operativi).

**File previsti (high level, ~800-1000 LOC):**
- **Service**: `src/services/event-orders-report.service.ts` (new), helper `requireClosedEvent` in `src/services/events.guards.ts` (ext).
- **API**: `src/app/api/club/[clubSlug]/events/[eventId]/report/route.ts` (GET JSON), `src/app/api/club/[clubSlug]/events/[eventId]/report.pdf/route.ts` (GET PDF stream).
- **PDF**: `src/lib/reports/event-report-pdf/{index.ts,Document.tsx,Header.tsx,KpiGrid.tsx,TopProductsTable.tsx,OrdersList.tsx,Footer.tsx,styles.ts}` (componenti react-pdf).
- **UI Storico**: `src/app/app/club/[clubSlug]/cambusa/ordini-serata/OrdiniSerataStorico.tsx` (new), `OrdiniSerataReservations.tsx` (ext con tab "Attivi" / "Storico"), `OrderComposerModal.tsx` (ext con prop `readOnly`).
- **UI Serata chiusa**: `src/app/app/club/[clubSlug]/serate/[eventId]/page.tsx` (ext con card Report), `EventReportCard.tsx` (new component).
- **Test**: unit test su `buildEventReport` (snapshot stability, conteggi corretti, esclusione bozze, gestione ANNULLATI), smoke test PDF generation (header presente, tabelle non vuote, paginazione su >50 righe).

**Dipendenze**:
- `@react-pdf/renderer` (~1.5MB bundle, server-only — nessun impatto bundle client).
- Niente migration DB.

**Decisione propagazione doc:** Step 16 NON tocca il modello dati DB e non introduce regole funzionali fondanti → propagazione standard in batch a fine sprint (sia `.md` che `.docx`). Questa entry resta come "pianificato" finché non parte l'implementazione.

### Step 6 — Fully Completed (100%)

- **Functionality:** Introduced **Format** as organizational container per spec §8.2–8.3. Added `formats` table (id, tenant_id, name, description, created_at); added optional `format_id` to `events`. GET `/api/formats?tenantId=...` lists formats (ordered by name ASC); POST `/api/formats` creates format (owner/admin/manager). Event create accepts optional `formatId` (validated tenant-scoped in API and service); list and detail show Format. Create-event form has optional Format dropdown and “Aggiungi format” inline.
- **Hardening (completion pass):** (1) **DB:** Migration `0012_formats_tenant_name_unique.sql` — UNIQUE(tenant_id, name) on `formats`. (2) **Validation:** Format name required, trimmed, 2–80 chars; description optional, max 500 chars; empty/whitespace-only name rejected. (3) **Service-level tenant safety:** `createEvent` in `event.service.ts` validates that when `formatId` is provided, the format exists and `format.tenantId === payload.tenantId`. (4) **Duplicate format:** POST `/api/formats` checks for existing (tenant_id, name) via `findByNameAndTenantId` before insert and returns 409 `DUPLICATE_FORMAT_NAME`; try/catch on create as fallback for race; UI shows “Un format con questo nome esiste già”. (5) **GET /api/formats:** Results ordered by `name ASC`. (6) **Referential integrity:** Migration `0013_events_format_id_on_delete_set_null.sql` — recreated `events` table with `format_id` FK to `formats(id)` **ON DELETE SET NULL**; deleting a format sets `events.format_id` to NULL for affected rows; partial unique index `events_one_open_per_tenant` restored.
- **Key decisions:** Format is tenant-scoped only; `format_id` on events nullable; Event remains the Serata instance linked to optional Format.
- **Files:** `src/db/schema.ts`, `drizzle/0011_formats_and_event_format_id.sql`, `drizzle/0012_formats_tenant_name_unique.sql`, `drizzle/0013_events_format_id_on_delete_set_null.sql`, `src/repos/formats.repo.ts` (incl. `findByNameAndTenantId`), `src/repos/events.repo.ts`, `src/services/event.service.ts`, `src/app/api/formats/route.ts`, `src/app/api/events/route.ts`, Serate pages and clients.
- **Verification:** Format list/create API returns envelope; tenant isolation (formats and events scoped by tenant); RBAC (only owner/admin/manager create formats and pass formatId on event create); Serate list shows Format column; detail Panoramica shows Format when set; create form has Format dropdown and “Aggiungi format”; build passes; no regressions to event flow (draft default, open from scheduled, one-open-per-tenant).

**Verification (Step 6)**

- Format list/create API returns standard envelope `{ ok, data, requestId }`.
- Tenant isolation: formats and events scoped by tenant; formatId validated on event create (API and service).
- RBAC: only owner/admin/manager can create formats and create events with formatId.
- Serate list: Format column visible; create form has optional Format dropdown and “Aggiungi format”.
- Serate detail: Panoramica shows Format when event has formatId.
- No regressions: event creation (draft default), open/close (scheduled → open, one-open-per-tenant) unchanged.

**Smoke test checklist (Step 6 — hardening)**

- Format creation works (name 2–80 chars, description optional max 500).
- Duplicate format name (same tenant) rejected with 409 and message “Un format con questo nome esiste già”; UI displays the message.
- Cross-tenant format usage blocked (event create with formatId of another tenant fails; service and API enforce).
- Events can be created with or without format; events without format render correctly in list and detail.
- UI shows format correctly in list column and detail Panoramica; dropdown lists only current-tenant formats ordered by name.
- Event lifecycle unaffected (draft default, scheduled → open, one-open-per-tenant).
- GET /api/formats returns formats ordered by name ASC.

**Final completion (100%)**

- **Referential integrity:** Migration `0013_events_format_id_on_delete_set_null.sql`: `events` table recreated with `format_id REFERENCES formats(id) ON DELETE SET NULL`; data preserved; partial unique index `events_one_open_per_tenant` recreated. Deleting a format sets `events.format_id` to NULL for linked events.
- **Duplicate handling:** Explicit check before insert via `formatsRepo.findByNameAndTenantId(tenantId, trimmedName)`; 409 `DUPLICATE_FORMAT_NAME` returned without relying on DB error parsing; try/catch retained as fallback for concurrent inserts.
- **Final verification:** Format create; duplicate (same tenant) → 409; same name in different tenants allowed; event create with/without format; cross-tenant format blocked; delete format → events.format_id set to NULL; event lifecycle unchanged; UI list/detail/create correct.

### Temporary assumptions (unchanged)

- Session remains single-tenant; slug used for routing/layout only, not in session.
- Multiple-club users hitting `/app/club` or `/app/club/layout-request` go to `/app`; they can use the space switcher (or direct links) for a specific club.
- AppHeader (with space switcher) is shown on hub, personal, notifiche, etc.; it remains hidden on `/app/admin` and `/app/club` (admin and club layouts unchanged).

---

## 1. Map of what already exists

### 1.1 Routing and layout

| Area | Current routes / behaviour |
|------|----------------------------|
| **Public** | `/` (home), `/discoteche`, `/discoteche/[slug]` (club detail + PR lists), `/accedi`, `/registrati`, `/verifica-email` |
| **App shell** | `/app` as hub (no auto-redirect); single layout under `src/app/app/layout.tsx` with `AppHeader` |
| **Hub content** | Hub page: hero, then "I tuoi spazi" (Spazio personale card + club cards from memberships, links to `/app/personal` and `/app/club/[slug]`), then content cards. AppHeader includes a compact space switcher (personal + clubs from memberships); route/pathname is the source of truth for current context; switcher is navigation-only, no session/tenant mutation. |
| **Club area** | **Canonical:** `/app/club/[clubSlug]` (dashboard), `/app/club/[clubSlug]/serate` (event list), `/app/club/[clubSlug]/serate/[eventId]` (event detail), `/app/club/[clubSlug]/layout-request`. Layout resolves slug to tenant, requires membership; ClubNav uses slug for links. **Redirects:** `/app/club` and `/app/club/layout-request` to single-club slug route or `/app`. Club context from URL. |
| **Personal / account** | `/app/personal` exists (personal workspace landing). No `/app/account`, `/app/spaces`, or `/app/requests` yet. |
| **Admin** | `/app/admin`, `/app/admin/affiliations`, `/app/admin/layout-requests`, `/app/admin/clubs`, `/app/admin/users`, `/app/admin/floorplan-editor` (binario A — create/edit global layouts), `/app/admin/floorplan-library` (browse global layouts), `/app/admin/floorplan-templates` (templates). Admin layout with `AdminNav`. |

### 1.2 Auth and session

- **Login/register:** Email+password, double opt-in (pending signup → email verify → user + optional personal tenant). 2FA (TOTP) supported.
- **Session:** JWT in cookie `tavo_session`; payload: `uid`, `email`, `name`, `tenantId`, `role`. **Single tenant per session.** Platform admin: `tenantId: "system"`, `role: "admin"`.
- **Login behaviour:** Admin → redirect `/app/admin`. Otherwise first membership chosen (club preferred over personal); if no memberships, session is “customer” with `tenantId: "system"`.
- **APIs:** `/api/auth/login`, `logout`, `me`, `register`, `signup`, `email/verify`, `email/resend`, 2FA setup/verify/enable/disable. `/api/me/memberships` returns user’s tenants + slug/role.

### 1.3 Data model (schema)

- **Users:** `users`, `pendingUsers`, `emailVerificationTokens`; 2FA and lockout fields.
- **Tenants:** `tenants` (id, name, slug, type `club`|`personal`, status, plan). **Slug exists and is unique.**
- **Memberships:** `memberships` (tenantId, userId, role, scopeType, scopeLocationIdsJson, revokedAt). Roles: `owner`, `admin`, `manager`, `staff`, `cambusa`, `cassa`, `pr`, `customer`.
- **Locations:** `locations` (tenantId, name, timezone, address, settingsJson).
- **Public club:** `publicClubProfiles` (tenantId, slug, displayName, logoAssetId, isPublished).
- **Events:** `events` (tenantId, locationId, name, dateStart, dateEnd, status, visibility, currency). Status: `draft`, `scheduled`, `open`, `closed`, `cancelled`. **One-open-per-tenant invariant:** at most one event per tenant can have `status = 'open'`; enforced by service (`event.service.ts`) and by partial unique index `events_one_open_per_tenant` (migration `0010_events_one_open_per_tenant.sql`). **Event creation:** New events are created via POST `/api/events` (route in `src/app/api/events/route.ts`); service `createEvent` and repo `events.repo.create`; default status is `draft`. Opening an event is done only via POST `/api/events/[eventId]/transition`, preserving the invariant.
- **PR:** `prLists` (tenantId, locationId, eventId, name, visibility). `prListEntries` (tenantId, eventId, prListId, userId, guestName, pax, status: REQUESTED|APPROVED|REJECTED|CHECKED_IN|CANCELLED).
- **Access requests:** `accessRequests` (type AFFILIATE_CLUB | JOIN_CLUB, status PENDING|APPROVED|REJECTED|CANCELLED, targetTenantId, requestedRole, clubName, city, address, …).
- **Platform / invites / audit:** `platformAdmins`, `invites`, `auditLog`, `notifications`, `authChallenges`.

**Not in schema:** Serata (as separate entity from Event), magazzino (products, stock, locations), beverage recipes, comande, event–staff assignments, analytics aggregates.

### 1.4 Services and APIs

- **auth.service:** register, login, 2FA, email verify, `me`, personal workspace creation, etc.
- **requests.service:** `createAffiliateRequest`, `createJoinRequest`, `approveRequest`, `rejectRequest`, `listStaffAccessRequests`, `listPendingAffiliationRequests`, `getLatestAffiliationRequestForUser`.
- **pr.service:** `createEntry`, `approveEntry`, `rejectEntry`, `checkinEntry`, `findMySignup`, `joinPrList`.
- **public.service:** `listPublishedClubs`, `listClubs`, `getClubBySlug`, `listPublicEventsForClub`.
- **reservations.service:** Event-scoped table reservations for tavoli; uses Active Event resolver (`getActiveEventForTenant`, `requireActiveEventForTenant`), validates tenant/event/table ownership, and exposes list/create operations behind `/api/club/[clubSlug]/reservations`.
- **live-table.service:** Live operational state for tavoli per (tenant, event, table) in `event_table_live`; used by `/api/club/[clubSlug]/live-tables` (GET) and `/api/club/[clubSlug]/live-tables/[venueTableId]` (PATCH) to read and update live status, counts, PR name, notes, and payment summary during an open event.
- **event.service:** `createEvent(payload, actorUserId)` — creates a new event with default status `draft`, writes audit log `event.created`; `transitionEventStatus` — validates allowed event status transitions and enforces one-open-per-tenant; returns structured errors (`OPEN_EVENT_CONFLICT`, `INVALID_TRANSITION`, etc.).
- **invites.service:** create invite, accept by token (membership created).
- **Repos:** users, tenants, userTenants (memberships), **events** (create, findById, updateStatus, countOpenByTenantId, etc.), locations, pendingUsers, emailVerificationTokens, platformAdmins, pendingSignups, authChallenges, invites, notifications (read/update).

**API routes (summary):** auth (me, login, logout, register, signup, email verify/resend, 2FA), me/memberships, me/affiliation-status, me/notifications; **events** (GET list with `?tenantId=...`, POST create), **events/[eventId]/transition** (POST, status transition); **locations** (GET list with `?tenantId=...`); affiliations/request; requests/affiliate, requests/join; clubs/join; staff/requests (list, approve, reject), staff/pr-entries (approve, reject, checkin); admin/affiliations (pending, [id]/approve, [id]/reject); public/clubs, public/clubs/[slug], public/clubs/[slug]/events, public/pr-lists/[prListId]/entries; invites/accept; pr-lists/[listId]/me, pr-lists/[listId]/join; **club reservations and live tables** (`/api/club/[clubSlug]/reservations`, `/api/club/[clubSlug]/live-tables`, `/api/club/[clubSlug]/live-tables/[venueTableId]`).

### 1.5 UI components and behaviour

- **AppHeader (hub / shared routes):** Tavò logo, **compact space switcher** (dropdown: Spazio personale → `/app/personal`, club spaces from memberships → `/app/club/[clubSlug]`), Notifiche link, “Cambia account” (logout). Visible on hub, `/app/personal`, notifiche, etc. **Hidden on `/app/admin` and `/app/club`** — admin and club layouts unchanged; no switcher in those shells. Switcher is navigation-only; it does not mutate session or current-tenant state; label and context are derived from the current route/pathname only.
- **Club header:** “Tavò”, “Spazio affiliato”, “Torna all’area personale”.
- **ClubNav:** Dashboard, **Serate** (→ `/app/club/[clubSlug]/serate`), Richiesta piantina.
- **Serate list page:** `/app/club/[clubSlug]/serate` — lists events for the tenant with status badge (draft/scheduled/open/closed/cancelled), “Crea serata” button (owner/manager), open event (scheduled → open), close event (open → closed), link to detail. Create-event form (name, dateStart, dateEnd, locationId, visibility, currency) submits to POST `/api/events` and redirects to event detail.
- **Serate detail page:** `/app/club/[clubSlug]/serate/[eventId]` — event name, dateStart, dateEnd, status, visibility, currency; “Apri serata” (only when status is scheduled) and “Chiudi serata” (when open) for owner/manager; transitions via POST `/api/events/[eventId]/transition`. Tenant-scoped; no cross-tenant access.
- **Admin header:** “Tavò”, “Area amministrativa”, “Torna all’area personale”.
- **Notifiche page:** Lists in-app notifications (affiliation updates, etc.).
- **Affiliazione page:** Form + status (PENDING / APPROVED / REJECTED); uses `/api/affiliations/request` and `/api/me/affiliation-status`.
- **Layout request (club):** Form (venue name, city, request type, submission mode, notes); submit button disabled “a breve”.
- **Admin layout-requests:** Placeholder table (no backend for layout requests yet).
- **Admin clubs / users:** Placeholder tables (no data loading yet).

### 1.6 What does not exist

- **Routing:** No `/app/account`, `/app/spaces`, `/app/requests`. (Slug-based club routes and `/app/personal` in place.)
- **Shell:** Space switcher is in place in AppHeader (where header is visible). Sidebar that changes by context (hub vs personal vs club vs admin) not yet unified; role-based club home redirect not implemented.
- **Serate/Format:** **Format entity added (Step 6):** `formats` table, optional `format_id` on events; GET/POST `/api/formats`; Serate list shows Format column, create form has Format dropdown and “Aggiungi format”, detail Panoramica shows Format. **Serate UI in place:** list, detail, create, open/close; draft default; open only from scheduled; one-open-per-tenant; RBAC. No archive; no full dettaglio (5 sections); no calendar.
- **Piantine/tavoli:** Floorplan, tavoli, reservations, and live table state foundations now exist (floorplans, venue_tables, `table_reservations`, `event_table_live`), but there is still **no admin floorplan editor route**, no per-serata snapshot/duplication flow, no drag/drop live overrides, and no full Tavoli module beyond the current basic Tavoli + live map screens.
- **PR spec alignment:** Spec says one list per PR per event; current model is multiple lists per event, entries per list. No PR–reservation link (reservation.pr_id). No performance metrics.
- **Magazzino, beverage, comande, cambusa, cassa:** None.
- **Staff/event assignments:** No StaffMember / EventStaffAssignment model.
- **Analytics:** No module.
- **Push notifications:** Only in-app notifications exist; no push for Ordini/Cameriere/Manager.

---

## 2. Comparison against TAVO_SYSTEM_SPEC.md

| Spec section | Spec expectation | Current state | Gap / note |
|--------------|-------------------|---------------|------------|
| **§4 Application shell** | `/app` hub; personal workspace visible; sidebar per context; topbar with space switcher, title, notifications, user menu | Hub has personal + spaces list; `/app/personal` in place; **space switcher in AppHeader** (hub, personal, notifiche; hidden on admin/club); different headers per area (club/admin unchanged) | Unify topbar where possible; sidebar per context |
| **§5 Routing** | `/app`, `/app/personal`, `/app/account`, `/app/spaces`, `/app/requests`; `/app/club/[clubSlug]` and children; `/app/admin` and children including floorplans/editor | Club slug-based with redirects; `/app/personal` in place; hub shows spaces list; missing account, spaces, requests; admin missing floorplans/editor | Add account/spaces/requests if needed; add admin floorplans/editor |
| **§7 Sidebar club** | Dashboard, Serate, Tavoli, PR, Staff, Magazzino, Analytics, Impostazioni | ClubNav: Dashboard, **Serate**, Richiesta piantina | Add Tavoli, PR, Staff, Magazzino, Analytics, Impostazioni; “Clienti” excluded per spec |
| **§8 Serate** | Format + Serata; states Draft, Scheduled, Open, Closed, Cancelled; one Open per club; only Owner/Manager open/close; archive; chiusura con warning; modifiche limitate post-Closed | Events with draft/scheduled/open/closed/cancelled; **one-open-per-tenant enforced**; **Format added:** formats table, optional format_id on events; GET/POST formats API; Serate list/detail/create show Format. **Serate UI:** list + detail + create + open/close; transition API; open only from scheduled (UI aligned); **owner and manager only** (per §8.7; platform admin excluded) | Archive view; close warning + limited edits |
| **§10 Piantine** | Multiple floorplans per club; selection per serata; snapshot per serata; edit only in event context | No floorplan model or editor in repo | New module; can align with FLOORPLAN_TEMPLATE_LOGIC.md later |
| **§11–12 Tavoli / prenotazioni** | Tavoli from floorplan; states Free/Reserved/Occupied; payment separate; prenotazioni with per-person payment; walk-in → prenotazione rapida | None | New module |
| **§13 PR** | One list per PR per event; list entries (invitati); performance (invitati, entrati, conversione, tavoli, valore); PR on reservation, not on table | Multiple lists per event; entries; approve/reject/checkin; no performance; no reservation link | Add UNIQUE(event_id, pr_id) or equivalent; add performance metrics; later link PR to reservations |
| **§14–15 Ruoli / permessi** | owner, manager, pr, cameriere, cambusa, cassa; Owner ≠ Manager; one role per club; home club role-aware | Roles: owner, admin, manager, staff, cambusa, pr, customer (no cassa); “admin” used for platform; no role-based club landing | Add cassa; clarify admin vs owner; role-based redirect at `/app/club/[clubSlug]` |
| **§17 Dettaglio serata** | 5 sections: Panoramica, Tavoli, Liste PR, Staff, Note | Serate detail page with Panoramica-style fields (name, dates, status, visibility, currency); open/close actions | Add full 5 sections (Tavoli, Liste PR, Staff, Note) |
| **§18 Staff/assegnazioni** | StaffMember, StaffRole, EventStaffAssignment | None | New model + UI later |
| **§19 Push** | Push for Ordini, Cameriere, Manager | In-app only | Add push later |
| **§20–26 Magazzino / OCR / beverage / inventari / statistiche** | Central + bar + cambusa; OCR bozza + conferma; catalogo unico; categorie; ricette; comande; inventari; reintegro | None | New modules |
| **§27 Analytics** | Trend aggregati (serate, tavoli, PR, consumi) | None | New module |
| **§28 Admin** | Dashboard, Affiliazioni, Club, Utenti, Piantine richieste, Piantine/Admin editor | All except floorplan editor and real data for clubs/users/layout-requests | Add admin floorplans/editor; wire clubs/users (and layout-requests) to data |

---

## 3. Modules/features to preserve

- **Auth pipeline:** Registration (double opt-in), login, 2FA, email verification, session cookie, logout. No rewrite.
- **Session shape:** Keep `uid`, `email`, `name`, `tenantId`, `role`; extend later (e.g. current space slug for UX) without breaking existing consumers.
- **Tenants and slug:** `tenants.slug` is unique and used in public club URLs and memberships API; keep as source of truth for “club identity”.
- **Memberships and RBAC:** `requireMembership`, `requireRole`, `requireTenantRole`, `requireApproverRole`; keep and reuse for club-scoped APIs. Extend roles (e.g. cassa) in schema without removing existing ones.
- **Access requests:** AFFILIATE_CLUB and JOIN_CLUB flow (create, approve, reject, list pending, list staff, notifications). Full flow preserved.
- **PR lists and entries:** Create entry, approve/reject/checkin by staff; join by user; list by event/club. Keep API and service; evolve toward “one list per PR per event” where needed.
- **Public club and events:** `getClubBySlug`, `listPublicEventsForClub`, public clubs/events/PR list APIs. Used by `/discoteche/[slug]`; keep.
- **Invites:** Create and accept invite → membership. Keep.
- **Admin structure:** Layout, nav, dashboard, affiliations (with real approve/reject). Keep; add only new pages and data wiring.
- **Club area structure:** Layout, ClubNav, dashboard page, layout-request page. Keep; extend with slug and new nav items.
- **Hub page and affiliazione:** Keep; extend hub with “my spaces” and links to personal/clubs.
- **Notifiche:** Keep; extend for more types if needed.
- **Policies:** `requireVerifiedEmail` and any other policy helpers. Keep.
- **DB/repos:** All existing tables and repos; add new tables and migrations incrementally.

---

## 4. Gaps (concise)

1. **Routing:** No `/app/account`, `/app/spaces`, `/app/requests`.
2. **Shell:** Space switcher is in place in AppHeader (where header is visible). Remaining gaps: no unified “current space” indicator in topbar independent of route; no sidebar that switches by context (hub / personal / club / admin).
3. **Multi-club UX:** Session is single-tenant; no “switch space” that keeps page or falls back to dashboard.
4. **Serate/Event:** **Serate UI in place:** list, detail, create, open/close; **Format added (Step 6):** formats table, optional format_id, formats API, UI. Create defaults to `draft`; open only from `scheduled`; one-open-per-tenant enforced (service + DB). No archive; no full dettaglio (5 sections); no calendar.
5. **Sidebar club:** Dashboard and **Serate** and Richiesta piantina in ClubNav; missing Tavoli, PR, Staff, Magazzino, Analytics, Impostazioni.
6. **Roles:** Roles: owner, admin, manager, staff, cambusa, cassa, pr, customer; “admin” used for platform — align naming with spec (owner vs manager; platform admin separate).
7. **Role-based club home:** No redirect to PR/cameriere/cambusa/cassa area by role at `/app/club/[clubSlug]`.
8. **Piantine/tavoli:** No data model, no editor, no snapshot-per-serata, no tavoli or reservations.
9. **PR:** No “one list per PR per event”; no performance metrics; no link to reservations (reservation.pr_id).
10. **Magazzino, beverage, comande, cambusa, cassa, inventari, analytics:** All missing.
11. **Admin:** No floorplan editor route; clubs/users/layout-requests not wired to real data.
12. **Push:** Only in-app notifications; no push for Ordini/Cameriere/Manager.

---

## 5. Recommended implementation order (low risk)

Order is incremental: each step builds on the previous and avoids big-bang rewrites.

1. **Slug-based club routes (compat)** ✅ **Done**  
   - Canonical routes: `/app/club/[clubSlug]`, `/app/club/[clubSlug]/layout-request`. Layout resolves slug → tenant, requires membership.  
   - Redirects: `/app/club` and `/app/club/layout-request` → single-club slug route or `/app`. Only club tenants counted.  
   - **Risk:** Low. No change to auth or session shape; only routing and redirects.

2. **Hub: personal + spaces list** ✅ **Done**  
   - `/app/personal` added as personal workspace landing. Hub shows “I tuoi spazi”: Spazio personale card (→ `/app/personal`) and one card per club (→ `/app/club/[slug]`) from memberships.  
   - **Risk:** Low. Additive routes and UI; no auth/session change.

3. **Space switcher (topbar)** ✅ **Done**  
   - Compact space switcher added to shared `AppHeader`. Visible where AppHeader is shown (hub, personal, notifiche, etc.); hidden on `/app/admin` and `/app/club`. Navigation-only: no session or current-tenant mutation; route/pathname is the source of truth for label and context. Dropdown: Spazio personale (→ `/app/personal`) + clubs from memberships (→ `/app/club/[clubSlug]`).  
   - **Audit gaps addressed:** (1) **§4.7 Cambio spazio:** Club layout includes **ClubSpaceSwitcher**; `getSpaceSwitchHref(pathname, target)` preserves /serate and /layout-request when switching between clubs; event IDs not carried across tenants. (2) **§4.5 Page title:** AppHeader shows page title (getAppPageTitle) for /app, /app/personal, /app/notifiche.  
   - **Risk:** Low. UI + navigation only; session unchanged.

4. **Event status + one Open per club** ✅ **Done**  
   - **One-open-per-tenant invariant:** Each tenant can have at most one event with `status = 'open'`. Enforced in two layers: (1) Service: `transitionEventStatus` in `event.service.ts` validates allowed transitions and blocks opening a second event when one is already open; returns `OPEN_EVENT_CONFLICT` (API responds 409). (2) Database: partial unique index on `events(tenant_id) WHERE status = 'open'` in migration `drizzle/0010_events_one_open_per_tenant.sql`. Event status enum includes `scheduled`; transition API at POST `/api/events/[eventId]/transition` (**owner and manager only**, per spec §8.7).  
   - **Event creation flow:** POST `/api/events` (`src/app/api/events/route.ts`), `createEvent(payload, actorUserId)` in `event.service.ts`, `create(data)` in `events.repo.ts`. New events default to `status = 'draft'`; opening only via transition API. **RBAC:** Only **owner** and **manager** can create events and perform status transitions (platform admin is not a club operational role; see TAVO_SYSTEM_SPEC §8.7, §15.1–15.2). Seed script `scripts/seed-pr-list.ts` uses `draft` (no longer `open`).  
   - **Risk:** Low. Business rule + DB guard; no auth/session change.

5. **Serate UI (list + detail skeleton)** ✅ **Done**  
   - **Club navigation:** “Serate” added to ClubNav under `/app/club/[clubSlug]/serate`.  
   - **List page** (`src/app/app/club/[clubSlug]/serate/page.tsx`): Lists events for the tenant with status badge; “Crea serata” button; open event (scheduled → open), close event (open → closed); link to detail. Uses GET `/api/events?tenantId=...`, POST `/api/events`, POST `/api/events/[eventId]/transition`, GET `/api/locations?tenantId=...`.  
   - **Detail page** (`src/app/app/club/[clubSlug]/serate/[eventId]/page.tsx`): Event name, dateStart, dateEnd, status, visibility, currency; “Apri serata” (only when status is scheduled), “Chiudi serata” (when open); tenant-scoped.  
   - **Create event UI:** Inline form (name, dateStart, dateEnd, locationId, visibility, currency); POST `/api/events`; new events created with `status = "draft"`; redirect to event detail.  
   - **Verification (smoke test):** Events flow verified: list tenant-only; create → draft; detail tenant-scoped; open/close work; one-open-per-tenant conflict (409) handled; RBAC enforced (**owner and manager only** can create and open/close; platform admin cannot). **Stabilization:** UI shows “Apri” / “Apri serata” only for `scheduled` events (backend allows only scheduled → open).  
   - **Detail page (§17):** Explicit Panoramica section (heading + card) with format, sede (location name), date/time, stato, visibilità, valuta, and open/close actions; short note that Tavoli, Liste PR, Staff, Note will be available in future versions. No fake sections.
   - **Risk:** Low. New pages and UI; reuses existing APIs.

6. **Format (optional entity)** ✅ **Fully done (100%)**  
   - **Spec alignment:** Spec §8.1–8.3 requires Format + Serata; Format is “solo organizzativo”. Implemented: `formats` table (tenant-scoped), optional `format_id` on `events`.  
   - **APIs:** GET `/api/formats?tenantId=...` (list, ORDER BY name ASC), POST `/api/formats` (create format; owner/admin/manager; name 2–80 chars, description max 500; duplicate → explicit check + 409). POST `/api/events` accepts optional `formatId` (validated same-tenant in API and service).  
   - **UI:** Serate list shows Format column; create-event form has optional Format dropdown and “Aggiungi format” inline; duplicate format error shown; detail Panoramica shows Format when set.  
   - **DB:** UNIQUE(tenant_id, name) on formats (0012); **events.format_id** FK with **ON DELETE SET NULL** (0013: table recreated, data preserved, one-open-per-tenant index restored).  
   - **Risk:** Low. Additive schema and API; Event remains Serata; backward compatible (formatId nullable).

7. **Reservation system foundation (event-scoped Tavoli)** ✅ **Foundation in place**  
   - Establishes the core **Reservation** domain for tavoli, scoped to an event and a venue table.  
   - **Reservation entity:** `table_reservations` row with: reference to **event** (serata), reference to **venue table**, `guestName` (nome ospite), `pax` / people count, `notes`, timestamps, and a reservation `status`.  
   - **Reservation status:** roadmap-level model uses `draft`, `confirmed`, `cancelled` to describe the lifecycle; current implementation uses a simple `status` field (initial value equivalent to “confirmed” for operational use) and is ready to evolve toward the full tri-state model without breaking data.  
   - **Core behaviour:**  
     - Every reservation is linked to **one event** (via `eventId`), and to **one venue table** (via `venueTableId`).  
     - Reservations can be created either for the **currently open event** (using the Active Event resolver) or for an explicit `eventId` (historical / detail context).  
     - On creation, the reservation **initializes / updates** the corresponding live table row in the `event_table_live` layer (see Step 8) with people count and notes, and sets the live status to “reserved” / **PRENOTATO**.  
   - **Important domain clarification:**  
     - **Guest name** (`guestName`) and **PR name** (`prName`) are **distinct concepts**.  
       - Guest name = **customer / ospite** attached to the reservation.  
       - PR name = **promoter responsible for the table** in the live event context.  
     - A previous bug incorrectly copied `guestName` into `prName`; this has been fixed. The roadmap (and code) now guarantees that reservation guest names **do not** populate PR name automatically. Staff can set PR name explicitly in the live table view.  
   - **APIs and RBAC:**  
     - `src/services/reservations.service.ts` and `/api/club/[clubSlug]/reservations` expose reservation creation and listing, using the shared Active Event resolver (`getActiveEventForTenant`, `requireActiveEventForTenant`) for default context.  
     - Creating reservations is restricted to **owner** and **manager** via `RESERVATION_CREATE_ROLES`.  
   - **Risk:** Low. Additive schema + APIs; aligned with one-open-event invariant and ready for future expansion of reservation statuses.
  
8. **Live Event Table Context (event_table_live)** ✅ **Completed**  
   - Introduces the **live operational state** for tavoli during an **open event**, separate from reservations but linked to the same event and venue tables.  
   - **Data model (single source of truth):** `event_table_live` table with one row per `(tenantId, eventId, venueTableId)`, storing:  
     - `liveStatus` — operational status of the table for that event: **LIBERO** (`FREE`), **PRENOTATO** (`RESERVED`), **ATTIVO** (`ACTIVE`).  
     - `peopleCount` — current number of people at the table.  
     - `payersCount` — number of paying guests associated with the table.  
     - `paymentSummary` — short **payment note** (es. “contanti”, “carta”, “misto”).  
     - `prName` — name of the PR responsible for the table (if any).  
     - `notes` — free-form operational notes.  
     - Timestamps (`createdAt`, `updatedAt`) for auditing.  
   - **Relationship with reservations:**  
     - Reservations **do not duplicate** live state; instead, reservation creation **initializes** the live row by setting status to **PRENOTATO** / `RESERVED`, copying people count and notes into the live layer.  
     - After initialization, staff may adjust the live row **independently** from the reservation (e.g. change status to **ATTIVO**, adjust counts, payment notes, or PR name).  
     - The live table layer is therefore **separate from reservations** but kept in sync at key points (reservation creation, and manual staff edits during the serata).  
   - **Live operations (examples):**  
     - Mark a table as **ATTIVO** when guests are seated.  
     - Change `peopleCount` / `payersCount` as guests arrive or leave.  
     - Assign or change **PR name** without touching the reservation’s guest name.  
     - Add or update **notes** (e.g. bottle service details, special requests).  
     - Write **paymentSummary** notes (e.g. “contanti”, “carta”, “misto”) as a lightweight, non-POS payment trace.  
   - **Runtime access and UI:**  
     - Tavoli page under `/app/club/[clubSlug]/tavoli` now loads the active event, resolves the correct floorplan for the event’s location, and renders a **live floor map** overlayed with tavoli colored by status: LIBERO (green), PRENOTATO (amber), ATTIVO (gold).  
     - A compact **legend** on the map explains the meaning of the three colors.  
     - Clicking a table (for authorized roles) opens a compact edit panel where staff can adjust `liveStatus`, `peopleCount`, `payersCount`, `paymentSummary`, `prName`, and `notes`.  
     - Live state survives reloads; the map always reflects the latest `event_table_live` rows.  
   - **RBAC and safety:**  
     - Read access follows the existing club membership model.  
     - Editing live table state is restricted to **owner**, **manager**, and **cassa** via `LIVE_TABLE_EDIT_ROLES` and `requireTenantRole` in the PATCH route (`/api/club/[clubSlug]/live-tables/[venueTableId]`).  
     - Backend enforces tenant and event scope, and rejects edits when there is no active event or when the table does not belong to the tenant.  
   - **Table “merging” behaviour in V1:**  
     - There is **no real table merge model** in V1. The system **does not** create merged table entities or derived reservations.  
     - When two physical tables are used together during the event, staff simply:  
       - Move/arrange tables visually on the floor map (using the existing floorplan tools), and  
       - Update `peopleCount`, `payersCount`, and `notes` manually on the relevant live rows.  
     - Because the system uses a **visual floor map** as the primary operational tool, **positioning + counts + notes** replace the need for merge logic. This is a deliberate design choice for V1 to keep the live layer simple and robust.  
  
   **Verification / Smoke test (Step 8 — Live Event Table Context)**  
   - Create a reservation for the open event on a given tavolo; verify that:  
     - The reservation row is created with the correct event and venue table references.  
     - A corresponding `event_table_live` row exists or is updated with status **PRENOTATO**, matching people count and notes.  
   - Open the Tavoli page for the same club and event; confirm that:  
     - The floor map loads for the event’s location (or shows a clear fallback if no floorplan/tavoli exist).  
     - The reserved table appears as **PRENOTATO** (amber) in the live map.  
   - As **owner/manager/cassa**, click the table and:  
     - Change status to **ATTIVO**, adjust `peopleCount` and `payersCount`, and add a `paymentSummary` note (e.g. “carta”) and `prName`.  
     - Save and confirm that the live map updates immediately and persists after a page reload.  
   - Verify that **PR name is independent from guest name**:  
     - Create a new reservation with a guest name; confirm that the live row does **not** auto-fill `prName` with that guest name.  
     - Set `prName` manually in the live edit panel and confirm that it persists and is not overwritten by reservation changes.  
   - Confirm status transitions and safety rails:  
     - `LIBERO → PRENOTATO` (via reservation or manual change), `PRENOTATO → ATTIVO`, `ATTIVO → LIBERO` all work and preserve counts/notes appropriately.  
     - Unauthorized roles cannot change live state via the UI and receive 403/401 when calling the PATCH route directly.  
     - Tenant isolation and event scoping hold: editing a table in one club or event does not affect another tenant/event.

9. **PR: one list per PR per event**  
   - Model change or constraint: ensure one list per (event_id, pr_user_id) or (event_id, pr_entity_id).  
   - Migrate existing data if needed; adjust UI to “my list” for PR role.  
   - **Risk:** Medium. Schema/API change; do after slug and serate are stable.

10. **Piantine and tavoli (phased)** ✅ **Implemented via binario A**
    - Floorplan model + admin editor under `/app/admin/floorplan-editor` (global layouts in `global_floorplan_layouts`, edited via `FloorPlanTemplateEditor.tsx`); library under `/app/admin/floorplan-library`.
    - Club-side: request flow, approval, selection per location, materialization via `admin-floorplan-assignment.service` into runtime `floorplans` / `floorplan_objects` / `venue_tables`. Tavoli live + reservations on top (see Steps 7, 8, 11, 11.5).
    - **Note:** The alternative per-tenant layout domain (`floorplan_layouts`, Step 12A/12B/12C) was deprecated and removed on 2026-04-30 in favor of binario A.

11. **Role “cassa” and role-based club home**  
   - Use the existing `cassa` role in membership enum to drive role-specific landing and UIs; redirect `/app/club/[clubSlug]` to role-specific landing (dashboard vs PR vs cassa vs etc.).  
   - **Risk:** Low for redirect wiring; medium for new role UIs.

12. **Magazzino, comande, cambusa, analytics, push**  
    - After 1–11: implement per spec phases (catalogo, locations, OCR bozza, comande flow, inventari, analytics, push).  
    - **Risk:** High per module; do one domain at a time.

---


## 6. Next concrete implementation step

> **DEPRECATION NOTICE (2026-04-30) — Step 12A / 12B / 12C are removed.**
>
> The per-tenant layout domain described below in §6.1, §6.2, §6.3 (`floorplan_layouts`, `floorplan_layout_tables`, JSON publish flow, editor under `/app/admin/floorplans`) was a parallel binario ("binario B") to the actually-used floorplan system. After alignment with the product owner on 2026-04-30 it has been removed: 13 source files deleted, schema entries dropped, migration `0039_drop_floorplan_layouts.sql` added, all imports clean.
>
> **The live floorplan system ("binario A") is:**
> - **Editor UI:** `/app/admin/floorplan-editor` (create) and `/app/admin/floorplan-editor?layoutId=...` (edit), using `FloorPlanTemplateEditor.tsx`.
> - **Library:** `/app/admin/floorplan-library` for browsing existing global layouts.
> - **Storage:** `global_floorplan_layouts` table, schema `FloorPlanDocument` (`src/lib/floorPlanDocument.ts`).
> - **API:** `/api/admin/global-floorplan-layouts` (list/create/update/get), `/api/admin/floorplans/assignments` (assign global layout to club/location).
> - **Materialization to runtime:** `admin-floorplan-assignment.service` + `global-floorplan-materialization.service` produce per-club `floorplans` / `floorplan_objects` / `venue_tables` rows used by reservations and live tables.
>
> **Sections §6.1, §6.2, §6.3 below are kept for historical reference only.** Do not use them as a source for new implementation work.

**Steps 9, 10, 11, 11.5 are complete.** Event lifecycle, post-close hardening, floor plan request + capability gating, requests-only mode are in place. The floorplan editor + assignment flow is also live via binario A (see deprecation notice above).

**Next:** **Step 9 from §5** — PR one-list-per-event (model change: ensure one list per `(event_id, pr_user_id)` or `(event_id, pr_entity_id)`; data migration if needed; "my list" UI for PR role). Thereafter: editorial→operational bridge alignment between binario A and runtime, then §7 and the roadmap above.

---

### 6.1 Floorplan layout backend — current architectural status (DEPRECATED — historical)

The following backend capabilities are **completed and stable** and form the foundation for the editor UI (Step 12C):

- **Floorplan layout persistence** — Layouts are stored in `floorplan_layouts` with `layout_json` as the editorial source of truth; derived table rows in `floorplan_layout_tables` are synced on publish.
- **`floorplan_layouts` entity** — Id, tenant_id, version, status (draft | published | archived), name, layout_json, source_request_id, created_by_user_id, published_at, archived_at, created_at, updated_at. One published layout per tenant (DB partial unique index and service guard).
- **Draft / published states** — Drafts are editable; only one layout per tenant can be `published` at a time; publishing a new version archives the previous published layout.
- **Layout versioning** — Monotonically increasing version per tenant; clone creates a new draft with the next version.
- **Publish backend flow** — Atomic transaction: archive previous published (if any), set target to published, replace derived table rows from validated layout JSON, audit log entries. Service validates layout JSON (zod schema, unique zone/object ids, unique table labels, canvas bounds) before publish.
- **Tenant scoping** — All layout operations are tenant-scoped; admin APIs accept tenantId; club read-only route returns only the current tenant’s published layout.
- **API envelope consistency** — All routes return `{ ok, data | error, requestId }`; errors use structured `{ code, message, details }` where appropriate.
- **Service → repo architecture alignment** — Thin API routes; business logic in `floorplan-layouts.service.ts`; DB access in `floorplan-layouts.repo.ts` and `floorplan-layout-tables.repo.ts`; no business logic in repos.

The backend domain for floorplan layouts is **structurally stable enough for UI development**. The editor (Step 12C) will consume and produce layout JSON that conforms to the existing schema and APIs.

---

### 6.2 Deferred architectural pieces

The following systems are **intentionally not implemented yet**. They will be addressed in separate architectural steps after the editor and layout JSON are stable.

#### 6.2.1 Editorial → Operational bridge

The system that converts:

**published layout (JSON)** → **floorplans** → **floorplan_objects** → **venue_tables** → **runtime tables**

is **not implemented yet**.

This will be a **separate architectural step** after the editor produces stable layout JSON. See also `docs/FLOORPLAN_LAYOUT_DOMAIN.md`.

#### 6.2.2 Event snapshot system

The linkage:

**published layout** → **event snapshot** → **live event runtime tables**

does not exist yet.

This will be implemented in a later step once the layout JSON and object model are stable.

#### 6.2.3 Runtime table initialization from layout

Currently, runtime tables are **not automatically derived from layouts**. The existing `floorplans` / `floorplan_objects` / `venue_tables` domain (used by reservations and live tables) is populated via the template-assignment flow, not from `floorplan_layouts`.

Runtime table initialization from the published layout will be handled in the future by the event snapshot layer (or editorial→operational bridge).

---

### 6.3 Step 12C — Floorplan Editor UI (DEPRECATED — never implemented; superseded by binario A editor at `/app/admin/floorplan-editor`)

Step 12C introduces the **admin floorplan editor UI** as a **UI layer on top of the existing backend layout domain**. The editor must **adapt to the backend model** and **must not redefine the backend data model**. It consumes the existing APIs (GET/POST/PUT for layouts, POST publish, POST clone) and produces layout JSON that conforms to the validated schema (`src/lib/floorplan-layout-schema.ts`).

**Architectural note — layout JSON as editorial contract:** The **layout JSON schema is treated as the editorial contract** between the editor and the backend. Future systems (editor bridge, event snapshot, runtime tables) will depend on the stability of this JSON structure. For this reason, the editor must **adapt to the backend schema**, not redefine it.

Step 12C is split into the following implementation phases.

---

#### Step 12C.1 — Admin Editor Page Shell

**Goal:** Create the basic admin editor interface without implementing the full editor.

**Scope:**

- Admin editor page (e.g. under `/app/admin/floorplans` or equivalent, loading a draft by id or tenant).
- Load existing draft layout (GET layout by id, parse layout_json).
- Base canvas (viewport sized to meta.canvas, background from meta.background).
- Object selection (select an object from the layout; highlight on canvas).
- Properties panel (display/edit properties of the selected object where applicable).
- Save draft (PUT layout with updated layout_json).

**Out of scope for 12C.1:**

- Object creation tools (add table, bar, zone, etc.).
- Drag / resize / rotate interactions.
- Advanced canvas tools (zoom, pan, grids).
- Publish UI (publish button, confirmation, version display).
- Undo / redo.
- Snapping systems.
- Import/export.
- Runtime bridge or event snapshot integration.

This step is purely about **establishing the editor UI structure**.

---

#### Step 12C.2 — Object Creation

Introduce creation tools for layout objects:

- Add table (with shape, label, capacity, zone, position, size).
- Add bar.
- Add dancefloor.
- Add zone (meta.zones).
- Add text.

Objects are added to the layout JSON and persisted via the existing save-draft flow.

---

#### Step 12C.3 — Canvas Interactions

Introduce interactions:

- Drag (move object position).
- Resize (adjust w/h where applicable).
- Rotate (adjust rotation where applicable).
- Delete (remove object from layout).
- Duplicate (copy object with new id).

Objects become fully editable on the canvas; changes are written back to layout JSON and saved via the existing backend.

---

#### Step 12C.4 — Publish Flow UI

Add the UI layer for layout publishing:

- Publish button (calls existing POST …/publish API).
- Publish confirmation (e.g. modal or inline confirmation before calling publish).
- Version information (display current version, published-at when applicable).
- Draft / published state display (clear indication of whether the current layout is draft or the live published version).

This UI connects to the **existing publish backend**; no new backend behaviour is required for 12C.4.

---

## 7. Step 11 — Floor plan request + club capability gating

This step introduces the **first real operational constraint** in the Tavò system.

Until now the system allows clubs to create events and reservations even without a physical venue configuration. From this step forward, **clubs without a floor plan have limited capabilities.** This ensures that the live tables system always reflects a **real venue layout**.

### 7.1 Problem this step solves

Nightclubs differ radically in table structure. Examples: clubs with fixed VIP areas, clubs with movable tables, clubs with multiple zones, clubs without tables (dance-only venues). Because of this, **Tavò cannot auto-generate a correct table structure.** A **floor plan must first be approved**.

### 7.2 New concept: club capabilities

Introduce a concept of **club capabilities**. Example capabilities:

- `tables_live_enabled`
- `reservations_enabled`
- `pr_lists_enabled`

For V1 we only gate **`tables_live_enabled`**.

A club **without a floor plan** has **`tables_live_enabled = false`**.

### 7.3 Floor plan request system

A club must explicitly request a floor plan setup.

**Flow:** Owner / Manager → “Richiedi piantina” → system creates a **floor plan request**.

**Entity (conceptual):** `floor_plan_requests`

**Status:** `PENDING` | `APPROVED` | `REJECTED`

**Fields (conceptual):**

- `id`
- `tenant_id`
- `requested_by_user_id`
- `status`
- `notes`
- `created_at`
- `updated_at`

**Status lifecycle:** `PENDING` → `APPROVED`; `PENDING` → `REJECTED`.

### 7.4 Capability gating

If a club **does not have an approved floor plan**, the system must behave differently.

**Tavoli section:** Instead of the editor, show:

- *Questo club non ha ancora una piantina configurata. Richiedi la configurazione della piantina per attivare la gestione tavoli.*
- Button: **Richiedi piantina**

**Event live tables:** If `tables_live_enabled = false`:

- Live table features disabled
- Reservation → no table assignment
- Table board unavailable

### 7.5 After approval

When a floor plan is approved, the club can initialize **`venue_tables`**. These become the **source structure** for **live tables** when events start.

### 7.6 Step 11 deliverables

- **Domain:** Floor plan requests
- **Backend:** Request floor plan API; approval system (platform admin)
- **UI:** Request flow; gated Tavoli section; approval state visibility

### 7.7 Why this step matters

This step transforms Tavò from a **generic event CRM** into a **venue-aware operations system**. Everything after this step assumes a **real venue topology**.

### 7.8 Architectural note (important)

Do not confuse these three layers:

1. **Venue structure** — Logical definition of tables (`venue_tables`).
2. **Floor plan layout** — Visual placement of tables on the map (coordinates, rotation, zones).
3. **Live tables** — Runtime state of tables during an event (`LIBERO`, `PRENOTATO`, `ATTIVO`).

These must remain **separate concepts** in the architecture.
