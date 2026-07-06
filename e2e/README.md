# Test E2E (Playwright)

Harness end-to-end che guida un browser vero attraverso i percorsi utente critici.
Complementare ai test d'integrazione (vitest), che coprono servizi e logica DB ma
non i punti di giunzione attraverso l'interfaccia reale.

## Prima volta (setup)

```powershell
pnpm install                 # installa @playwright/test (già in devDependencies)
pnpm exec playwright install # scarica i browser
```

## Eseguire

```powershell
pnpm test:e2e        # headless
pnpm test:e2e:ui     # interattivo (Playwright UI)
```

`global-setup.ts` seeda in modo idempotente l'utente e la serata "smoke" prima della
run. `playwright.config.ts` avvia da solo `pnpm dev` su `http://localhost:3000` (o
riusa un server già attivo). Cambia base URL con `E2E_BASE_URL`.

**Credenziali seed:** `smoke@tavo.local` / `SmokeTest-2026` (owner del club `smoke-club`, sede `sede-smoke`).

## Spec

- `smoke.spec.ts` — login → area autenticata. Se si rompe, l'app non è avviabile.
- `floorplan-flow.spec.ts` — apertura serata + sezione tavoli (lato club). Contiene
  lo skeleton `fixme` del flusso piantina completo (admin→assegna→materializza→prenota→live),
  da completare dopo aver seedato un platform admin (`pnpm make:admin <email>`) e confermato i selettori.

## Note

- **Isolamento dati:** oggi la run gira sul DB di sviluppo (`data/sqlite.db`). Per non
  sporcare i dati di sviluppo, in futuro puntare server + seed a un DB dedicato
  (es. `DATABASE_URL=file:./data/e2e.db` con migrazione + seed prima della run).
- I selettori marcati `TODO` vanno confermati/sostituiti con `data-testid` stabili
  quando si irrobustiscono le spec.
