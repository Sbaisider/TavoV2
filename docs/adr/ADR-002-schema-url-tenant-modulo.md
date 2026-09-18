# ADR-002 — Schema URL per tenant e modulo (D-03)

**Stato:** Accettato
**Data:** 18/09/2026 (deciso da Omar in sessione, entro la scadenza del 05/10/2026)
**Decisione della roadmap:** D-03 (§8 di `docs/TAVO_SYSTEM_ROADMAP.md`)

## Contesto

Il routing attuale è `/app/club/[clubSlug]` e `/api/club/[clubSlug]` (75 route API, 28
pagine): funziona per un solo verticale ma non scala a tenant multi-modulo (resort =
Hotel + Restaurant + Club) né alle pagine core condivise (team, sedi, billing, audit).
Il resolver di `withTenantRoute` (TS-1.2) va progettato oggi per lo schema definitivo,
anche se gli URL visibili cambiano solo in TS-6.1.

## Opzioni valutate

- **(a) `/app/t/[tenantSlug]/<modulo>` + `/api/t/[tenantSlug]/<modulo>`** — il tenant è
  il segmento primario, il modulo un segmento successivo; le pagine core vivono sotto
  `/app/t/[tenantSlug]/` senza modulo.
- (b) `/app/<verticale>/[slug]` — replica per verticale dello schema attuale; un tenant
  multi-modulo avrebbe N radici diverse e le pagine core nessuna casa naturale.
- (c) Sottodominio per tenant — pulito ma prematuro: certificati wildcard, cookie
  cross-subdomain, ambienti locali e PWA complicati; rivalutabile in Fase 2/3.

## Decisione

**Opzione (a).** `tenant → modulo` rispecchia il modello di licenza (il tenant compra
moduli), dà una collocazione unica alle pagine core e un resolver uniforme: il modulo
si ricava dal path in modo identico per ogni verticale.

## Conseguenze

- TS-1.2: `withTenantRoute` ricava il modulo dal path con una mappa compatibile sia con
  `/api/club/[clubSlug]/…` (oggi) sia con `/api/t/[tenantSlug]/<modulo>/…` (target).
- TS-6.1: spostamento degli URL con redirect 308 (pagine) e rewrite (API) coperti da
  `e2e/legacy-urls.spec.ts`; nessun URL cambia prima.
- La directory pubblica `/discoteche` e le pagine pubbliche non sono toccate da questa
  decisione.
