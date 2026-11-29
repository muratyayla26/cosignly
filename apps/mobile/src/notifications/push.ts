import { parseProposalLink, type ApiDevice, type DevicePlatform } from "@cosignly/shared";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { apiFetch } from "@/api/client";
import type { ApiSession } from "@/api/session";

/**
 * Push notifications through Expo (APNs / FCM). The API sends "Approval
 * needed" and "Payment sent"; each carries the proposal hash and
 * `cosignly://proposal/<hash>` so a tap opens the review screen.
 */

/** Android channel the API's pushes land in (also the FCM default channel in app.json). */
export const ANDROID_CHANNEL_ID = "default";
const REGISTERED_ITEM = "cosignly.push.registered";
const PREFS_ITEM = "cosignly.push.prefs";

export type PushPermission = "granted" | "denied" | "undetermined";

/** Show notifications while the app is open too. Call once at startup. */
export function configureNotifications(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

/** Android 8+ needs a channel before the first notification (and before asking on Android 13+). */
async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
    name: "Approvals and payments",
    importance: Notifications.AndroidImportance.HIGH,
  });
}

/**
 * `denied` only when the system won't show the prompt again. Android 13+
 * reports a permission it has never asked for as `denied` with
 * `canAskAgain: true`; that still counts as unanswered.
 */
function toPushPermission({
  status,
  canAskAgain,
}: Pick<Notifications.NotificationPermissionsStatus, "status" | "canAskAgain">): PushPermission {
  if (status === "granted") return "granted";
  return canAskAgain ? "undetermined" : "denied";
}

export async function getPushPermission(): Promise<PushPermission> {
  return toPushPermission(await Notifications.getPermissionsAsync());
}

/** Shows the system prompt if the user hasn't answered yet. */
export async function requestPushPermission(): Promise<PushPermission> {
  await ensureAndroidChannel();
  const current = await getPushPermission();
  if (current !== "undetermined") return current;
  return toPushPermission(await Notifications.requestPermissionsAsync());
}

/** This install's Expo push token. Throws on simulators and without permission. */
export async function getPushToken(): Promise<string> {
  await ensureAndroidChannel();
  const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)
    ?.eas?.projectId;
  const { data } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : {});
  return data;
}

interface Registered {
  signer: string;
  pushToken: string;
}

async function loadRegistered(): Promise<Registered | null> {
  try {
    const raw = await AsyncStorage.getItem(REGISTERED_ITEM);
    return raw ? (JSON.parse(raw) as Registered) : null;
  } catch {
    return null;
  }
}

/** Whether this phone's token is registered for `signer` (as far as this phone knows). */
export async function isRegistered(signer: string): Promise<boolean> {
  return (await loadRegistered())?.signer === signer;
}

/**
 * Registers this phone's push token for the signed-in signer, unless it already
 * is. Only the Expo push token and the platform are sent.
 */
export async function registerPushToken(session: ApiSession, force = false): Promise<void> {
  const pushToken = await getPushToken();
  const registered = await loadRegistered();
  if (!force && registered?.signer === session.signer && registered.pushToken === pushToken) return;
  const platform: DevicePlatform = Platform.OS === "ios" ? "ios" : "android";
  await apiFetch<ApiDevice>("/devices", {
    method: "PUT",
    token: session.token,
    body: { pushToken, platform },
  });
  await AsyncStorage.setItem(
    REGISTERED_ITEM,
    JSON.stringify({ signer: session.signer, pushToken } satisfies Registered),
  );
}

/** Stops pushes to this phone (best effort), e.g. before the key is removed. */
export async function unregisterPushToken(session: ApiSession | null): Promise<void> {
  const registered = await loadRegistered();
  if (session && registered) {
    await apiFetch("/devices", {
      method: "DELETE",
      token: session.token,
      body: { pushToken: registered.pushToken },
    }).catch(() => undefined);
  }
  await AsyncStorage.removeItem(REGISTERED_ITEM);
}

/** This install's notification choices. */
export interface PushPrefs {
  /** The first-launch prompt has run. */
  asked: boolean;
  /** The home card was closed. */
  cardDismissed: boolean;
  /** Turned off in Settings: don't register this phone again until turned back on. */
  optedOut: boolean;
}

const NO_PREFS: PushPrefs = { asked: false, cardDismissed: false, optedOut: false };

export async function loadPushPrefs(): Promise<PushPrefs> {
  try {
    const raw = await AsyncStorage.getItem(PREFS_ITEM);
    return raw ? { ...NO_PREFS, ...(JSON.parse(raw) as Partial<PushPrefs>) } : NO_PREFS;
  } catch {
    return NO_PREFS;
  }
}

export async function savePushPrefs(patch: Partial<PushPrefs>): Promise<PushPrefs> {
  const next = { ...(await loadPushPrefs()), ...patch };
  await AsyncStorage.setItem(PREFS_ITEM, JSON.stringify(next));
  return next;
}

/** Forgets the choices, e.g. when the key is removed (a new key starts fresh). */
export async function clearPushPrefs(): Promise<void> {
  await AsyncStorage.removeItem(PREFS_ITEM);
}

/** The proposal a tapped notification points to, or `null`. */
export function proposalHashFromNotification(
  notification: Notifications.Notification,
): string | null {
  const data = notification.request.content.data as { hash?: unknown; url?: unknown } | undefined;
  if (typeof data?.hash === "string" && /^[0-9a-f]{64}$/.test(data.hash)) return data.hash;
  if (typeof data?.url === "string") return parseProposalLink(data.url);
  return null;
}
