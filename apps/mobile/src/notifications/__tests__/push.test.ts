import type * as Notifications from "expo-notifications";

import { fakeApi } from "@/api/__tests__/fakeApi";

import * as NotificationsModule from "expo-notifications";

import {
  getPushPermission,
  proposalHashFromNotification,
  registerPushToken,
  requestPushPermission,
  unregisterPushToken,
} from "../push";

let mockToken = "ExponentPushToken[aaa]";
jest.mock("expo-notifications", () => ({
  AndroidImportance: { HIGH: 4 },
  setNotificationChannelAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(async () => ({ type: "expo", data: mockToken })),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
}));
jest.mock("expo-constants", () => ({ expoConfig: { extra: { eas: { projectId: "p1" } } } }));

const HASH = "cd".repeat(32);
const notification = (data: Record<string, unknown>) =>
  ({ request: { identifier: "n1", content: { data } } }) as unknown as Notifications.Notification;

describe("proposalHashFromNotification", () => {
  it("reads the hash or the cosignly:// link, and ignores anything else", () => {
    expect(proposalHashFromNotification(notification({ hash: HASH }))).toBe(HASH);
    expect(proposalHashFromNotification(notification({ url: `cosignly://proposal/${HASH}` }))).toBe(
      HASH,
    );
    expect(
      proposalHashFromNotification(notification({ hash: "nope", url: "https://evil.example" })),
    ).toBeNull();
    expect(proposalHashFromNotification(notification({}))).toBeNull();
  });
});

describe("registerPushToken", () => {
  const session = {
    token: "t",
    signer: "GCFA5GKYNJDLCLHLGJMYKBASQ2JNN43T67MS6GALL6CGKEPMSELOORJ7",
    expiresAt: 9e9,
  };

  it("sends only the push token and platform, and skips when nothing changed", async () => {
    const api = fakeApi();
    await registerPushToken(session);
    expect(api.calls).toEqual([
      {
        method: "PUT",
        path: "/devices",
        body: { pushToken: mockToken, platform: "ios" },
        token: "t",
      },
    ]);

    await registerPushToken(session);
    expect(api.calls).toHaveLength(1);

    mockToken = "ExponentPushToken[bbb]";
    await registerPushToken(session);
    expect(api.calls).toHaveLength(2);

    await unregisterPushToken(session);
    expect(api.calls[2]).toMatchObject({
      method: "DELETE",
      path: "/devices",
      body: { pushToken: mockToken },
    });
  });
});

describe("push permission", () => {
  const answer = (status: string, canAskAgain: boolean) =>
    ({ status, canAskAgain, granted: status === "granted", expires: "never" }) as never;

  it("treats a permission Android has never asked for as unanswered", async () => {
    // Android 13+ reports "denied" with canAskAgain before the first prompt.
    jest.mocked(NotificationsModule.getPermissionsAsync).mockResolvedValue(answer("denied", true));
    await expect(getPushPermission()).resolves.toBe("undetermined");
  });

  it("is denied only when the system won't ask again", async () => {
    jest.mocked(NotificationsModule.getPermissionsAsync).mockResolvedValue(answer("denied", false));
    await expect(getPushPermission()).resolves.toBe("denied");
    jest.mocked(NotificationsModule.getPermissionsAsync).mockResolvedValue(answer("granted", true));
    await expect(getPushPermission()).resolves.toBe("granted");
  });

  it("shows the system prompt when unanswered", async () => {
    jest.mocked(NotificationsModule.getPermissionsAsync).mockResolvedValue(answer("denied", true));
    jest
      .mocked(NotificationsModule.requestPermissionsAsync)
      .mockResolvedValue(answer("granted", true));
    await expect(requestPushPermission()).resolves.toBe("granted");
    expect(NotificationsModule.requestPermissionsAsync).toHaveBeenCalled();
  });
});
