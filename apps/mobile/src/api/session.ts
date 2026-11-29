import { authChallengeBytes, type AuthChallenge, type Keypair } from "@cosignly/shared";
import * as SecureStore from "expo-secure-store";

import { apiFetch } from "./client";

/**
 * Sign-in to the Cosignly API by signed challenge (ADR 0004). The API sends a
 * one-time nonce, the signer key signs a fixed text with it, and the API
 * returns a 30-day session token. The secret key never leaves the phone.
 *
 * The session token is not the key: it only lets this phone register its push
 * token and read the proposal index of its vaults. It is kept in secure storage
 * without biometrics, so using it doesn't prompt.
 */

const SESSION_ITEM = "cosignly.api.session";
/** Sign in again a day before the session runs out. */
const RENEW_BEFORE_SECONDS = 24 * 60 * 60;

export interface ApiSession {
  token: string;
  signer: string;
  /** Unix seconds. */
  expiresAt: number;
}

const options: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

/** The stored session for `signer`, if it is still good for at least a day. No prompt. */
export async function loadSession(signer: string): Promise<ApiSession | null> {
  try {
    const raw = await SecureStore.getItemAsync(SESSION_ITEM, options);
    if (!raw) return null;
    const session = JSON.parse(raw) as ApiSession;
    const now = Date.now() / 1000;
    if (session.signer !== signer || session.expiresAt - RENEW_BEFORE_SECONDS <= now) return null;
    return session;
  } catch {
    return null;
  }
}

export async function clearSession(): Promise<void> {
  await SecureStore.deleteItemAsync(SESSION_ITEM, options).catch(() => undefined);
}

/** Step 1: a challenge from the API (no prompt). */
export function requestChallenge(signer: string): Promise<AuthChallenge> {
  return apiFetch<AuthChallenge>("/auth/challenge", { method: "POST", body: { signer } });
}

/** Step 2, inside an unlock: the signature over the challenge (base64). */
export function signChallenge(keypair: Keypair, challenge: AuthChallenge): string {
  const signature = keypair.sign(authChallengeBytes(challenge));
  return btoa(String.fromCharCode(...signature));
}

/** Step 3: trade the signature for a session and store it. */
export async function createSession(
  challenge: AuthChallenge,
  signature: string,
): Promise<ApiSession> {
  const session = await apiFetch<ApiSession>("/auth/session", {
    method: "POST",
    body: { signer: challenge.signer, nonce: challenge.nonce, signature },
  });
  await SecureStore.setItemAsync(SESSION_ITEM, JSON.stringify(session), options);
  return session;
}

/** Signs out on the API (best effort) and forgets the session. */
export async function signOut(signer: string): Promise<void> {
  const session = await loadSession(signer);
  if (session) {
    await apiFetch("/auth/session", { method: "DELETE", token: session.token }).catch(
      () => undefined,
    );
  }
  await clearSession();
}

/**
 * Runs `withKey` inside one biometric unlock, and signs in to the API in the
 * same unlock if there is no usable session. So approving or proposing never
 * costs a second prompt. If the API can't be reached, `withKey` still runs and
 * `session` is `null`: the Stellar side never depends on Cosignly's server.
 */
export async function unlockWithSession<T>(
  signer: string,
  unlock: <R>(prompt: string, withKey: (keypair: Keypair) => R | Promise<R>) => Promise<R>,
  prompt: string,
  withKey: (keypair: Keypair) => T | Promise<T>,
): Promise<{ result: T; session: ApiSession | null }> {
  const existing = await loadSession(signer);
  const challenge = existing ? null : await requestChallenge(signer).catch(() => null);
  const { result, signature } = await unlock(prompt, async (keypair) => ({
    result: await withKey(keypair),
    signature: challenge ? signChallenge(keypair, challenge) : null,
  }));
  if (existing) return { result, session: existing };
  const session =
    challenge && signature ? await createSession(challenge, signature).catch(() => null) : null;
  return { result, session };
}
