# Tavò — Style Tokens & Design System

**Purpose:** Extract and document the global visual style used across the site for reuse in a full rewrite. Read-only reference; no refactors.

**Single source of truth:** The design system is defined in **plain CSS** (no Tailwind). All tokens and patterns live in `src/app/globals.css` and font setup in `src/app/layout.tsx`. There is **no** `tailwind.config.*`, no `components.json` (no shadcn/ui), and no separate theme files.

---

## 1. Where the design system is defined

| Source | Path | Role |
|--------|------|------|
| **Global CSS (tokens + patterns)** | `src/app/globals.css` | All CSS variables, base styles, typography, layout, buttons, cards, nav, modals, dashboard nav, marquee, etc. |
| **Root layout (fonts)** | `src/app/layout.tsx` | Loads Inter and Space Grotesk via `next/font/google` and assigns `--font-sans`, `--font-display`. **Note:** The font variable classes are not currently applied to `<body>`, so custom fonts may not be active unless applied elsewhere. |
| **Console admin layout** | `src/app/console/(private)/layout.module.css` | Uses tokens from globals.css only (`--space-4`, `--line`, `--r-l`, `--shadow-1`); defines `.row`, `.rowBetween`, `.grid`, `.banner`, and input-in-row. |

---

## 2. Tokens (exact values)

### 2.1 Colors

Defined in `:root` in `src/app/globals.css` (lines 4–23). Additional colors appear only as hardcoded values in the same file or inline in components.

| Token | Value | Where defined | Notes |
|-------|--------|----------------|--------|
| **Background / surface** | | | |
| `--bg` | `#0a0b10` | globals.css `:root` | Page background |
| `--bg-elev` | `#0e1018` | globals.css `:root` | Elevated panels, header, marquee items; fallback in code: `#0f1116` |
| `--surface` | `#111422` | globals.css `:root` | Card background |
| **Text** | | | |
| `--text` | `#e8eaf1` | globals.css `:root` | Primary text |
| `--muted` | `#a6adc8` | globals.css `:root` | Secondary/muted text |
| **Border / line** | | | |
| `--line` | `#1d2233` | globals.css `:root` | Borders, dividers |
| **Brand / accent** | | | |
| `--accent` | `#d4af37` | globals.css `:root` | Primary accent (ocra/gold) |
| `--accent-2` | `#f4d774` | globals.css `:root` | Lighter accent (gradient end) |
| **Ocra (alternate)** | | | |
| `--ocra` | `#F2C14E` | globals.css (fallback in `.btn-ocra-circle` and dashboard nav) | Not in `:root`; used as `var(--ocra, #F2C14E)` |
| **Destructive** | | | |
| (none) | `#ff6b6b` | globals.css `.btn-danger` | Hardcoded; no `--danger` in `:root` |
| **Semantic danger (used but not in :root)** | | | |
| `--danger` | — | Not defined | Used with fallbacks: `#e74c3c`, `#dc3545`, `#ff4444`, `#c00` |
| `--danger-bg` | — | Not defined | Used with fallback `#fee` |

**Hardcoded colors in globals.css (not tokens):**

- Panel gradient: `#121528` → `#0e1222` (panel, banner, layout.module.css)
- Button default bg: `#131828`
- Input bg: `#0f1322`
- Primary button text: `#0b0b0b`
- Icon: `#fff`
- Modal backdrop: `rgba(10, 10, 15, 0.55)`
- Header / glass: `rgba(10,12,20,.45)`
- Accent glow: `rgba(212,175,55,.35)` / `.18` / `.28` / `.45` / `.5`
- Danger button: `#ff6b6b`, shadow `rgba(255, 107, 107, …)`
- Ocra circle: `#F2C14E`, shadow `rgba(242,193,78,…)`
- Disco/decorative gradients: cyan `rgba(0,229,255,.28)`, purple `rgba(122,60,255,.26)`, pink `rgba(255,70,110,.18)`, orange `rgba(255,190,60,.16)`, gold conic/radial

---

### 2.2 Typography

| Token / class | Value | Where defined |
|---------------|--------|----------------|
| **Font families** | | |
| `--font-sans` | Set by Next.js Inter (variable class) | layout.tsx: `Inter({ variable: "--font-sans" })` |
| `--font-display` | Set by Next.js Space Grotesk (variable class) | layout.tsx: `Space_Grotesk({ variable: "--font-display" })` |
| body fallback | `system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif` | globals.css `body` |
| **Headings** | | |
| `.h1` | font-weight 800, letter-spacing -0.02em, font-size clamp(38px, 6.2vw, 72px), line-height 1.02, font-family var(--font-display, var(--font-sans)) | globals.css |
| `.h2` | font-weight 700, letter-spacing -0.01em, font-size clamp(24px, 3.2vw, 40px), line-height 1.08, font-family var(--font-display, var(--font-sans)) | globals.css |
| **Body / utility** | | |
| `.lead` | font-size clamp(16px, 2vw, 20px), line-height 1.7, color var(--muted) | globals.css |
| `.small` | font-size 13.5px, color var(--muted) | globals.css |
| **Misc** | | |
| FAQ summary | 15px | globals.css `.faq summary` |
| FAQ body | 12.5px, line-height 1.55, color var(--muted) | globals.css `.faq p, .faq .lead` |
| `.label` | 12px, color var(--muted) | globals.css (auth/form) |

**Note:** `.h4` is used in at least one place (e.g. pr/page) but is **not** defined in globals.css.

---

### 2.3 Spacing scale

All in `:root`, `src/app/globals.css`:

| CSS variable | Value |
|--------------|--------|
| `--space-1` | 4px |
| `--space-2` | 8px |
| `--space-3` | 12px |
| `--space-4` | 16px |
| `--space-6` | 24px |
| `--space-8` | 32px |
| `--space-10` | 40px |
| `--space-12` | 56px |
| `--space-16` | 80px |
| `--space-20` | 112px |

**Gap:** `.stack-sm` = `var(--space-3)`, `.stack` = `var(--space-6)`, `.stack-lg` = `var(--space-8)`. **`.stack-md` is used widely in the app but not defined** in globals.css (recommend defining e.g. `--space-5: 20px` and `.stack-md > * + * { margin-top: var(--space-5) }` in rewrite).

---

### 2.4 Border radius

| CSS variable | Value |
|--------------|--------|
| `--r-s` | 10px |
| `--r-m` | 14px |
| `--r-l` | 18px |
| `--r-xl` | 24px |

**Other radii (hardcoded in globals.css):** 999px (pill buttons, inputs), 9999px (circle buttons), 16px (modal-card), 27px (dashboard dropdown bottom corners via `--dd-radius`), 10px (dropdown nav-link-item), 6px (table-action-btn). **`--dd-radius`** and **`--dd-gap`** are in `:root` (dashboard dropdown): `--dd-radius: 27px`, `--dd-gap: 15.1px`.

---

### 2.5 Shadows / elevation

| Token | Value |
|-------|--------|
| `--shadow-1` | `0 10px 28px rgba(0,0,0,.35)` |
| `--shadow-2` | `0 20px 60px rgba(0,0,0,.45)` |

**Hardcoded in globals.css:**  
- Primary button: `0 10px 34px rgba(212,175,55,.28)`  
- Nav btn hover: `0 0 18px rgba(212,175,55,.45), 0 10px 34px rgba(212,175,55,.28)`  
- Modal: `0 24px 60px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.06)`  
- Danger: `0 6px 24px rgba(255, 107, 107, 0.35)`, hover `0 10px 28px …`, active `0 3px 10px …`  
- Ocra circle: `0 4px 18px rgba(242,193,78,.35)`, hover `0 6px 24px …`  
- Nav icon btn: inset `0 -1px 0 rgba(255,255,255,0.06)`, hover `0 8px 24px rgba(0,0,0,0.35)`  
- Dashboard dropdown: `0 16px 40px rgba(0,0,0,.45), inset 0 1px 0 rgba(255,255,255,.06)`  
- Clickable card hover: `0 4px 12px rgba(0, 0, 0, 0.2)`

---

### 2.6 Container & breakpoints

| Token / name | Value |
|--------------|--------|
| `--container` | 1200px |

**Breakpoints (media queries in globals.css only):**

- `640px`: mobile nav switch, marquee item width
- `768px`: grid-2/3/4 columns, dashboard dropdown max-width
- `1024px`: piantina toolbar single row

**Other width constants:**  
- Auth card: max-width 480px, padding 28px 32px  
- Contatti card: max-width 760px  
- Modal: min-width 420px, max-width 92vw  
- Dropdown: min-width max(240px, 100%), max-width min(560px, 92vw); on mobile min(92vw, 520px)  
- Marquee item: min(520px, 40vw); mobile 82vw

---

## 3. Reusable UI patterns

### 3.1 Buttons

| Class | Description | Key styles (source: globals.css) |
|-------|-------------|----------------------------------|
| `.btn` | Default secondary | height 46px, padding 0 20px, border-radius 999px, border 1px var(--line), background #131828, color var(--text), font-weight 700; hover translateY(-1px), filter brightness(1.05) |
| `.btn-primary` | Primary CTA | border transparent, background linear-gradient(180deg, var(--accent), var(--accent-2)), color #0b0b0b, box-shadow accent glow |
| `.btn-danger` | Destructive | background #ff6b6b, color #111, border 0, box-shadow red glow; hover/active states |
| `.btn-ocra-circle` | Round icon button | 48×48px, border-radius 9999px, background var(--ocra, #F2C14E), color #111 |
| `.nav-btn` | Nav primary (Accedi, Registrati) | height 40px, padding 0 18px, pill, gradient accent, color #0b0b0b |
| `.nav-action` | Text-style nav (e.g. Logout) | transparent bg, var(--text), font-weight 600, hover accent + glow |
| `.nav-icon-btn` | Icon-only nav | 40×40px, circle, bg rgba(255,255,255,0.06), hover bg rgba(255,255,255,0.1) |
| `.table-action-btn` | Small table action | 22×22px, border-radius 6px, bg rgba(255,255,255,0.1), hover accent |
| `.table-action-btn--danger:hover` | Danger table action | bg rgba(255, 107, 107, 0.35), color #ff6b6b |

---

### 3.2 Inputs & forms

| Class | Description |
|-------|-------------|
| `.input` | height 46px, padding 0 16px, border-radius 999px, border 1px var(--line), background #0f1322, color #e8eaf1; focus: border-color var(--accent), box-shadow 0 0 0 3px rgba(212,175,55,.18) |
| `.label` | font-size 12px, color var(--muted) |
| `.field` | display grid, gap 8px |
| `.form-grid` | display grid, gap var(--space-4) |
| `.auth-card` | max-width 480px, margin auto, padding 28px 32px |

---

### 3.3 Cards, panels, glass

| Class | Description |
|-------|-------------|
| `.card` | background var(--surface), border 1px var(--line), border-radius var(--r-xl), box-shadow var(--shadow-1) |
| `.panel` | padding clamp(24px, 3vw, 40px), border 1px var(--line), border-radius var(--r-xl), background linear-gradient(180deg, #121528 0%, #0e1222 100%) |
| `.glass` | background rgba(10,12,20,.45), backdrop-filter saturate(160%) blur(8px), border, border-radius var(--r-xl), box-shadow var(--shadow-1), padding clamp(16px, 2.4vw, 20px) |
| `.card-body` | **Not defined in globals.css**; used as a structural wrapper (no token styles). |
| `.clickable-card` | cursor pointer; hover opacity 0.92, translateY(-2px), box-shadow |

Layout module: `.banner` uses panel-like gradient, var(--line), var(--r-l), var(--shadow-1), var(--space-3) var(--space-4).

---

### 3.4 Modals

| Class | Description |
|-------|-------------|
| `.modal-backdrop` | fixed inset 0, background rgba(10, 10, 15, 0.55), backdrop-filter blur(6px) saturate(110%), z-index 40 |
| `.modal-card` | fixed, z-index 50, centered (top 50% left 50% translate -50% -50%), min-width 420px, max-width 92vw, padding 16px 16px 14px, border-radius 16px, box-shadow (see 2.5) |

Often used together: `className="glass modal-card"` with a sibling `.modal-backdrop`.

---

### 3.5 Tables

No dedicated table component in globals.css. Table-related patterns:

- `.table-action-btn` / `.table-action-btn--danger` (see Buttons).
- Tables in app use ad-hoc styles and tokens (e.g. var(--line), var(--bg-elev)).

---

### 3.6 Sidebar / header layout

| Element | Key constants |
|--------|----------------|
| **Site header** | sticky top 0, z-index 100; background rgba(10,12,20,.45), backdrop-filter saturate(160%) blur(8px), border-bottom 1px var(--line) |
| **Navbar** | height 68px (64px on max-width 640px), flex, align center, justify space-between, gap 16px |
| **Nav center** | absolute left 50% translateX(-50%), gap 24px |
| **Nav right** | margin-left auto, gap 16px |
| **Dashboard nav** | `.dashboard-nav`: flex, gap 24px; dropdown uses `--dd-radius`, `--dd-gap`, min/max width (see 2.6) |
| **Mobile nav** | Burger 42×42px, fixed top 10px right 14px, z-index 1002; overlay z 1000, drawer z 1001, right 12px top 74px, width min(92vw, 360px) |

---

### 3.7 Other patterns

- **Link / focus:** `a` inherit color, no underline; hover opacity .92. `:focus-visible` outline 2px solid var(--accent), offset 2px.
- **Nav link / tile:** `.nav-link`, `.tile`: color var(--text), hover color var(--accent) + text-shadow glow.
- **Reveal animation:** `.reveal` opacity 0 translateY(12px); `.reveal.in` opacity 1 transform none; transition 0.6s.
- **Section:** `.section` padding var(--space-20) 0; `.section-sm` padding var(--space-12) 0; section[id] scroll-margin-top 84px.
- **Marquee:** `.marquee`, `.marquee-viewport`, `.marquee-track`, `.marquee-item` (border-radius var(--r-l), border var(--line), bg var(--bg-elev), shadow var(--shadow-1)); duration via `--marquee-duration: 30s`.

---

## 4. Which theme is used in production

- **One theme only:** dark (“Dark Disco w/ Refractions”). No light mode or theme switcher.
- **Production pages** use: `globals.css` tokens and classes (`.card`, `.panel`, `.glass`, `.btn`, `.btn-primary`, `.input`, `.stack-sm`/`.stack`/`.stack-lg`, `.container`, `.site-header`, `.dashboard-nav`, `.modal-backdrop`, `.modal-card`, etc.).
- **Fonts:** Inter and Space Grotesk are configured in `layout.tsx` with `--font-sans` and `--font-display`, but the variable classes are not applied to `<body>` in the root layout, so the effective body font may be the CSS fallback (system-ui) unless a child layout adds the font class.

---

## 5. How to re-apply in the rewrite

1. **Single source of truth:** Keep one file (e.g. `globals.css` or a dedicated `tokens.css`) that defines all variables under `:root`. Optionally add missing semantic tokens: `--danger`, `--danger-bg`, `--ocra` (if you keep the alternate ocra), and a consistent `--space-5` for `.stack-md`.
2. **Tailwind (if you introduce it):** Map Tailwind theme to these CSS variables so utilities stay consistent:
   - `colors`: map `background`, `surface`, `border`, `text`, `muted`, `accent`, etc. to `var(--bg)`, `var(--surface)`, `var(--line)`, `var(--text)`, `var(--muted)`, `var(--accent)`.
   - `borderRadius`: `var(--r-s)` … `var(--r-xl)` (+ pill/circle as needed).
   - `spacing`: use the same px scale or map to `var(--space-1)` … `var(--space-20)`.
   - `boxShadow`: map to `var(--shadow-1)`, `var(--shadow-2)` and any accent/danger shadows you promote to tokens.
   - `fontFamily`: `sans` → `var(--font-sans)`, `display` → `var(--font-display)`.
3. **Fonts:** In the root layout, apply the Next.js font variable classes to `<body>` (e.g. `className={inter.variable}` or both `inter` and `display` variables) so `--font-sans` and `--font-display` are actually set.
4. **Components:** Rebuild button variants, inputs, cards, modals, and nav from the class definitions above, using the same CSS variables so a single change in `:root` updates the whole app.
5. **Gaps to fix:** Define `--danger`, `--danger-bg`, and `.stack-md` (e.g. `--space-5: 20px`); optionally define `.card-body` padding if you want it consistent; add `.h4` if you keep using it.

---

*Generated from the Tavò codebase; no code changes except this doc.*
