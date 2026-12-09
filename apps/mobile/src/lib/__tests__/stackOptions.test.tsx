import { renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { useStackScreenOptions } from "@/lib/stackOptions";
import { ThemeProvider } from "@/theme";

function optionsFor(preference: "light" | "dark") {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ThemeProvider initialPreference={preference}>{children}</ThemeProvider>
  );
  return renderHook(() => useStackScreenOptions(), { wrapper });
}

describe("useStackScreenOptions", () => {
  it("sets every screen's status bar from the app theme", async () => {
    expect((await optionsFor("dark")).result.current.statusBarStyle).toBe("light");
    expect((await optionsFor("light")).result.current.statusBarStyle).toBe("dark");
  });

  it("gives the native header the app theme, not the navigation default", async () => {
    expect((await optionsFor("dark")).result.current.headerUserInterfaceStyle).toBe("dark");
    expect((await optionsFor("light")).result.current.headerUserInterfaceStyle).toBe("light");
  });
});
