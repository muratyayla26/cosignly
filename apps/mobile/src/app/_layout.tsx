// Import each weight by path so only these four font files are bundled.
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { Inter_700Bold } from "@expo-google-fonts/inter/700Bold";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";

import { useStackScreenOptions } from "@/lib/stackOptions";
import {
  configureNotifications,
  NotificationsProvider,
  useNotificationTaps,
} from "@/notifications";
import { SignerProvider, useSigner } from "@/signer";
import { ThemeProvider, useTheme } from "@/theme";
import { VaultNamesProvider } from "@/vaults/names";

// Keep the native splash up until fonts, the stored theme choice and the signer
// state are ready (no flash, no glimpse of the wrong first screen).
void SplashScreen.preventAutoHideAsync();
// Show notifications while the app is open too.
configureNotifications();

export default function RootLayout() {
  return (
    <ThemeProvider>
      <SignerProvider>
        <NotificationsProvider>
          <VaultNamesProvider>
            <RootStack />
          </VaultNamesProvider>
        </NotificationsProvider>
      </SignerProvider>
    </ThemeProvider>
  );
}

function RootStack() {
  const { scheme, ready } = useTheme();
  const screenOptions = useStackScreenOptions();
  const { state: signer } = useSigner();
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });
  // A font error should not block the app; system font is the fallback.
  const loaded = ready && signer.status !== "loading" && (fontsLoaded || fontError !== null);

  useEffect(() => {
    if (loaded) void SplashScreen.hideAsync();
  }, [loaded]);
  // A tapped notification opens its proposal, also on a cold start (once the navigator is up).
  useNotificationTaps(loaded && signer.status === "ready");

  if (!loaded) return null;

  return (
    <>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      <Stack screenOptions={screenOptions}>
        <Stack.Screen name="index" options={{ title: "Cosignly", headerShown: false }} />
        <Stack.Screen name="settings" options={{ title: "Settings" }} />
        <Stack.Screen name="vault/[id]" options={{ title: "Vault" }} />
        <Stack.Screen name="history/[vaultId]" options={{ title: "Activity" }} />
        <Stack.Screen name="vault-setup" options={{ headerShown: false }} />
        <Stack.Screen name="propose/[vaultId]" options={{ title: "Propose payment" }} />
        <Stack.Screen name="proposal/[hash]" options={{ title: "Payment" }} />
        <Stack.Screen name="proposal/open" options={{ title: "Open a proposal" }} />
        <Stack.Screen name="design" options={{ title: "Design preview" }} />
        <Stack.Screen name="onboarding/index" options={{ headerShown: false }} />
        <Stack.Screen name="onboarding/recovery" options={{ title: "" }} />
        <Stack.Screen name="onboarding/import" options={{ title: "Use an existing key" }} />
        <Stack.Screen
          name="onboarding/ready"
          options={{ headerShown: false, gestureEnabled: false }}
        />
      </Stack>
    </>
  );
}
