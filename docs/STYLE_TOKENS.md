# Tavò — Style Tokens & Design System (v2)

**Purpose.** Single reference for the Tavò design system: colors, typography, spacing, components, and layout shells. Updated 2026-05-07 with palette **v2** (amber + warm-dark) and **density toggle**.

**Single source of truth.**

| Surface | Path |
|---|---|
| **Web tokens (CSS)** | `src/app/globals.css` |
| **Web fonts** | `src/app/layout.tsx` (Inter + Space Grotesk via `next/font/google`) |
| **Mobile tokens (TS)** | `apps/mobile/src/theme/{colors,spacing,typography,ThemeProvider}.ts` |
| **Density boot script** | `src/app/components/DensityScript.tsx` |
| **Density toggle UI** | `src/app/impostazioni/aspetto/page.tsx` |

There is **no** Tailwind config and **no** shadcn/ui. All styling is plain CSS via tokens, with React Native `StyleSheet` + theme on mobile.

---

## 1. Theme

- **Mode:** dark only — "Warm Dark Amber". No light mode, no theme switcher.
- **Density:** two modes (`comoda` default, `compact` opt-in). Toggle at `/impostazioni/aspetto`. Persisted in `localStorage` under key `tavo-density`. Applied as `data-density="compact"` on `<html>` by `DensityScript` before paint to avoid FOUC.

---

## 2. Tokens

### 2.1 Colors

Defined in `:root` of `src/app/globals.css`. Mirrored in `apps/mobile/src/theme/colors.ts`.

#### Brand · amber (logo)
| Token | Hex | Role |
|---|---|---|
| `--accent` | `#f5b921` | Primary brand (logo color) |
| `--accent-2` | `#ffc73d` | Lighter, gradient end, hover highlight |
| `--accent-deep` | `#d49b0a` | Pressed, deep border |
| `--accent-ink` | `#2a1a02` | Text on amber background |
| `--accent-glow` | `rgba(245,185,33,.28)` | Default glow shadow |
| `--accent-glow-strong` | `rgba(245,185,33,.45)` | Hover glow |
| `--ocra` | `#f5b921` | Retro-compat alias of `--accent` |

#### Backgrounds · warm-dark
| Token | Hex | Role |
|---|---|---|
| `--bg` | `#0b0a08` | Page background |
| `--bg-elev` | `#131210` | Elevated surface (header, button default) |
| `--surface` | `#1a1814` | Card surface |
| `--surface-2` | `#221f18` | Inner surface (input, KPI cards) |

#### Borders / lines
| Token | Hex | Role |
|---|---|---|
| `--line` | `#2c281f` | Default border |
| `--line-strong` | `#3d3729` | Emphasized border, hover |

#### Text
| Token | Hex | Role |
|---|---|---|
| `--text` | `#f5f1e8` | Primary text |
| `--muted` | `#a39b89` | Secondary text |
| `--subtle` | `#6f6856` | Hints, placeholders, disabled |

#### Semantic (full set — gap risolto rispetto a v1)
| Token | Hex | Role |
|---|---|---|
| `--success` / `--success-bg` | `#34c77a` / `#0f2a1c` | Stato OK, conferma |
| `--warning` / `--warning-bg` | `#ff9526` / `#2a1a08` | Avvisi, soglie |
| `--danger` / `--danger-bg` | `#f26a5a` / `#2a0f0c` | Errori, distruttivi |
| `--info` / `--info-bg` | `#5bb6e0` / `#0c1f2a` | Info neutra |

### 2.2 Typography

- **Font sans (body):** Inter — `var(--font-sans)`
- **Font display (h1/h2/h3):** Space Grotesk — `var(--font-display)`
- Both caricati via `next/font/google` in `src/app/layout.tsx` e applicati su `<html>` via class `${inter.variable} ${spaceGrotesk.variable}` → cascading attivo nel body.

| Class | Size / weight |
|---|---|
| `.h1` | 800, clamp(38, 6.2vw, 72), letter-spacing -0.02em |
| `.h2` | 700, clamp(24, 3.2vw, 40), letter-spacing -0.01em |
| `.h3` | 600, clamp(18, 2.2vw, 22), letter-spacing -0.005em |
| `.h4` | 600, 17px (definita in v2 — gap risolto) |
| `.lead` | clamp(16, 2vw, 20), `var(--muted)` |
| `.small` | 13.5px, `var(--muted)` |
| `.label` | `var(--density-text-label)` (12 / 11 compact), `var(--muted)` |
| `.eyebrow` | 11px, 500, uppercase 0.08em, `var(--subtle)` (nuovo in v2) |

### 2.3 Spacing

| Variable | Value |
|---|---|
| `--space-1` | 4 |
| `--space-2` | 8 |
| `--space-3` | 12 |
| `--space-4` | 16 |
| `--space-5` | 20 (nuovo — supporta `.stack-md`) |
| `--space-6` | 24 |
| `--space-8` | 32 |
| `--space-10` | 40 |
| `--space-12` | 56 |
| `--space-16` | 80 |
| `--space-20` | 112 |

Stack helpers:
- `.stack-sm > * + *` → `--space-3`
- `.stack-md > * + *` → `--space-5` (nuovo, gap risolto)
- `.stack > * + *` → `--space-6`
- `.stack-lg > * + *` → `--space-8`

### 2.4 Radius / shadows / layout

- `--r-s` 10, `--r-m` 14, `--r-l` 18, `--r-xl` 24
- `--shadow-1` `0 10px 28px rgba(0,0,0,.45)` — `--shadow-2` `0 20px 60px rgba(0,0,0,.55)`
- `--container` 1200px

### 2.5 Density (nuovo in v2)

Default `comoda`. `:root[data-density="compact"]` overrides:

| Token | Comoda | Compact |
|---|---|---|
| `--density-card-pad` | clamp(16, 2vw, 20) | 12 |
| `--density-row-pad-y` / `-x` | 12 / 16 | 8 / 12 |
| `--density-text-body` | 14 | 13 |
| `--density-text-label` | 12 | 11 |
| `--density-nav-pad-y` / `-x` | 8 / 12 | 6 / 10 |
| `--density-h-row` | 44 | 36 |

I componenti (`.navLink`, `.label`, table rows, ecc) consumano queste variabili e si adattano automaticamente quando `data-density` cambia.

---

## 3. UI patterns

### 3.1 Buttons

| Class | Look |
|---|---|
| `.btn` | secondario, 46px, pill, bordo `--line`, bg `--bg-elev` |
| `.btn-primary` | gradient `--accent-2 → --accent`, testo `--accent-ink`, glow |
| `.btn-danger` | bg `--danger`, testo `#2a0a06`, glow rosso |
| `.btn-ocra-circle` | 48×48 cerchio amber per icona action |
| `.nav-btn` | pill 40px gradient amber per CTA navbar marketing |
| `.nav-action` | testuale per logout/secondari |
| `.nav-icon-btn` | 40×40 cerchio neutrale per icone topbar |

### 3.2 Status pills (nuovo in v2)

Uniformano i badge di stato in tabelle e liste:

| Class | Mappatura |
|---|---|
| `.pill .pill-success` | success |
| `.pill .pill-warning` | warning |
| `.pill .pill-danger` | danger |
| `.pill .pill-info` | info |
| `.pill .pill-accent` | brand amber |
| `.pill .pill-neutral` | grigio neutro |

### 3.3 Inputs / cards / panels / modals

`.input` (pill, focus glow amber), `.card` (`--surface` + `--shadow-1`), `.card-body` (padding density-aware, gap risolto), `.panel` (gradient warm), `.glass` (blur warm), `.faq`, `.modal-backdrop` + `.modal-card` (vivono in moduli locali).

---

## 4. Dashboard shell (Linear/Vercel-style)

**Componente:** `src/app/app/club/ClubCollapsibleShell.tsx` (riusato, esteso in v2).

**Struttura:** sidebar fissa 240px collassabile + topbar.

| Pezzo | File |
|---|---|
| Shell | `ClubCollapsibleShell.tsx` |
| Sidebar nav | `ClubNav.tsx` (icone via `NavIcons.tsx`, sezioni "Operativo" / "Struttura", placeholder "Magazzino" / "Analytics" con badge `presto`) |
| Topbar search ⌘K | `SearchBar.tsx` (placeholder UI, command-palette logic future) |
| Account / switcher / toast | `ClubAccountMenu.tsx` / `ClubSpaceSwitcher.tsx` / `ClubToastHost.tsx` |
| Stili | `club.module.css` (sezione "Dashboard refinements" in coda — search, navIcon, pillBadge, etc) |

**Sidebar voci attuali (cliccabili):**
- Operativo: Dashboard · Serate · Tavoli · Cambusa (espandibile: Ordini serata · Storico ordini)
- Placeholder (`presto`): Magazzino · Analytics
- Struttura: Sedi · Piantine · Richiesta piantina

L'**area autenticata `/app/admin`** ha shell separato (`AdminLayout` + `AdminNav`); l'**area `/app` root** ha solo header (`AppHeader`). Entrambe ereditano la palette dai token globali (cascade), nessun refactor strutturale serve a quel livello.

**`/discoteche`** è pagina pubblica: prende solo la nuova palette via cascade, layout libero (vetrina).

---

## 5. Mobile

`apps/mobile/src/theme/colors.ts` espone le **stesse** chiavi cromatiche del web (camelCase: `bgElev`, `surface2`, `lineStrong`, semantic complete con `*Bg`). Aliases `accentLight` e `primaryTextOnAccent` mantenuti per non rompere `PrimaryButton.tsx` esistente.

Il toggle densità non è esposto su mobile (RN ha già list density nativa).

---

## 6. Cosa è cambiato rispetto a v1 (changelog rapido)

- Palette: dal blu-nero `#0a0b10` + ocra antico `#d4af37` → warm-dark `#0b0a08` + amber logo `#f5b921`
- Aggiunti token mancanti: `--danger`, `--danger-bg`, `--space-5`, `.stack-md`, `.h4`, `.h3`, `.eyebrow`, `.card-body`, `.pill-*`, `--surface-2`, `--line-strong`, `--subtle`, `--success/warning/info` con bg
- Sistema **density** introdotto (`data-density="compact"` + variabili `--density-*`)
- DashboardShell rifinito Linear/Vercel: icone in sidebar, sezioni divise, search ⌘K, placeholder "Magazzino" / "Analytics"
- Mobile: theme allineato 1:1 al web, gradient `Screen.tsx` warm-dark, nav header colors da palette v2

---

*Fonte: codebase Tavò. Aggiornato 2026-05-07.*
