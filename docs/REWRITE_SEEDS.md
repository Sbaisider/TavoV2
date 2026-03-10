# Rewrite seeds — source of truth index

**Purpose:** Single index for preserved assets and docs to use during the Tavò rewrite. These seeds define tokens, brand/logo usage, and floorplan template logic so the new codebase can stay consistent without changing the original repo.

---

## Linked assets & docs

| Asset | Path | Notes |
|-------|------|--------|
| **Style tokens** | [docs/STYLE_TOKENS.md](./STYLE_TOKENS.md) | Colors, typography, spacing, radii, shadows, breakpoints, UI patterns. Single source: `src/app/globals.css` + `layout.tsx` fonts. |
| **Floorplan template logic** | [docs/FLOORPLAN_TEMPLATE_LOGIC.md](./FLOORPLAN_TEMPLATE_LOGIC.md) | `FloorPlanDocument` data model, coordinate mapping, hit-testing, drag/resize/rotate, background lock, bounds. |
| **Brand / logo doc** | docs/BRAND_LOGO.md | *Not present yet.* Create for logo specs, usage, and asset list. |
| **Canonical logo assets** | `/public/brand/` | *Not present yet.* Use for logo SVGs/images and any brand assets. |
| **Logo component** | `src/ui/brand/Logo.tsx` | *Not present yet.* Canonical component for rendering the logo; should reference `/public/brand` paths. |

---

## Non-negotiables

1. **Single source of truth for tokens:** All design tokens MUST come from CSS variables in globals (e.g. `src/app/globals.css` or a dedicated tokens file). Tailwind/theming MUST map to these vars, not hardcoded values.
2. **Logo usage:** The logo MUST be used via a dedicated Logo component and assets under `/public/brand`. No inline logo paths or duplicated SVG markup across pages.
3. **Floorplan template editor:** The template/board editor MUST use the `FloorPlanDocument` model from [FLOORPLAN_TEMPLATE_LOGIC.md](./FLOORPLAN_TEMPLATE_LOGIC.md), or provide a formal adapter if the runtime model differs (e.g. piantina tables/obstacles). No ad-hoc document shapes without documenting the mapping.

---

## Open gaps checklist

Use this during the rewrite to close known gaps.

- [ ] **Missing CSS vars** (see [STYLE_TOKENS.md](./STYLE_TOKENS.md)): Define `--danger`, `--danger-bg`, and `--ocra` in `:root` if used. Add `.stack-md` (e.g. `--space-5: 20px` and corresponding utility).
- [ ] **Template vs runtime model divergence:** Floorplan template uses `FloorPlanDocument` (objects, background, canvas); runtime piantina uses `Floorplan` (tables, obstacles, mapWidth/mapHeight). Decide: unify on one model or document a formal adapter and keep both.
- [ ] **Background clamp decision:** In the floorplan editor, background image move/resize is currently unclamped (can extend off canvas). Decide: keep free, or clamp + recenter to canvas and document in [FLOORPLAN_TEMPLATE_LOGIC.md](./FLOORPLAN_TEMPLATE_LOGIC.md).
- [ ] **Brand/logo:** Add `docs/BRAND_LOGO.md`, `/public/brand/` assets, and `src/ui/brand/Logo.tsx` when brand assets are finalized; then link from this index.

---

*Index only. Do not modify STYLE_TOKENS.md, FLOORPLAN_TEMPLATE_LOGIC.md, or other linked docs.*
