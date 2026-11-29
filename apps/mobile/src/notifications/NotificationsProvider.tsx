import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import { AppState } from "react-native";

import {
  createSession,
  loadSession,
  requestChallenge,
  signChallenge,
  signOut,
  type ApiSession,
} from "@/api/session";
import { SignerKeyError, useSigner } from "@/signer";

import {
  getPushPermission,
  isRegistered,
  proposalHashFromNotification,
  registerPushToken,
  requestPushPermission,
  unregisterPushToken,
  type PushPermission,
} from "./push";

/**
 * Notifications and the Cosignly API session for this phone's signer.
 *
 * - `session`: lets the app read the proposal index and register its push
 *   token. Created by `enable()` (one biometric prompt) or as a side effect of
 *   proposing / approving (same prompt as the signature).
 * - The push token is re-registered silently on launch and when the app
 *   returns to the foreground, if it changed and the session is still good.
 */

export type EnableResult = "on" | "denied" | "failed";

export interface NotificationsState {
  permission: PushPermission | "unknown";
  session: ApiSession | null;
  /** This phone's token is registered for the current signer. */
  registered: boolean;
  /** Asks for permission, signs in (biometric prompt) and registers. */
  enable: () => Promise<EnableResult>;
  /** Call when a flow created a session (propose / approve), so the token gets registered. */
  adoptSession: (session: ApiSession) => void;
  /** Unregisters this phone and signs out of the API (before removing the key). */
  disconnect: () => Promise<void>;
}

interface Snapshot {
  permission: PushPermission;
  session: ApiSession | null;
  registered: boolean;
}

const inert: NotificationsState = {
  permission: "unknown",
  session: null,
  registered: false,
  enable: async () => "failed",
  adoptSession: () => undefined,
  disconnect: async () => undefined,
};

// Screens rendered without the provider (tests, previews) get an inert state.
const NotificationsContext = createContext<NotificationsState>(inert);

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { state: signer, unlock } = useSigner();
  const publicKey = signer.status === "ready" ? signer.publicKey : null;
  const [permission, setPermission] = useState<PushPermission | "unknown">("unknown");
  const [session, setSession] = useState<ApiSession | null>(null);
  const [registered, setRegistered] = useState(false);

  /**
   * Reads permission and session, and registers the push token when that needs
   * no prompt. Returns what to show; sets no state itself.
   */
  const read = useCallback(async (): Promise<Snapshot | null> => {
    if (!publicKey) return null;
    const [perm, stored] = await Promise.all([
      getPushPermission().catch(() => "undetermined" as const),
      loadSession(publicKey),
    ]);
    if (perm === "granted" && stored) await registerPushToken(stored).catch(() => undefined);
    return {
      permission: perm,
      session: stored,
      registered: perm === "granted" && (await isRegistered(publicKey)),
    };
  }, [publicKey]);

  const apply = useCallback((snapshot: Snapshot | null) => {
    if (!snapshot) return;
    setPermission(snapshot.permission);
    setSession(snapshot.session);
    setRegistered(snapshot.registered);
  }, []);

  useEffect(() => {
    let active = true;
    const run = () =>
      void read().then((snapshot) => {
        if (active) apply(snapshot);
      });
    run();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") run();
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, [read, apply]);

  const enable = useCallback(async (): Promise<EnableResult> => {
    if (!publicKey) return "failed";
    const perm = await requestPushPermission().catch(() => "denied" as const);
    setPermission(perm);
    try {
      let current = await loadSession(publicKey);
      if (!current) {
        const challenge = await requestChallenge(publicKey);
        const signature = await unlock("Turn on Cosignly notifications", (keypair) =>
          signChallenge(keypair, challenge),
        );
        current = await createSession(challenge, signature);
      }
      setSession(current);
      if (perm !== "granted") return "denied";
      await registerPushToken(current, true);
      setRegistered(true);
      return "on";
    } catch (e) {
      // Biometric errors are shown by the caller; everything else is "failed".
      if (e instanceof SignerKeyError) throw e;
      return "failed";
    }
  }, [publicKey, unlock]);

  const adoptSession = useCallback(
    (next: ApiSession) => {
      setSession(next);
      void read().then(apply);
    },
    [read, apply],
  );

  const disconnect = useCallback(async () => {
    if (!publicKey) return;
    await unregisterPushToken(await loadSession(publicKey));
    await signOut(publicKey);
    setSession(null);
    setRegistered(false);
  }, [publicKey]);

  // Without a signer key there is nothing to be signed in as.
  const value = useMemo<NotificationsState>(
    () => ({
      permission,
      session: publicKey ? session : null,
      registered: publicKey ? registered : false,
      enable,
      adoptSession,
      disconnect,
    }),
    [publicKey, permission, session, registered, enable, adoptSession, disconnect],
  );

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

export function useNotifications(): NotificationsState {
  return useContext(NotificationsContext);
}

/**
 * Opens the proposal when a notification is tapped, also when the tap started
 * the app (cold start). Mount once, after the navigator is ready.
 */
export function useNotificationTaps(enabled: boolean): void {
  const handled = useRef(new Set<string>());

  useEffect(() => {
    if (!enabled) return;
    const open = (response: Notifications.NotificationResponse) => {
      const id = response.notification.request.identifier;
      if (handled.current.has(id)) return;
      handled.current.add(id);
      const hash = proposalHashFromNotification(response.notification);
      if (!hash) return;
      router.push({ pathname: "/proposal/[hash]", params: { hash } });
      Notifications.clearLastNotificationResponse();
    };
    const last = Notifications.getLastNotificationResponse();
    if (last) open(last);
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [enabled]);
}
