# Cambusa / Ordini serata — Fase 0 (vocabolario errori, mapper HTTP, permessi)

## Dove stanno le cose

- **Codici errore canonici (nuovi):** `src/lib/cambusa/error-codes.ts` — oggetto `CambusaOrdersErrorCode` e tipo omonimo.
- **Codici errore prenotazioni (condivisi, layer neutro):** `src/lib/reservation-error-codes.ts` — es. `RESERVATION_NOT_FOUND_CODE` (importabile da lib, service, mapper senza `lib` → `services`).
- **Status HTTP per codice (mapper):** `src/lib/cambusa/http-status-for-code.ts` — funzione `getHttpStatusForAppErrorCode(code)`; include anche codici già usati da prenotazioni, live e contesto serata.
- **Risposta HTTP JSON da route:** `src/lib/cambusa/api-error-response.ts` — `nextResponseForServiceError`, `nextResponseForAppErrorCode` (wrapper su `jsonErrorStructured` in `src/lib/api-response.ts`).
- **Parser / shape envelope lato client:** `src/lib/structured-api-error.ts` — `parseStructuredApiError`, `ApiResultEnvelope` (solo typing/parse; **non** costruisce `NextResponse`).
- **Matrice permessi:** `src/lib/cambusa/permissions.ts` — `CambusaOperation`, `canPerformCambusaOperation`.

## Convenzione 403 (policy / autorizzazione)

Usa codici distinti in base a **chi** nega l’accesso, così client e log possono distinguere senza parsare il messaggio:

- **`FORBIDDEN`** — negazione “generica” di accesso al contesto tenant/club quando non serve un codice più fine (es. utente senza membership sul tenant).
- **`OPERATION_NOT_ALLOWED_ROLE`** — il ruolo membership non consente **questa operazione** (es. `canPerformCambusaOperation` nega, admin su API riservate a owner/manager).
- **`ROLE_NOT_AUTHORIZED`** — riservato a controlli espliciti “questo ruolo non è nella lista ammessa” se in futuro si separa dal caso precedente; oggi spesso equivalente a `OPERATION_NOT_ALLOWED_ROLE`: scegline uno per scenario e resta coerente nella stessa API.

Tutti mappano a HTTP **403** via `getHttpStatusForAppErrorCode`.

## Convenzione 404 (risorsa assente)

- **`NOT_FOUND`** — risorsa di routing “container” non risolta (es. club/slug inesistente) quando non esiste ancora un codice dedicato nel dominio; il messaggio chiarisce cosa manca.
- **`RESERVATION_NOT_FOUND`** (`RESERVATION_NOT_FOUND_CODE` in `reservation-error-codes.ts`) — prenotazione richiesta per id/slug club non esistente nel tenant.
- **`ORDER_NOT_FOUND`**, **`VENUE_TABLE_NOT_FOUND`**, **`EVENT_NOT_FOUND`**, ecc. — quando il dominio espone un tipo di risorsa preciso, **preferisci il codice specifico** così il client non dipende dal testo.

Tutti mappano a HTTP **404** quando gestiti dal mapper.

## Fallback del mapper (codice non mappato)

`getHttpStatusForAppErrorCode` con codice **non presente** negli switch/case restituisce **500**.

Motivo: un codice sconosciuto di solito indica **bug, typo o codice dimenticato nel mapper** — non va presentato come errore di validazione client (400), per non sporcare metriche e retry. In Fase 1, ogni nuovo codice emesso dai service va aggiunto esplicitamente al mapper con lo status corretto.

## Come usare il mapper in una route

1. Per errori noti con codice e messaggio (auth, validazione route): `nextResponseForAppErrorCode(code, message, requestId)` in `api-error-response.ts`.
2. Per risultati service con shape `{ ok: false, code, message, currentUpdatedAt? }`: `nextResponseForServiceError(result, requestId)`.
3. Non impostare lo status a mano per questi casi: deriva da `getHttpStatusForAppErrorCode`.

Riferimento già cablato: `src/app/api/club/[clubSlug]/reservations/[reservationId]/route.ts`.

## Come usare la matrice permessi

1. Risolvi membership (es. `requireMembership` in `src/lib/rbac.ts`).
2. Chiama `canPerformCambusaOperation(CambusaOperation.<OP>, { membershipRole, sessionUserId, orderPhase?, holdsDraftLock?, orderCreatedByUserId? })`.
3. Se `allowed === false`, rispondi con `nextResponseForAppErrorCode(perm.code, perm.message, requestId)`.

Ruoli DB reali: `owner`, `admin`, `manager`, `staff` (cameriere), `cambusa` (cambusiere), `cassa`, `pr`, `customer`.

L'operazione `MANAGE_TABLE_RESERVATIONS` replica `RESERVATION_CREATE_ROLES` (solo `owner` e `manager`) per le API prenotazioni esistenti.

## Aggiungere un nuovo codice errore

1. Aggiungi una costante in `CambusaOrdersErrorCode` (UPPER_SNAKE_CASE, stabile) **oppure** nel modulo neutro di dominio (es. `reservation-error-codes.ts` per codici solo prenotazioni).
2. Aggiungi il `case` in `getHttpStatusForAppErrorCode` (400, 401, 403, 404, 409 o 500). **Non** fare affidamento sul fallback 500 per codici noti.
3. Emetti solo il **codice** dal service; il messaggio non è identificatore.

## Aggiungere una nuova operazione in matrice

1. Aggiungi la chiave in `CambusaOperation`.
2. Implementa il ramo in `canPerformCambusaOperation` con predicati espliciti (stato ordine, lock, creatore, ruolo).
3. Riutilizza codici di negazione già definiti (`OPERATION_NOT_ALLOWED_ROLE`, `DRAFT_LOCK_HELD_BY_OTHER`, ecc.).

## Codici legacy

Codici come `RESERVATION_STALE_WRITE`, `NO_ACTIVE_EVENT` restano nei moduli di origine; il mapper li riconosce. `RESERVATION_NOT_FOUND` è centralizzato in `src/lib/reservation-error-codes.ts` e re-esportato da `reservations.service` per compatibilità.
