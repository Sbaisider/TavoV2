import { TextStyle } from "react-native";

export const typography = {
  h1: {
    fontSize: 32,
    fontWeight: "800" as const,
    letterSpacing: -0.5,
    lineHeight: 36,
  },
  h2: {
    fontSize: 24,
    fontWeight: "700" as const,
    letterSpacing: -0.3,
    lineHeight: 28,
  },
  lead: {
    fontSize: 17,
    lineHeight: 26,
  },
  body: {
    fontSize: 16,
    lineHeight: 24,
  },
  small: {
    fontSize: 13.5,
    lineHeight: 20,
  },
} as const satisfies Record<string, TextStyle>;
