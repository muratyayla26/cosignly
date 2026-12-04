import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as Linking from "expo-linking";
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
    optedOut: false,
    cardDismissed: false,
    received: 0,
    enable: jest.fn(async () => "on" as const),
    disable: jest.fn(),
    askOnce: jest.fn(),
    dismissCard: jest.fn(),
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

it("sends the user to the phone's settings when notifications are blocked there", async () => {
  fakeApi();
  jest.mocked(useNotifications).mockReturnValue(state({ session, permission: "denied" }));
  await renderSection();
  expect(screen.getByText("Notifications are off")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Open phone settings" }));
  expect(Linking.openSettings).toHaveBeenCalled();
});

it("closes the card", async () => {
  const dismissCard = jest.fn();
  jest.mocked(useNotifications).mockReturnValue(state({ dismissCard }));
  await renderSection();
  await fireEvent.press(screen.getByRole("button", { name: "Close" }));
  expect(dismissCard).toHaveBeenCalled();
});

it.each([
  ["closed", { cardDismissed: true }],
  ["turned off in Settings", { optedOut: true }],
  ["on", { registered: true }],
])("shows no card when notifications are %s", async (_, overrides) => {
  jest.mocked(useNotifications).mockReturnValue(state(overrides));
  await renderSection();
  expect(screen.queryByText("Get notified when a payment needs you")).toBeNull();
  expect(screen.queryByText("Notifications are off")).toBeNull();
});

it("reloads the list when Home is refreshed, so a sent payment leaves it", async () => {
  const api = fakeApi();
  const hash = "ab".repeat(32);
  api.proposalsByVault[VAULT] = [
    apiProposal({ hash, vaultId: VAULT, title: "Send 500 USDC to Alex" }),
  ];
  jest.mocked(useNotifications).mockReturnValue(state({ session, registered: true }));
  const ui = (refreshKey: number) => (
    <ThemeProvider initialPreference="light">
      <InboxSection vaultIds={[VAULT]} names={{}} refreshKey={refreshKey} />
    </ThemeProvider>
  );
  const view = await render(ui(0));
  expect(await screen.findByText("Send 500 USDC to Alex")).toBeTruthy();

  api.proposalsByVault[VAULT] = [apiProposal({ hash, vaultId: VAULT, status: "executed" })];
  await view.rerender(ui(1));
  await waitFor(() => expect(screen.queryByText("Send 500 USDC to Alex")).toBeNull());
});

it("reloads the list when a notification arrives while the app is open", async () => {
  const api = fakeApi();
  api.proposalsByVault[VAULT] = [];
  jest.mocked(useNotifications).mockReturnValue(state({ session, registered: true }));
  const view = await renderSection();
  await waitFor(() => expect(api.calls).toHaveLength(1));

  api.proposalsByVault[VAULT] = [apiProposal({ vaultId: VAULT, title: "Send 5 XLM to Sam" })];
  jest.mocked(useNotifications).mockReturnValue(state({ session, registered: true, received: 1 }));
  await view.rerender(
    <ThemeProvider initialPreference="light">
      <InboxSection vaultIds={[VAULT]} names={{ [VAULT]: "Team Vault" }} />
    </ThemeProvider>,
  );
  expect(await screen.findByText("Send 5 XLM to Sam")).toBeTruthy();
});
