import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ThemeProvider } from "@/theme/ThemeProvider";

export default function RootLayout() {
  return (
    <ThemeProvider>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: "#0e1018" },
          headerTintColor: "#e8eaf1",
          headerTitleStyle: { fontWeight: "600", fontSize: 17 },
          contentStyle: { backgroundColor: "#0a0b10" },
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
