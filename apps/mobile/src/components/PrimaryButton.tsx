import React from "react";
import {
  TouchableOpacity,
  Text,
  StyleSheet,
  ActivityIndicator,
  ViewStyle,
  TextStyle,
} from "react-native";
import { useTheme } from "@/theme/ThemeProvider";

type PrimaryButtonProps = {
  title: string;
  onPress?: () => void;
  disabled?: boolean;
  loading?: boolean;
  style?: ViewStyle;
  textStyle?: TextStyle;
};

/**
 * Primary CTA button — accent gradient vibe, matches web .btn-primary.
 */
export function PrimaryButton({
  title,
  onPress,
  disabled = false,
  loading = false,
  style,
  textStyle,
}: PrimaryButtonProps) {
  const { colors, typography, spacing } = useTheme();

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.85}
      style={[
        styles.btn,
        {
          backgroundColor: colors.accent,
          paddingVertical: spacing[4],
          paddingHorizontal: spacing[6],
        },
        (disabled || loading) && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={colors.primaryTextOnAccent} size="small" />
      ) : (
        <Text
          style={[
            styles.text,
            { color: colors.primaryTextOnAccent, ...typography.body },
            textStyle,
          ]}
        >
          {title}
        </Text>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  btn: {
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 46,
  },
  disabled: {
    opacity: 0.6,
  },
  text: {
    fontWeight: "700",
  },
});
