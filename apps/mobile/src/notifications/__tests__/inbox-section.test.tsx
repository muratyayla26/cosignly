import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";

import { apiProposal, fakeApi } from "@/api/__tests__/fakeApi";
import { ThemeProvider } from "@/theme";

import { InboxSection } from "../InboxSection";
import { useNotifications, type NotificationsState } from "../NotificationsProvider";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("expo-linking", () => ({ openSettings: jest.fn() }));
jest.mock("../NotificationsProvider", () => ({ useNotifications: jest.fn() }));

const VAULT = "GDDTBEBLVLD32OEMRUEXH7KEHYK5VRVN6ZXAJF7NIWMUG3ATUGTCNLOL";
const session = {
  token: "t",
  signer: "GCFA5GKYNJDLCLHLGJMYKBASQ2JNN43T67MS6GALL6CGKEPMSELOORJ7",
  expiresAt: 9e9,
};

function state(overrides: Partial<NotificationsState>): NotificationsState {
  return {
    permission: "granted",
    session: null,
    registered: false,
    enable: jest.fn(async () => "on" as const),
    adoptSession: jest.fn(),
    disconnect: jest.fn(),
    ...overrides,
  };
}

const renderSection = () =>
  render(
    <ThemeProvider initialPreference="light">
      <InboxSection vaultIds={[VAULT]} names={{ [VAULT]: "Team Vault" }} />
    </ThemeProvider>,
  );

it("offers to turn notifications on before the phone is signed in", async () => {
  const enable = jest.fn(async () => "denied" as const);
  jest.mocked(useNotifications).mockReturnValue(state({ enable }));
  await renderSection();
  await fireEvent.press(screen.getByRole("button", { name: "Turn on notifications" }));
  expect(enable).toHaveBeenCalled();
  expect(await screen.findByText(/turn them on in your phone's settings/)).toBeTruthy();
});

it("lists payments waiting for approval and opens one", async () => {
  const api = fakeApi();
  const hash = "ab".repeat(32);
  api.proposalsByVault[VAULT] = [
    apiProposal({ hash, vaultId: VAULT, title: "Send 500 USDC to Alex" }),
  ];
  jest.mocked(useNotifications).mockReturnValue(state({ session, registered: true }));
  await renderSection();

  const row = await screen.findByRole("button", { name: /Send 500 USDC to Alex, Team Vault/ });
  await fireEvent.press(row);
  expect(router.push).toHaveBeenCalledWith({ pathname: "/proposal/[hash]", params: { hash } });
});

it("warns when notifications are off in the phone's settings", async () => {
  fakeApi();
  jest.mocked(useNotifications).mockReturnValue(state({ session, permission: "denied" }));
  await renderSection();
  expect(screen.getByText("Notifications are off")).toBeTruthy();
});
