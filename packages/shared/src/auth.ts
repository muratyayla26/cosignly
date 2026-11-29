import type { NetworkId } from "./network";

/**
 * Sign-in to the Cosignly API by signed challenge.
 *
 * 1. The app asks the API for a challenge for its signer address (`G...`).
 * 2. The app signs the exact bytes of {@link authChallengeMessage} with the
 *    signer key (plain Ed25519, the same key that signs vault transactions).
 * 3. The API verifies the signature against the address and returns a
 *    short-lived session token.
 *
 * The message is human-readable text, so it can never be mistaken for a
 * Stellar transaction signature (those sign a 32-byte hash that includes the
 * network passphrase). The secret key never leaves the device.
 */

/** Version tag inside the message. Bump it if the format ever changes. */
export const AUTH_MESSAGE_VERSION = 1;

export interface AuthChallenge {
  /** Signer address the challenge was issued for. */
  signer: string;
  /** Single-use random value from the API (hex). */
  nonce: string;
  network: NetworkId;
  /** Unix seconds after which the API rejects the signature. */
  expiresAt: number;
}

/** The exact text the signer key signs (UTF-8 encoded). */
export function authChallengeMessage(challenge: Omit<AuthChallenge, "expiresAt">): string {
  return [
    `Cosignly sign-in v${AUTH_MESSAGE_VERSION}`,
    `Network: ${challenge.network}`,
    `Signer: ${challenge.signer}`,
    `Nonce: ${challenge.nonce}`,
  ].join("\n");
}

/** {@link authChallengeMessage} as the bytes to sign or verify. */
export function authChallengeBytes(challenge: Omit<AuthChallenge, "expiresAt">): Uint8Array {
  return new TextEncoder().encode(authChallengeMessage(challenge));
}
