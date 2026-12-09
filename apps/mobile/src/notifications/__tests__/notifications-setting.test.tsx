import { fireEvent, render, screen } from "@testing-library/react-native";
import * as Linking from "expo-linking";

import { ThemeProvider } from "@/theme";

import { NotificationsSetting } from "../NotificationsSetting";
import { useNotifications, type NotificationsState } from "../NotificationsProvider";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("expo-linking", () => ({ openSettings: jest.fn() }));
jest.mock("../NotificationsProvider", () => ({ useNotifications: jest.fn() }));

function state(overrides: Partial<NotificationsState>): NotificationsState {
  return {
    permission: "granted",
    session: null,
    registered: false,
    optedOut: false,
    cardDismissed: false,
    received: 0,
    enable: jest.fn(async () => "on" as const),
    disable: jest.fn(async () => undefined),
    askOnce: jest.fn(),
    dismissCard: jest.fn(),
    adoptSession: jest.fn(),
    disconnect: jest.fn(),
    ...overrides,
  };
}

const renderSetting = () =>
  render(
    <ThemeProvider initialPreference="light">
      <NotificationsSetting />
    </ThemeProvider>,
  );

const toggle = () => screen.getByLabelText("Payment notifications");

beforeEach(() => jest.clearAllMocks());

it("turns notifications off", async () => {
  const s = state({ registered: true });
  jest.mocked(useNotifications).mockReturnValue(s);
  await renderSetting();
  expect(toggle().props.value).toBe(true);
  await fireEvent(toggle(), "valueChange", false);
  expect(s.disable).toHaveBeenCalled();
  expect(s.enable).not.toHaveBeenCalled();
});

it("turns notifications on", async () => {
  const s = state({ optedOut: true, permission: "undetermined" });
  jest.mocked(useNotifications).mockReturnValue(s);
  await renderSetting();
  expect(toggle().props.value).toBe(false);
  await fireEvent(toggle(), "valueChange", true);
  expect(s.enable).toHaveBeenCalled();
});

it("opens the phone's settings when notifications are blocked there", async () => {
  const s = state({ permission: "denied", registered: true });
  jest.mocked(useNotifications).mockReturnValue(s);
  await renderSetting();
  expect(toggle().props.value).toBe(false);
  await fireEvent(toggle(), "valueChange", true);
  expect(Linking.openSettings).toHaveBeenCalledTimes(1);
  expect(s.enable).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "Open phone settings" }));
  expect(Linking.openSettings).toHaveBeenCalledTimes(2);
});

it("says why it couldn't turn on", async () => {
  const s = state({ enable: jest.fn(async () => "failed" as const) });
  jest.mocked(useNotifications).mockReturnValue(s);
  await renderSetting();
  await fireEvent(toggle(), "valueChange", true);
  expect(await screen.findByText(/Couldn't reach Cosignly/)).toBeTruthy();
});
