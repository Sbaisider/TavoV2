/**
 * Spacing scale — mirrors web `--space-*` in globals.css.
 * Includes new --space-5 (20) added in palette v2 for `.stack-md`.
 */
export const spacing = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 56,
  16: 80,
  20: 112,
} as const;

export const radius = {
  s: 10,
  m: 14,
  l: 18,
  xl: 24,
  pill: 999,
} as const;
