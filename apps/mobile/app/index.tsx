import { View, Text, StyleSheet } from "react-native";
import { Link } from "expo-router";
import { Screen } from "@/components/Screen";
import { PrimaryButton } from "@/components/PrimaryButton";
import { useTheme } from "@/theme/ThemeProvider";

export default function HomeScreen() {
  const { colors, typography, spacing } = useTheme();

  return (
    <Screen>
      <View style={[styles.center, { padding: spacing[6] }]}>
        <Text style={[styles.title, { color: colors.text, ...typography.h1 }]}>
          Tavò
        </Text>
        <Text style={[styles.lead, { color: colors.muted, ...typography.lead, marginTop: spacing[4] }]}>
          Sistema operativo per la nightlife
        </Text>
        <View style={[styles.actions, { marginTop: spacing[10], gap: spacing[4] }]}>
          <Link href="/auth/login" style={styles.linkWrap}>
            <PrimaryButton title="Accedi" style={styles.fullWidth} />
          </Link>
          <Link href="/auth/register" style={styles.linkWrap}>
            <PrimaryButton title="Registrati" style={styles.fullWidth} />
          </Link>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  title: {
    textAlign: "center",
  },
  lead: {
    textAlign: "center",
  },
  actions: {
    width: "100%",
    maxWidth: 320,
  },
  linkWrap: {
    width: "100%",
  },
  fullWidth: {
    width: "100%",
  },
});
