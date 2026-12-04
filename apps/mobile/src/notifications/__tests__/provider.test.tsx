import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, render } from "@testing-library/react-native";
import { useEffect } from "react";

import * as push from "../push";
import {
  NotificationsProvider,
  useNotifications,
  type NotificationsState,
} from "../NotificationsProvider";

const SIGNER = "GCFA5GKYNJDLCLHLGJMYKBASQ2JNN43T67MS6GALL6CGKEPMSELOORJ7";
const session = { token: "t", signer: SIGNER, expiresAt: 9e9 };

const mockUnlock = jest.fn(async (_prompt: string, use: (k: unknown) => unknown) => use({}));
jest.mock("@/signer", () => ({
  ...jest.requireActual("@/signer/keyStore"),
  useSigner: () => ({ state: { status: "ready", publicKey: SIGNER }, unlock: mockUnlock }),
}));

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("expo-notifications", () => ({
  addNotificationReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
}));

let mockStoredSession: typeof session | null = null;
jest.mock("@/api/session", () => ({
  loadSession: jest.fn(async () => mockStoredSession),
  requestChallenge: jest.fn(async () => ({ nonce: "n" })),
  signChallenge: jest.fn(() => "sig"),
  createSession: jest.fn(async () => {
    mockStoredSession = session;
    return session;
  }),
  signOut: jest.fn(async () => undefined),
}));

jest.mock("../push", () => ({
  ...jest.requireActual("../push"),
  getPushPermission: jest.fn(),
  requestPushPermission: jest.fn(),
  registerPushToken: jest.fn(),
  unregisterPushToken: jest.fn(),
}));

let current: NotificationsState;
function Probe() {
  const value = useNotifications();
  useEffect(() => {
    current = value;
  });
  return null;
}

const mount = async () => {
  await render(
    <NotificationsProvider>
      <Probe />
    </NotificationsProvider>,
  );
  await act(async () => undefined);
};

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  mockStoredSession = null;
  jest.mocked(push.getPushPermission).mockResolvedValue("undetermined");
  jest.mocked(push.requestPushPermission).mockResolvedValue("granted");
  jest.mocked(push.registerPushToken).mockImplementation(async (s) => {
    await AsyncStorage.setItem(
      "cosignly.push.registered",
      JSON.stringify({ signer: s.signer, pushToken: "ExponentPushToken[a]" }),
    );
  });
  jest.mocked(push.unregisterPushToken).mockImplementation(async () => {
    await AsyncStorage.removeItem("cosignly.push.registered");
  });
});

it("asks once on first launch: system prompt, then sign-in, then registers", async () => {
  await mount();
  await act(() => current.askOnce());
  expect(push.requestPushPermission).toHaveBeenCalledTimes(1);
  expect(mockUnlock).toHaveBeenCalledWith("Turn on Cosignly notifications", expect.any(Function));
  expect(push.registerPushToken).toHaveBeenCalledWith(session, true);
  expect(current.registered).toBe(true);

  await act(() => current.askOnce());
  expect(push.requestPushPermission).toHaveBeenCalledTimes(1);
});

it("doesn't ask when the system won't show the prompt", async () => {
  jest.mocked(push.getPushPermission).mockResolvedValue("denied");
  await mount();
  await act(() => current.askOnce());
  expect(push.requestPushPermission).not.toHaveBeenCalled();
  expect(mockUnlock).not.toHaveBeenCalled();
});

it("stays off after being turned off, also across launches", async () => {
  mockStoredSession = session;
  jest.mocked(push.getPushPermission).mockResolvedValue("granted");
  await mount();
  expect(push.registerPushToken).toHaveBeenCalledTimes(1); // silent re-register on launch
  expect(current.registered).toBe(true);

  await act(() => current.disable());
  expect(push.unregisterPushToken).toHaveBeenCalledWith(session);
  expect(current.registered).toBe(false);
  expect(current.optedOut).toBe(true);

  jest.mocked(push.registerPushToken).mockClear();
  await mount();
  expect(push.registerPushToken).not.toHaveBeenCalled();
  expect(current.optedOut).toBe(true);

  await act(async () => {
    await current.enable();
  });
  expect(current.registered).toBe(true);
  expect(current.optedOut).toBe(false);
});

it("remembers a closed card", async () => {
  await mount();
  expect(current.cardDismissed).toBe(false);
  await act(async () => current.dismissCard());
  expect(current.cardDismissed).toBe(true);
  await mount();
  expect(current.cardDismissed).toBe(true);
});
