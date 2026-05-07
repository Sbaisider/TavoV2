import React from "react";
import { View, StyleSheet, ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/theme/ThemeProvider";

type ScreenProps = {
  children: React.ReactNode;
  style?: ViewStyle;
};

/**
 * Full-screen wrapper: safe area + warm-dark gradient (Tavò palette v2).
 */
export function Screen({ children, style }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  return (
    <LinearGradient
      colors={[colors.surface, colors.bgElev, colors.bg]}
      locations={[0, 0.4, 1]}
      style={[styles.gradient, { paddingTop: insets.top, paddingBottom: insets.bottom }]}
    >
      <View style={[styles.inner, style]}>{children}</View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  gradient: {
    flex: 1,
  },
  inner: {
    flex: 1,
  },
});
