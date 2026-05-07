import { TextStyle } from "react-native";

/**
 * Tavò mobile typography — palette v2.
 * Sizes calibrated for native (slightly larger than web for readability on phone).
 * Density toggle on web is not mirrored on mobile (native list density already
 * works well at default).
 */
export const typography = {
  h1: {
    fontSize: 30,
    fontWeight: "700" as const,
    letterSpacing: -0.4,
    lineHeight: 36,
  },
  h2: {
    fontSize: 22,
    fontWeight: "700" as const,
    letterSpacing: -0.3,
    lineHeight: 28,
  },
  h3: {
    fontSize: 18,
    fontWeight: "600" as const,
    letterSpacing: -0.1,
    lineHeight: 24,
  },
  h4: {
    fontSize: 16,
    fontWeight: "600" as const,
    lineHeight: 22,
  },
  lead: {
    fontSize: 16,
    lineHeight: 24,
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
  },
  small: {
    fontSize: 13,
    lineHeight: 18,
  },
  label: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "500" as const,
    letterSpacing: 0.02,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: "600" as const,
    letterSpacing: 1,
    textTransform: "uppercase" as const,
    lineHeight: 14,
  },
} as const satisfies Record<string, TextStyle>;
