# PWA — Performance budget (P2)

Strumentazione per misurare la dimensione dei bundle e i Core Web Vitals della
PWA Tavò, così da fissare un budget e accorgersi delle regressioni.

## Tooling aggiunto

- **`@next/bundle-analyzer`** (devDependency, pin `15.x` per allinearsi a Next 15).
- **`next.config.mjs`**: `withBundleAnalyzer({ enabled: ANALYZE === "true", openAnalyzer: false })`.
  Attivo solo quando `ANALYZE=true`; in build normale è no-op a costo zero.
- **Script `pnpm analyze`** → `node scripts/analyze.mjs`: lancia `next build` con
  `ANALYZE=true` in modo cross-platform (Windows/posix) senza dipendere da `cross-env`.

## Come eseguire

```bash
# Il dev server deve essere FERMO (kill processo su :3000), altrimenti il lock
# .next/trace dà EPERM su Windows.
pnpm analyze
```

Genera tre report HTML statici in `.next/analyze/`:

| File          | Bundle                                            |
| ------------- | ------------------------------------------------- |
| `client.html` | JS scaricato dal browser — **il più importante**  |
| `nodejs.html` | Server components / route handler (runtime Node)  |
| `edge.html`   | Codice runtime edge (middleware, instrumentation) |

Aprire `client.html` nel browser: ogni rettangolo è un chunk, l'area ∝ alla
dimensione (parsed / gzip / brotli selezionabili in alto). Cercare le librerie
grosse e inattese nel bundle di first-load.

## Budget proposto

Soglie iniziali da validare e poi far rispettare in CI:

| Metrica                          | Target  | Note                              |
| -------------------------------- | ------- | --------------------------------- |
| First Load JS condiviso (shared) | ≤ 130 kB gz | chunk comuni a tutte le route |
| First Load JS per route          | ≤ 200 kB gz | route più pesante              |
| LCP (Largest Contentful Paint)   | ≤ 2.5 s | "good" Core Web Vitals            |
| CLS (Cumulative Layout Shift)    | ≤ 0.1   | "good"                            |
| INP (Interaction to Next Paint)  | ≤ 200 ms | "good"                           |

## Numeri misurati

Misurati da `.next/analyze/client.html` (compilazione webpack di `pnpm analyze` —
255 chunk client totali). Sono **dimensioni aggregate** di tutti i chunk, non il
First Load JS per route (quello lo stampa Next solo a build completamente verde — vedi
"Stato" sotto). LCP/CLS/INP non sono ancora misurati: servono a runtime (vedi ultima sezione).

| Bundle client (somma chunk) | stat   | parsed   | gzip      |
| --------------------------- | ------ | -------- | --------- |
| Totale (255 chunk)          | 6229 kB | 2581 kB | **824 kB** |

Chunk più pesanti (gzip):

| gzip     | parsed   | chunk                                                      |
| -------- | -------- | ---------------------------------------------------------- |
| 108.7 kB | 367.0 kB | `7f1df392.*` — vendor grosso (probab. `pdfjs-dist`, OCR bolle) |
| 58.4 kB  | 185.3 kB | `framework-*` (React/Next)                                 |
| 53.0 kB  | 169.0 kB | `25153cfb-*`                                               |
| 45.2 kB  | 126.9 kB | `46c813c4.*`                                               |
| 44.7 kB  | 168.4 kB | `284-*`                                                    |
| 38.9 kB  | 154.0 kB | route `serate/[eventId]` (pagina più pesante)              |

**Finding:** il chunk da 108.7 kB gzip (verosimilmente `pdfjs-dist`, usato solo dall'OCR
bolle in magazzino) è il candidato #1 al lazy-load — `dynamic(() => import(...), { ssr:false })`
solo nella pagina OCR lo toglie dal first-load delle altre route.

### Stato build

- ✅ **Compilazione webpack OK** (`✓ Compiled successfully`) dopo il fix del bug edge
  in `src/instrumentation.ts`: l'`await import("@/lib/error-reporter")` ora sta dentro
  `if (process.env.NEXT_RUNTIME === "nodejs")`, così webpack costant-folda la condizione
  a `false` sul compiler edge ed elimina il chunk (che usa `fs`/`path`) dal bundle edge.
  Prima, con un early-return negativo, la dipendenza `import()` veniva raccolta lo stesso
  e il build edge falliva su `Can't resolve 'fs'`.
- ⏳ **Build completo non ancora verde** → manca la tabella First Load JS per route e i
  Core Web Vitals. Bloccato da un refactor di firme **in corso e non PWA** (aggiunta di
  un arg actor/uid): `next build` si ferma in type-check su chiamate stale, es.
  `transitionReservationStatus(...)` "Expected 5 arguments, but got 4" e i test
  `update-reservation-patch.integration.test.ts`. Una volta chiuso quel refactor
  (`pnpm typecheck:scoped` verde) rilanciare `pnpm analyze` per popolare la tabella per-route.

## LCP / CLS / INP (runtime)

Il bundle-analyzer misura **solo la dimensione** dei bundle. I Core Web Vitals si
misurano a runtime su un build di produzione servito:

```bash
pnpm build && pnpm start          # serve su :3000 (build deve passare prima)
npx lighthouse http://localhost:3000/app --view --preset=desktop
```

In alternativa Lighthouse CI (`@lhci/cli`) in pipeline per tracciare LCP/CLS/INP nel
tempo e bloccare le regressioni oltre il budget.
