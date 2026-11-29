import { render } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";

import { useNotificationTaps } from "../NotificationsProvider";

const HASH = "ef".repeat(32);
let mockLast: unknown = null;
let mockListener: ((response: unknown) => void) | null = null;
jest.mock("expo-notifications", () => ({
  getLastNotificationResponse: jest.fn(() => mockLast),
  clearLastNotificationResponse: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn((listener: (r: unknown) => void) => {
    mockListener = listener;
    return { remove: jest.fn() };
  }),
}));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));

const response = (id: string, data: Record<string, unknown>) => ({
  notification: { request: { identifier: id, content: { data } } },
});

function Probe({ enabled }: { enabled: boolean }) {
  useNotificationTaps(enabled);
  return null;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockLast = null;
  mockListener = null;
});

it("opens the proposal from the notification that started the app (cold start), once", async () => {
  mockLast = response("cold", {
    kind: "approval_needed",
    hash: HASH,
    url: `cosignly://proposal/${HASH}`,
  });
  const view = await render(<Probe enabled />);
  expect(router.push).toHaveBeenCalledWith({
    pathname: "/proposal/[hash]",
    params: { hash: HASH },
  });
  expect(Notifications.clearLastNotificationResponse).toHaveBeenCalled();

  // Same response delivered again by the listener: not opened twice.
  mockListener?.(mockLast);
  expect(router.push).toHaveBeenCalledTimes(1);
  await view.unmount();
});

it("opens the proposal when a notification is tapped while the app runs", async () => {
  await render(<Probe enabled />);
  expect(router.push).not.toHaveBeenCalled();
  mockListener?.(response("warm", { hash: HASH }));
  expect(router.push).toHaveBeenCalledWith({
    pathname: "/proposal/[hash]",
    params: { hash: HASH },
  });
  mockListener?.(response("junk", { url: "https://example.com" }));
  expect(router.push).toHaveBeenCalledTimes(1);
});

it("waits until the app is ready (fonts, signer) before navigating", async () => {
  mockLast = response("early", { hash: HASH });
  const view = await render(<Probe enabled={false} />);
  expect(router.push).not.toHaveBeenCalled();
  await view.rerender(<Probe enabled />);
  expect(router.push).toHaveBeenCalledTimes(1);
});
