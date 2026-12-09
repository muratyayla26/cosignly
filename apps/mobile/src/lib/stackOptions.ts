import type { NativeStackNavigationOptions } from "expo-router";

import { fonts, useTheme } from "@/theme";

/** Header style shared by the root stack and nested stacks (e.g. the vault setup wizard). */
export function useStackScreenOptions(): NativeStackNavigationOptions {
  const { colors, scheme } = useTheme();
  return {
    // iOS lets each screen pick its status bar style; left on "auto", screens with a header
    // disagreed with the app theme. Set it explicitly from the theme on every screen.
    statusBarStyle: scheme === "dark" ? "light" : "dark",
    headerStyle: { backgroundColor: colors.bg },
    headerTintColor: colors.primary,
    headerTitleStyle: { fontFamily: fonts.semibold, color: colors.text },
    headerShadowVisible: false,
    // Back button shows only the chevron, never the previous screen's title.
    headerBackButtonDisplayMode: "minimal",
    contentStyle: { backgroundColor: colors.bg },
  };
}
