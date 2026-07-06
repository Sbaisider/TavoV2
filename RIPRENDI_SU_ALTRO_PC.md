# Riprendere Tavò su un altro PC (Cowork)

> La `Tavo_Roadmap_Master.md` resta l'unica fonte per **stato / cosa manca**.
> Questo file copre quello che la roadmap NON dice: come rimettere in piedi l'ambiente senza perdere nulla.

---

## ⚠️ Prima di spegnere questo PC (2 cose che NON viaggiano su git)

**1. Committa e pusha il lavoro non salvato.**
Ci sono modifiche non committate (schema.ts, roadmap, servizi floorplan, drizzle journal…). Se non le pushi, sul nuovo PC NON ci sono.

```bash
cd TavoV2
git status              # verifica cosa è modificato
git add -A
git commit -m "wip: salvataggio prima di cambio PC"
git push origin main
```

**2. Copia a mano DB + secrets (sono gitignored, git NON li porta).**
- `data/sqlite.db` → tutti i dati reali (serate, ordini, magazzino, utenti). Copialo su chiavetta/cloud e mettilo nella stessa cartella `data/` sul nuovo PC.
- `.env.local` → le tue chiavi (AUTH_SECRET, ANTHROPIC_API_KEY, ecc.). Copialo anche questo.

Se NON copi `sqlite.db` parti da database vuoto (le migration creano lo schema ma zero dati).

---

## Setup sul nuovo PC

**Prerequisiti:** Git, Node 20+, e `pnpm` (`npm i -g pnpm`). Il progetto usa **pnpm** (non npm).

```bash
# 1. Clona
git clone https://github.com/Sbaisider/TavoV2.git
cd TavoV2

# 2. Secrets: copia il tuo .env.local (dal vecchio PC) nella root.
#    Se non ce l'hai, parti da .env.example e reimposta almeno:
#    AUTH_SECRET (min 32 char) e DATABASE_URL=file:./data/sqlite.db
cp .env.example .env.local   # solo se non hai copiato il tuo

# 3. Dipendenze (better-sqlite3 è nativo)
pnpm install
pnpm approve-builds better-sqlite3   # se richiesto
pnpm rebuild better-sqlite3          # se i binding sono stati saltati

# 4. Database
mkdir -p data
#   → se hai copiato sqlite.db, mettilo in data/ e SALTA la migrate
#   → se parti pulito:
pnpm db:migrate

# 5. Avvia
pnpm dev        # http://localhost:3000
```

---

## Contesto Cowork (memoria)

La **memoria di Cowork** (chi sei, decisioni progetto, feedback) è locale a questo PC/spazio, NON sta nella repo e non passa con git. Sul nuovo PC il nuovo Cowork riparte senza quel contesto. Due opzioni:
- Rileggi il progetto dalla roadmap + questo file (basta per riprendere).
- Oppure ridimmi i punti chiave nella prima chat sul nuovo PC così li risalvo in memoria.

Collega in Cowork la stessa cartella `TavoV2` (e `TavoSitoVetrina` se ti serve il sito vetrina).

---

## Comandi utili (da `package.json`)

```bash
pnpm dev                # dev server
pnpm db:migrate         # applica migration
pnpm db:studio          # ispeziona il DB (Drizzle Studio)
pnpm db:backup          # snapshot WAL-safe del DB
pnpm check:all          # typecheck + lint
pnpm reconcile:order    # sistema ordini appesi su serate chiuse
pnpm test:e2e           # Playwright
```

---

## Chiavi opzionali in `.env.local`
Senza queste l'app gira lo stesso, con qualche funzione spenta:
- `ANTHROPIC_API_KEY` → OCR bolle in Magazzino (senza: si compila a mano).
- `VAPID_*` → notifiche push browser (senza: niente push).
- `SMTP_*` → email reali (senza: i link vengono loggati in console).

---

## Checklist rapida
- [ ] `git push` fatto sul vecchio PC
- [ ] `data/sqlite.db` copiato
- [ ] `.env.local` copiato
- [ ] `pnpm install` + rebuild better-sqlite3
- [ ] `pnpm dev` gira su :3000
- [ ] Cartella collegata in Cowork
- [ ] Letta `Tavo_Roadmap_Master.md` per il prossimo step
