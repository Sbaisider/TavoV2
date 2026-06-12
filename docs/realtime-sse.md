# Realtime multi-client serata (B.9) — SSE

**Implementato:** 12 giugno 2026. Prerequisiti dall'analisi (docs/multi-client-sync-strategy-analysis.md): patch semantics non distruttiva (Task 5.3) e guard ottimistica `expectedUpdatedAt` (Task 5.4) — entrambe già in produzione prima di questo layer.

## Architettura

```
Tablet A ── PATCH /reservations/:id ──► route ── service (5.3/5.4 guard) ── DB
                                          │ successo
                                          ▼
                                   publishSerataSync(tenantId, eventId, domains)
                                          │ (bus in-memory, src/lib/serata-sync-bus.ts)
                                          ▼
Tablet B ◄── SSE `sync` ── GET /api/club/[slug]/serata-stream?eventId=...
   │
   ▼ SerataRealtimeBridge: debounce 300ms → CustomEvent SERATA_LIVE_SYNC / SERATA_RESERVATIONS_SYNC
   ▼ SerataLiveMap + EventTavoliSection: refetch (stesso meccanismo della sync intra-tab)
```

Modello **segnale → refetch**: il messaggio `sync` trasporta solo `{ eventId, domains, ts }`, mai dati. Niente merge client-side; la verità resta il GET successivo, protetto dalle guard ottimistiche per le scritture. Coerente con la decisione §7 dell'analisi (no server-side merge).

## Componenti

| Pezzo | File | Note |
|---|---|---|
| Bus pub/sub | `src/lib/serata-sync-bus.ts` | In-memory su `globalThis` (sopravvive a HMR). Canale = `tenantId:eventId`. Domini: `reservations`, `live`, `tables`, `orders` (riservato a D.11). |
| Route SSE | `src/app/api/club/[clubSlug]/serata-stream/route.ts` | Auth: `requireAuth` + `requireMembership` (come GET live-tables) + verifica evento del tenant. Eventi: `connected`, `sync`, `hb` (25s). `retry: 3000` per la riconnessione nativa di EventSource. |
| Publish | Route di mutazione: POST/PATCH/DELETE reservations, PATCH live-tables (skip su `noOp`), POST live-tables | Dopo il successo del service. PATCH live emette `reservations` solo se il sync gate (ADR-LIVE-RES-SYNC-001) è scattato; POST live-tables emette anche `tables` (nuovo tavolo walk-in → il bridge fa `router.refresh()` perché la geometria arriva dai props server). |
| Bridge client | `src/app/app/club/[clubSlug]/serate/[eventId]/SerataRealtimeBridge.tsx` | Montato in page.tsx serata. Coalizza eventi ravvicinati (300ms) e dispatcha gli stessi CustomEvent della sync intra-tab: zero modifiche ai componenti consumer. |
| Freshness | `src/lib/serata-stream-status.ts` | Heartbeat &lt;40s ⇒ stream fresco. Il polling 12s di SerataLiveMap resta come **watchdog**: salta i fetch finché lo stream è fresco, riprende da solo se SSE cade. |

## Vincoli e estensioni

- **Single instance**: bus in-memory valido finché l'app gira su un solo processo Node (stesso vincolo di SQLite e rate-limit.ts). Multi-istanza ⇒ sostituire il transport del bus con Redis pub/sub mantenendo le firme `subscribe/publish`.
- **D.11 (ordini cameriere ↔ cambusa)**: il dominio `orders` è già previsto dal tipo; basta `publishSerataSync(tenantId, eventId, ["orders"])` nelle route ordini e un listener nel bridge/vista cambusa.
- **L.9 (mobile RN)**: EventSource non è nativo in React Native; riusare la route SSE con un polyfill (es. `react-native-sse`) o fallback polling.
- **Self-echo**: il client che ha mutato riceve anche lui l'evento e rifà un fetch ridondante (idempotente). Accettato per semplicità; filtrabile in futuro con un header client-id.

## Test

- `src/test/unit/serata-sync-bus.test.ts`: consegna, isolamento tenant/evento, unsubscribe idempotente, listener che lancia non blocca, scenario multi-tablet.
- Verifica manuale consigliata: due browser/tab autenticati sulla stessa serata → mutazione da uno, l'altro si aggiorna entro ~1s senza attendere il polling.
