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
  clearPushPrefs,
  getPushPermission,
  isRegistered,
  loadPushPrefs,
  proposalHashFromNotification,
  registerPushToken,
  requestPushPermission,
  savePushPrefs,
  unregisterPushToken,
  type PushPermission,
  type PushPrefs,
} from "./push";

/**
 * Notifications and the Cosignly API session for this phone's signer.
 *
 * - `session`: lets the app read the proposal index and register its push
 *   token. Created by `enable()` (one biometric prompt) or as a side effect of
 *   proposing / approving (same prompt as the signature).
 * - The push token is re-registered silently on launch and when the app
 *   returns to the foreground, if it changed and the session is still good,
 *   unless notifications were turned off in Settings.
 * - The first time Home opens, `askOnce()` shows the system prompt and, if
 *   allowed, signs in so the phone gets registered.
 */

export type EnableResult = "on" | "denied" | "failed";

export interface NotificationsState {
  permission: PushPermission | "unknown";
  session: ApiSession | null;
  /** This phone's token is registered for the current signer. */
  registered: boolean;
  /** Turned off in Settings. */
  optedOut: boolean;
  /** The home card was closed. */
  cardDismissed: boolean;
  /** Notifications received while the app was open; lists that show proposals reload when it changes. */
  received: number;
  /** Asks for permission, signs in (biometric prompt) and registers. */
  enable: () => Promise<EnableResult>;
  /** Turns notifications off for this phone (Settings switch). */
  disable: () => Promise<void>;
  /** The first-launch prompt: runs `enable()` once per install. */
  askOnce: () => Promise<void>;
  /** Closes the home card for good (Settings still has the switch). */
  dismissCard: () => void;
  /** Call when a flow created a session (propose / approve), so the token gets registered. */
  adoptSession: (session: ApiSession) => void;
  /** Unregisters this phone and signs out of the API (before removing the key). */
  disconnect: () => Promise<void>;
}

interface Snapshot {
  permission: PushPermission;
  session: ApiSession | null;
  registered: boolean;
  prefs: PushPrefs;
}

const inert: NotificationsState = {
  permission: "unknown",
  session: null,
  registered: false,
  optedOut: false,
  cardDismissed: false,
  received: 0,
  enable: async () => "failed",
  disable: async () => undefined,
  askOnce: async () => undefined,
  dismissCard: () => undefined,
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
  const [prefs, setPrefs] = useState<PushPrefs | null>(null);
  const [received, setReceived] = useState(0);
  useEffect(() => {
    const sub = Notifications.addNotificationReceivedListener(() => setReceived((n) => n + 1));
    return () => sub.remove();
  }, []);
  // Bumped by every action that sets state, so a background read started before it can't undo it.
  const generation = useRef(0);

  /**
   * Reads permission and session, and registers the push token when that needs
   * no prompt. Returns what to show; sets no state itself.
   */
  const read = useCallback(async (): Promise<Snapshot | null> => {
    if (!publicKey) return null;
    const [perm, stored, saved] = await Promise.all([
      getPushPermission().catch(() => "undetermined" as const),
      loadSession(publicKey),
      loadPushPrefs(),
    ]);
    const wanted = perm === "granted" && !saved.optedOut;
    if (wanted && stored) await registerPushToken(stored).catch(() => undefined);
    return {
      permission: perm,
      session: stored,
      registered: wanted && (await isRegistered(publicKey)),
      prefs: saved,
    };
  }, [publicKey]);

  const apply = useCallback((snapshot: Snapshot | null) => {
    if (!snapshot) return;
    setPermission(snapshot.permission);
    setSession(snapshot.session);
    setRegistered(snapshot.registered);
    setPrefs(snapshot.prefs);
  }, []);

  /** Reads and applies, unless an action changed the state in the meantime. */
  const refresh = useCallback(async () => {
    const started = generation.current;
    const snapshot = await read();
    if (generation.current === started) apply(snapshot);
  }, [read, apply]);

  useEffect(() => {
    let active = true;
    const run = () => {
      const started = generation.current;
      void read().then((snapshot) => {
        if (active && generation.current === started) apply(snapshot);
      });
    };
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
    generation.current += 1;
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
      generation.current += 1;
      setSession(current);
      if (perm !== "granted") return "denied";
      await registerPushToken(current, true);
      generation.current += 1;
      setRegistered(true);
      setPrefs(await savePushPrefs({ optedOut: false }));
      return "on";
    } catch (e) {
      // Biometric errors are shown by the caller; everything else is "failed".
      if (e instanceof SignerKeyError) throw e;
      return "failed";
    }
  }, [publicKey, unlock]);

  const disable = useCallback(async () => {
    if (!publicKey) return;
    await unregisterPushToken(await loadSession(publicKey));
    generation.current += 1;
    setRegistered(false);
    setPrefs(await savePushPrefs({ optedOut: true }));
  }, [publicKey]);

  const asking = useRef(false);
  const askOnce = useCallback(async () => {
    if (!publicKey || asking.current) return;
    asking.current = true;
    const saved = await loadPushPrefs();
    if (saved.asked) return;
    generation.current += 1;
    setPrefs(await savePushPrefs({ asked: true }));
    // Already on (e.g. turned on from a proposal), or the system won't ask: nothing to do.
    if (saved.optedOut || (await isRegistered(publicKey))) return;
    if ((await getPushPermission().catch(() => "denied" as const)) === "denied") return;
    // A cancelled prompt just leaves the home card in place.
    await enable().catch(() => undefined);
  }, [publicKey, enable]);

  const dismissCard = useCallback(() => {
    generation.current += 1;
    setPrefs((current) => (current ? { ...current, cardDismissed: true } : current));
    void savePushPrefs({ cardDismissed: true });
  }, []);

  const adoptSession = useCallback(
    (next: ApiSession) => {
      generation.current += 1;
      setSession(next);
      void refresh();
    },
    [refresh],
  );

  const disconnect = useCallback(async () => {
    if (!publicKey) return;
    await unregisterPushToken(await loadSession(publicKey));
    await signOut(publicKey);
    await clearPushPrefs();
    asking.current = false;
    generation.current += 1;
    setSession(null);
    setRegistered(false);
    setPrefs(null);
  }, [publicKey]);

  // Without a signer key there is nothing to be signed in as.
  const value = useMemo<NotificationsState>(
    () => ({
      permission,
      session: publicKey ? session : null,
      registered: publicKey ? registered : false,
      optedOut: prefs?.optedOut ?? false,
      // Hidden until the stored choice is known, so a closed card doesn't flash on launch.
      cardDismissed: prefs?.cardDismissed ?? true,
      received,
      enable,
      disable,
      askOnce,
      dismissCard,
      adoptSession,
      disconnect,
    }),
    [
      publicKey,
      permission,
      session,
      registered,
      prefs,
      received,
      enable,
      disable,
      askOnce,
      dismissCard,
      adoptSession,
      disconnect,
    ],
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
