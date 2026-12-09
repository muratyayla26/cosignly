import { fireEvent, render, screen } from "@testing-library/react-native";
import * as Linking from "expo-linking";
import { router } from "expo-router";
import type { ReactElement } from "react";

import { SignerErrorBanner, SignerKeyError } from "@/signer";
import { ThemeProvider } from "@/theme";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("expo-linking", () => ({ openSettings: jest.fn() }));

async function renderUi(ui: ReactElement) {
  return await render(<ThemeProvider initialPreference="light">{ui}</ThemeProvider>);
}

beforeEach(() => jest.clearAllMocks());

describe("SignerErrorBanner", () => {
  it("leads a locked key to Settings, where it can be replaced", async () => {
    await renderUi(<SignerErrorBanner error={new SignerKeyError("invalidated")} />);
    expect(screen.getByText("This key can no longer be unlocked")).toBeTruthy();
    await fireEvent.press(screen.getByText("Open Settings"));
    expect(router.push).toHaveBeenCalledWith("/settings");
  });

  it("doesn't link to Settings from Settings itself", async () => {
    await renderUi(<SignerErrorBanner error={new SignerKeyError("invalidated")} inSettings />);
    expect(screen.queryByText("Open Settings")).toBeNull();
  });

  it("opens the phone's settings when biometrics aren't set up", async () => {
    await renderUi(<SignerErrorBanner error={new SignerKeyError("biometrics-unavailable")} />);
    await fireEvent.press(screen.getByText("Open phone settings"));
    expect(Linking.openSettings).toHaveBeenCalled();
  });

  it("only explains a cancelled prompt; trying again is the same button", async () => {
    await renderUi(<SignerErrorBanner error={new SignerKeyError("cancelled")} />);
    expect(screen.getByText("Not confirmed")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
