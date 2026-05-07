/**
 * Tavò mobile theme — palette v2.
 * Aligned with web src/app/globals.css. Brand: amber #f5b921 (logo) + warm-dark neutrals.
 * Single source of truth for color: this file mirrors the :root vars in globals.css.
 */
export const colors = {
  /* Brand · amber */
  accent: "#f5b921",
  accent2: "#ffc73d",
  accentDeep: "#d49b0a",
  accentInk: "#2a1a02",

  /* Backgrounds · warm dark */
  bg: "#0b0a08",
  bgElev: "#131210",
  surface: "#1a1814",
  surface2: "#221f18",

  /* Borders */
  line: "#2c281f",
  lineStrong: "#3d3729",

  /* Text */
  text: "#f5f1e8",
  muted: "#a39b89",
  subtle: "#6f6856",

  /* Semantic */
  success: "#34c77a",
  successBg: "#0f2a1c",
  warning: "#ff9526",
  warningBg: "#2a1a08",
  danger: "#f26a5a",
  dangerBg: "#2a0f0c",
  info: "#5bb6e0",
  infoBg: "#0c1f2a",

  /* === Compat aliases (existing usages in mobile/components) === */
  accentLight: "#ffc73d",
  primaryTextOnAccent: "#2a1a02",
} as const;
