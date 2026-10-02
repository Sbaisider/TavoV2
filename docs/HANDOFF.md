# HANDOFF — Tavo System (aggiornato 02/10/2026)

Punto di ripresa per una nuova chat. Le regole permanenti sono in `CLAUDE.md` (caricato
in automatico); la fonte di verità su architettura e sequenza è `docs/TAVO_SYSTEM_ROADMAP.md`.
Questo file dice solo: dove siamo, cosa è aperto, e le trappole operative imparate sul campo.

## Dove siamo (scaletta)

| Fase | Stato |
|---|---|
| TS-0 Messa in sicurezza, test, fonte di verità | 95% — aperti solo LOI pilota e decisione GitHub Pro/repo pubblico (branch protection) |
| TS-1 Core nel monolite (entitlement, wrapper route, confini) | **100%**, tag `club-v1.13.0` (un mese in anticipo) |
| TS-2 AI Gateway + Club pronto per il pilota | **95%**, tag `club-v1.14.0` — TS-2.1/2.2/2.3/2.4 tutte mergiate (PR #11–#14). Unico aperto: eval OCR ≥85%, servono i 30 DDT reali del pilota |
| TS-3 PostgreSQL | Non iniziata (prossima epica di piano: TS-3.1) |
| TS-4 Cloud UE e go-live | Non iniziata — milestone M1: prima serata reale 27/02/2027 |

Extra fuori scaletta già fatti: demo in modalità produzione (`pnpm demo`, 3-7 ms),
fix landing platform-admin (PR #7), triage pilota registrato (§7.1 roadmap),
dashboard operativa + pagina Guida + benchmark Plateform (PR #15).

## Pilota (Omar, Bohemia) — contesto operativo

- Bars reali: BAR MAIN, BAR MUSA, BAR TOKYO (mai usato), CAMBUSA (sorgente tavoli, non bar;
  mai destinataria automatica delle distinte — riconosciuta per nome).
- DDT 2568 (Nobis SRL) caricato: 38 prodotti, 7 categorie, 1.964 pezzi. Il pack=6 del
  Derby Blu è un'assunzione da confermare col pilota.
- Verdetto UX scritto (02/10/2026): «non intuitivo, anni 2000» → registrato nella scheda
  TS-6.4 come requisito del redesign. Benchmark indicato dal pilota: Plateform
  (plateform.app, prenotazioni/CRM ristoranti) → rilevante per TS-6.3 (CRM) e TS-7 (Restaurant).
- Il pilota NON usa ancora gli ordini ai tavoli: il consumo reale emerge dalle conte
  d'inventario. Per questo le proposte d'ordine contano anche le rettifiche
  INVENTARIO/ROTTURA/OMAGGIO (mai ERRORE_CARICO).

## Input che aspettiamo da Omar (bloccano pezzi specifici)

1. **30 DDT reali** → eval OCR ≥85% (criterio TS-2.2 aperto) + parser per fornitore (TS-5.1).
2. **LOI pilota** (TS-0.4) e decisioni D-01/D-02/D-04.
3. **GitHub Pro o repo pubblico** → branch protection.
4. **Screenshot di Plateform/app che gli piacciono** + lista dei punti dove perde tempo → redesign TS-6.4.
5. Consenso AI in Impostazioni → AI + `ANTHROPIC_API_KEY` nel suo `.env` (riga 86 di
   `.env.example`): senza questi l'OCR e il par-adjust non partono. Al 02/10 mai concessi
   (verificato: `tenant_ai_settings` vuota, zero righe in `ai_requests`).

## Trappole operative (imparate a caro prezzo)

- **Mai buildare `.next` con un server attivo**: usare `NEXT_DIST_DIR=.next-build pnpm build`
  e poi cancellare la cartella. La demo usa `.next` di default: stop server → build → start.
- Demo = launch.json `tavo-demo` (`next start -p 3000`, DB `data/sqlite.db`); gli E2E usano
  porta 3210 e `data/e2e.db` (ricreato a ogni run, utente `smoke@tavo.local`). Per audit UI
  autenticati usare il server E2E, mai le credenziali del pilota.
- Il dev server riscrive `next-env.d.ts` e `tsconfig.json`: `git checkout --` prima dei commit.
- `| tail` maschera gli exit code: controllare sempre l'esito vero dei comandi.
- Zombie node su una porta: `Get-NetTCPConnection -LocalPort N` + `Stop-Process` da PowerShell
  (i flag di taskkill si rompono in Git Bash).
- ESLint flat config: stessa regola in più oggetti = vince l'ultimo; `**/` dentro un commento
  a blocchi lo chiude (già morso due volte).
- Gli helper structured-outputs dell'SDK Anthropic richiedono schemi **zod/v4**; il gateway
  resta agnostico via `OutputSchema<T>` strutturale.
- better-sqlite3 è compilato per il Node del progetto: script CLI con `pnpm exec tsx` da
  dentro il repo, non con il node globale.
- PR: monitor auto-fix per ogni PR (`ccd_pr set_monitor`); merge solo a CI verde; mai
  auto-merge. Pattern consolidato col pilota: ogni «vai con TS-x.y» autorizza l'epica
  intera, merge a CI verde incluso; i tag si mettono a fine epica come da scheda.
- Il pilota scrive in italiano colloquiale e vuole risposte concrete: niente domande
  multiple, una raccomandazione secca; registrare ogni suo verdetto scritto in roadmap.

## Come riprendere il lavoro

1. `git checkout main && git pull`.
2. Prossima epica di scaletta: **TS-3.1** (data access async). Prima di iniziare rileggere
   la scheda in roadmap e il §9 (Definition of Done).
3. Se il pilota chiede modifiche/migliorie UX: branch `fix/…`, registrare il feedback in
   roadmap (scheda TS-6.4 o §7.1), implementare, matrice per ogni route nuova, PR, merge a verde.
4. Comandi di verifica: `pnpm typecheck && pnpm lint && pnpm test:integration` durante il
   lavoro; `pnpm build` pre-PR; `pnpm test:e2e` a chiusura epica; con migrazioni
   `pnpm db:backup` (dati reali) → `pnpm db:migrate` → `pnpm db:verify`.
