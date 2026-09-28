# Eval OCR DDT — REPORT (provvisorio)

Stato: **provvisorio** — i 30 DDT reali anonimizzati arriveranno dal pilota
(richiesta già nella LOI, vedi rischio in TS-2.2). Fino ad allora l'eval gira
sui DDT di sviluppo e la scelta del modello resta provvisoria
(`vision.extract.standard` = Sonnet, con `vision.extract.economy` = Haiku come
fallback in catena).

Soglia concordata col pilota: **≥ 85%** di accuratezza per riga su
quantità, unità di misura e prezzo unitario.

## Come si esegue

```bash
pnpm exec tsx --tsconfig tsconfig.scripts.json evals/ddt/run-eval.ts --samples <cartella-locale> --execute
```

- Le IMMAGINI dei DDT reali NON si committano (contengono recapiti del
  fornitore): vivono in una cartella locale fuori dal repo.
- In repo stanno solo gli `*.expected.json` (dati commerciali di riga).
- Serve un DB usa-e-getta con piano pilot + consenso attivo
  (`EVAL_TENANT_ID`), mai `data/sqlite.db`.
- Ogni run costa denaro (≈ 0,5-2 cent a campione con Sonnet): il flag
  `--execute` è obbligatorio, l'eval resta FUORI CI.

## Risultati

| Data | Modello | Campioni | Accuratezza media | Note |
|---|---|---|---|---|
| — | — | 0 | — | In attesa dei DDT del pilota. Il DDT di sviluppo 2568 (Superhoreca, 3 pagine, 37 righe) ha il suo atteso in `samples-expected/ddt-2568.expected.json`; l'estrazione manuale della stessa bolla in sessione di sviluppo ha prodotto 37/37 righe corrette su quantità/UM/prezzo (verificato al centesimo contro il totale documento). |
