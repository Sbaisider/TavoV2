# ADR-001 — Tavo System: decisioni superate della documentazione V1 e scelte incorporate

**Stato:** Accettato
**Data:** 17/09/2026 (TS-0.4)
**Fonte di verità:** `docs/TAVO_SYSTEM_ROADMAP.md` (§7.2 e §8)

## Contesto

TavoV2 nasce come gestionale per discoteche documentato da `Tavo_Roadmap_Master.md`
v1.12 e `docs/TAVO_SYSTEM_SPEC.md` (spec V1). Con la trasformazione in Tavo System
(Core comune + verticali Club/Restaurant/Hotel + AI Gateway) diverse decisioni di quei
documenti sono superate. Questo ADR le elenca con la loro riconciliazione, così nessun
assistente AI o sviluppatore le riapplica per errore. I documenti storici sono
archiviati in `docs/legacy/club/` e la spec V1 resta valida SOLO per il dettaglio
funzionale del verticale Club.

## Decisioni superate (con riconciliazione)

| Decisione V1 superata | Riconciliazione Tavo System |
|---|---|
| Roadmap Master v1.12 "fonte di verità unica", `.docx` gemello sempre allineato | Archiviata in `docs/legacy/club/`; unica fonte `docs/TAVO_SYSTEM_ROADMAP.md`; `.docx` solo su richiesta |
| Spec §32/§34: decisioni vincolanti e istruzioni agli assistenti AI (Cursor) | Decisioni superate qui; regole per Claude Code in `CLAUDE.md` |
| Modello a "tre mondi" (personale, club, admin), routing `/app/club/[clubSlug]` | Core + verticali + client; routing `/app/t/[tenantSlug]/<modulo>` in TS-6.1 con 308 e rewrite |
| `tenants.type` `club`/`personal`, tenant personale a ogni signup | Tenant = unità di licenza con piano e moduli (TS-1.1); `personal` e `customer` non migrati in PG; area personale su `user_id` (TS-3.2) |
| Piani di abbonamento rimandati a fine sviluppo; piantina "premium" dedotta dai dati | Entitlement subito con `source = manual` e feature `club.floorplan` (TS-1.1); Stripe in TS-5.5 |
| SQLite fino al pilota, poi Turso, Postgres oltre 5 locali ("1-2 settimane") | PostgreSQL prima del go-live (TS-3, 7 settimane); libsql solo passo tecnico intermedio |
| Motore OCR da scegliere + chiamata diretta ad Anthropic nel dominio | Tutto tramite AI Gateway (TS-2); modello scelto con eval set; AI locale in TS-9.4 |
| "Modulo Clienti fuori dalla V1" | CRM core con consensi in TS-6.3, prima di Restaurant |
| Spec §14: ruoli solo club, un ruolo per club, tenant-admin = admin | Claim `pa` separata (TS-0.1); ruolo core + ruolo modulo e `admin → manager` in TS-5.3 |
| Spec §35.11 "una sede = una piantina" | Multi-stanza già a schema (`0065_floorplan_multiroom`, ora in baseline); UI serata in TS-2.3 |
| Desktop Electron che incapsula la webapp; un'unica app Expo | PWA + kiosk `/dispositivo`; ADR dedicato in TS-5.5; App Staff (TS-9.2) separata dall'App Clienti (TS-9.3) |
| Pagamenti e integrazioni dopo la v1.0 | Billing e pagamenti Core (TS-5.5, TS-7.4); integrazioni TS-8.4/TS-9.3 |
| Posizionamento "sistema operativo per la nightlife"; `tavoclub.it`/`tavo.app`; sito vetrina separato | Piattaforma hospitality (TS-4.4, TS-6.4); dominio unico entro 04/01/2027 (D-08); web-public unificato in TS-9.1 |
| `/apps`, `/packages`, `/modules` separati dall'inizio | Fase 1: moduli in `src/modules` nell'unica app; estrazioni in TS-9.1/Fase 2 (G-23) |
| Nomi tabella con prefisso (`club_events`) in un unico DB | `pgSchema` (`club.events`, `platform.users`) al cutover PG; separazione fisica in TS-10.2 |
| SSE single-instance; auth solo JWT in cookie | SSE con Redis pub/sub (TS-6.5); revoca JWT ovunque (TS-0.1); sessioni e bearer (TS-9.1) |
| Definition of Done in 10 punti | Estesa nel §9 della roadmap (campi standard, modulo inattivo = 403, matrice di sicurezza, AI via gateway, CI verde, log strutturati) |

## Scelte già incorporate nel piano (riapribili solo con un nuovo ADR)

- Permessi e ruoli di sistema definiti in codice; tabelle `roles`/`role_permissions` solo per ruoli custom enterprise (TS-10.3).
- Licenza dei moduli sul tenant, con `vertical` opzionale sulla sede.
- Tenant `personal` e ruolo `customer` non migrati.
- Timestamp `timestamptz` esposti come stringhe ISO.
- Test su PGlite più job settimanale su Postgres reale.
- Soft delete solo sulle entità di business.
- RLS attivata dopo la stabilizzazione su PG e prima del secondo tenant.
- Moduli in `src/modules` dentro l'unica app per tutta la Fase 1.
- Interfaccia solo in italiano, con etichette e vocabolario centralizzati per modulo.

## Conseguenze

- Qualsiasi PR che reintroduce una decisione della colonna sinistra va respinta citando questo ADR.
- Le decisioni ancora aperte (D-01…D-15) vivono nel §8 della roadmap; alla chiusura ognuna produce un ADR dedicato in `docs/adr/`.
