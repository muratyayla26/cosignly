import { authChallengeBytes, type AuthChallenge } from "@cosignly/shared";
import { Keypair } from "@stellar/stellar-sdk/base";
import { exports } from "cloudflare:workers";

export const BASE = "https://cosignly-api.test";

let clients = 0;

/** Each request comes from a new client IP unless the test sets one, so rate limits don't interfere. */
export function call(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (!headers.has("cf-connecting-ip")) headers.set("cf-connecting-ip", `client-${++clients}`);
  return exports.default.fetch(new Request(`${BASE}${path}`, { ...init, headers }));
}

export function post(path: string, body: unknown, headers: HeadersInit = {}): Promise<Response> {
  return call(path, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

export function toBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

export async function requestChallenge(signer: string): Promise<AuthChallenge> {
  const response = await post("/auth/challenge", { signer });
  if (response.status !== 201) throw new Error(`challenge failed: ${response.status}`);
  return response.json();
}

/** Full sign-in as the app does it: challenge → sign with the signer key → session. */
export async function signIn(
  keypair = Keypair.random(),
): Promise<{ token: string; keypair: Keypair }> {
  const challenge = await requestChallenge(keypair.publicKey());
  const signature = keypair.sign(authChallengeBytes(challenge));
  const response = await post("/auth/session", {
    signer: keypair.publicKey(),
    nonce: challenge.nonce,
    signature: toBase64(signature),
  });
  if (response.status !== 201) throw new Error(`session failed: ${response.status}`);
  const { token } = await response.json<{ token: string }>();
  return { token, keypair };
}
