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

`global-setup.ts` ricrea a ogni run il DB dedicato `data/e2e.db` dalle migrazioni e
lo seeda in TypeScript (TS-0.2). `playwright.config.ts` avvia un server dedicato su
`http://localhost:3210` con `DATABASE_URL=file:./data/e2e.db`: il DB di sviluppo
`data/sqlite.db` non viene mai toccato. Cambia base URL con `E2E_BASE_URL`.

**Credenziali seed:** `smoke@tavo.local` / `SmokeTest-2026` (owner del club `smoke-club`,
sede `sede-smoke`); `pa-smoke@tavo.local` / `SmokeTest-2026` (platform admin).

## Spec

- `smoke.spec.ts` — login → area autenticata. Se si rompe, l'app non è avviabile.
- `floorplan-flow.spec.ts` — apertura serata + sezione tavoli (lato club). Contiene
  lo skeleton `fixme` del flusso piantina completo (admin→assegna→materializza→prenota→live),
  da completare in TS-2.3 (il platform admin `pa-smoke@tavo.local` è già nel seed).

## Note

- I selettori marcati `TODO` vanno confermati/sostituiti con `data-testid` stabili
  quando si irrobustiscono le spec (TS-2.3).
