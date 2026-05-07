import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ThemeProvider } from "@/theme/ThemeProvider";

export default function RootLayout() {
  return (
    <ThemeProvider>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: "#131210" },
          headerTintColor: "#f5f1e8",
          headerTitleStyle: { fontWeight: "600", fontSize: 17 },
          contentStyle: { backgroundColor: "#0b0a08" },
          headerShadowVisible: false,
        }}
      >
        <Stack.Screen name="index" options={{ title: "Tavò", headerShown: true }} />
        <Stack.Screen name="auth/login" options={{ title: "Accedi" }} />
        <Stack.Screen name="auth/register" options={{ title: "Registrati" }} />
      </Stack>
    </ThemeProvider>
  );
}
