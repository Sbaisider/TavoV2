# Tavò - Gestionale per Club

Sistema di gestione completo per discoteche e locali notturni.

## 📦 Package Manager

**⚠️ IMPORTANTE: Usa SOLO `pnpm`, mai `npm install` o `yarn`.**

Questo progetto usa `pnpm` come package manager. Usare `npm` o `yarn` può creare conflitti con i lock file e causare problemi con Next.js 15 che potrebbe inferire la workspace root sbagliata.

### Installazione dipendenze

```bash
pnpm install
```

### Script disponibili

```bash
pnpm dev          # Avvia il server di sviluppo
pnpm build        # Build per produzione
pnpm start        # Avvia il server di produzione
pnpm db:gen       # Genera migrazioni Drizzle
pnpm db:migrate   # Applica migrazioni
pnpm db:seed      # Popola il database con dati di test
```

## 🚀 Setup iniziale

1. Installa le dipendenze: `pnpm install`
2. Configura le variabili d'ambiente (vedi `.env.example`)
3. Avvia il database: `pnpm docker:up`
4. Applica le migrazioni: `pnpm db:migrate`
5. Popola il database: `pnpm db:seed`
6. Avvia il server: `pnpm dev`

## 📝 Note

- Il progetto usa `pnpm-lock.yaml` come lock file
- `package-lock.json` e `yarn.lock` sono ignorati da git
- Next.js 15 è configurato con `outputFileTracingRoot` per evitare problemi di inferenza della workspace root

## 📚 Documentazione

Per informazioni dettagliate su fix, errori e stato del progetto:

- **`STATO_PROGETTO.md`** - Riepilogo completo stato progetto
- **`ERRORI_E_BUG_TROVATI.md`** - Lista errori e bug (aggiornata)
- **`STORIA_LAVORO.md`** - Storia completa del lavoro svolto
- **`FIX_*.md`** - Documentazione dettagliata dei fix implementati

## ✅ Stato Build

**Build Status:** ✅ **PASSATO**

Tutti gli errori critici sono stati risolti. Il progetto compila senza errori e passa il TypeScript check.

Per dettagli sui fix implementati, vedere `STATO_PROGETTO.md`.
