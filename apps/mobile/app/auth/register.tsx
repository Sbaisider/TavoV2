import { View, Text, TextInput, StyleSheet } from "react-native";
import { Screen } from "@/components/Screen";
import { PrimaryButton } from "@/components/PrimaryButton";
import { useTheme } from "@/theme/ThemeProvider";

export default function RegisterScreen() {
  const { colors, typography, spacing } = useTheme();

  return (
    <Screen>
      <View style={[styles.form, { padding: spacing[6], paddingTop: spacing[8] }]}>
        <Text style={[styles.label, { color: colors.muted, ...typography.small }]}>
          Nome
        </Text>
        <TextInput
          placeholder="Mario Rossi"
          placeholderTextColor={colors.muted}
          autoCapitalize="words"
          style={[
            styles.input,
            {
              backgroundColor: "#0f1322",
              borderColor: colors.line,
              color: colors.text,
              ...typography.body,
              padding: spacing[4],
              marginTop: spacing[2],
            },
          ]}
        />
        <Text style={[styles.label, { color: colors.muted, ...typography.small, marginTop: spacing[4] }]}>
          Email
        </Text>
        <TextInput
          placeholder="email@esempio.it"
          placeholderTextColor={colors.muted}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          style={[
            styles.input,
            {
              backgroundColor: "#0f1322",
              borderColor: colors.line,
              color: colors.text,
              ...typography.body,
              padding: spacing[4],
              marginTop: spacing[2],
            },
          ]}
        />
        <Text style={[styles.label, { color: colors.muted, ...typography.small, marginTop: spacing[4] }]}>
          Password
        </Text>
        <TextInput
          placeholder="••••••••"
          placeholderTextColor={colors.muted}
          secureTextEntry
          style={[
            styles.input,
            {
              backgroundColor: "#0f1322",
              borderColor: colors.line,
              color: colors.text,
              ...typography.body,
              padding: spacing[4],
              marginTop: spacing[2],
            },
          ]}
        />
        <View style={{ marginTop: spacing[8] }}>
          <PrimaryButton title="Registrati" disabled />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: {
    flex: 1,
  },
  label: {},
  input: {
    borderWidth: 1,
    borderRadius: 999,
  },
});
