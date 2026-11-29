import { authChallengeBytes, getNetworkConfig, type AuthChallenge } from "@cosignly/shared";
import { StrKey } from "@stellar/stellar-sdk/base";

import { fromBase64, randomHex, randomToken, sha256Hex, verifyEd25519 } from "./crypto";
import { ApiError, readJsonObject, requireString } from "./http";
import { log, short } from "./log";

/**
 * Signed-challenge sign-in. The API never sees a secret key: the app signs a
 * one-time challenge with its signer key and the API checks the signature
 * against the public address. See `packages/shared/src/auth.ts` for the message.
 */

const NONCE_BYTES = 32;

export interface Session {
  signer: string;
  expiresAt: number;
}

export interface StoredSession extends Session {
  tokenHash: string;
}

export interface SessionToken extends Session {
  /** Bearer token. Returned once; only its SHA-256 hash is stored. */
  token: string;
}

export function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

function ttl(value: string, fallback: number): number {
  const seconds = Number.parseInt(value, 10);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : fallback;
}

function parseSigner(value: string): string {
  if (!StrKey.isValidEd25519PublicKey(value)) {
    throw new ApiError(400, "bad_request", '"signer" must be a Stellar public address (G...).');
  }
  return value;
}

/** `POST /auth/challenge` — `{ signer }` → a single-use challenge. */
export async function createChallenge(request: Request, env: Env): Promise<AuthChallenge> {
  const body = await readJsonObject(request);
  const signer = parseSigner(requireString(body, "signer"));
  const network = getNetworkConfig(env.STELLAR_NETWORK).id;
  const nonce = randomHex(NONCE_BYTES);
  const expiresAt = nowSeconds() + ttl(env.CHALLENGE_TTL_SECONDS, 300);

  await env.DB.prepare(
    "INSERT INTO auth_challenges (nonce, signer_pubkey, expires_at) VALUES (?, ?, ?)",
  )
    .bind(nonce, signer, expiresAt)
    .run();

  return { signer, nonce, network, expiresAt };
}

/** `POST /auth/session` — `{ signer, nonce, signature }` → a session token. */
export async function createSession(request: Request, env: Env): Promise<SessionToken> {
  const body = await readJsonObject(request);
  const signer = parseSigner(requireString(body, "signer"));
  const nonce = requireString(body, "nonce");
  const signature = fromBase64(requireString(body, "signature"));
  if (signature === null || signature.byteLength !== 64) {
    throw new ApiError(400, "bad_request", '"signature" must be a base64 Ed25519 signature.');
  }

  // Delete-and-return makes the challenge single use, even under concurrent requests.
  const challenge = await env.DB.prepare(
    "DELETE FROM auth_challenges WHERE nonce = ? AND signer_pubkey = ? RETURNING expires_at",
  )
    .bind(nonce, signer)
    .first<{ expires_at: number }>();

  const now = nowSeconds();
  if (challenge === null || challenge.expires_at < now) {
    log("auth.rejected", { signer: short(signer), reason: "challenge" });
    throw new ApiError(401, "unauthorized", "Challenge is unknown, used or expired.");
  }

  const network = getNetworkConfig(env.STELLAR_NETWORK).id;
  const valid = await verifyEd25519(
    StrKey.decodeEd25519PublicKey(signer),
    authChallengeBytes({ signer, nonce, network }),
    signature,
  );
  if (!valid) {
    log("auth.rejected", { signer: short(signer), reason: "signature" });
    throw new ApiError(401, "unauthorized", "Signature does not match the signer.");
  }

  const token = randomToken();
  const expiresAt = now + ttl(env.SESSION_TTL_SECONDS, 2592000);
  await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO signers (pubkey, created_at) VALUES (?, ?)").bind(
      signer,
      now,
    ),
    env.DB.prepare(
      "INSERT INTO sessions (token_hash, signer_pubkey, created_at, expires_at) VALUES (?, ?, ?, ?)",
    ).bind(await sha256Hex(token), signer, now, expiresAt),
  ]);

  log("auth.signed_in", { signer: short(signer) });
  return { token, signer, expiresAt };
}

function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  const match = header?.match(/^Bearer ([A-Za-z0-9_-]{20,})$/);
  return match?.[1] ?? null;
}

/** Resolves the session behind `Authorization: Bearer <token>`, or throws 401. */
export async function requireSession(request: Request, env: Env): Promise<StoredSession> {
  const token = bearerToken(request);
  if (token === null) throw new ApiError(401, "unauthorized", "Sign in required.");

  const tokenHash = await sha256Hex(token);
  const row = await env.DB.prepare(
    "SELECT signer_pubkey, expires_at FROM sessions WHERE token_hash = ? AND expires_at > ?",
  )
    .bind(tokenHash, nowSeconds())
    .first<{ signer_pubkey: string; expires_at: number }>();
  if (row === null) throw new ApiError(401, "unauthorized", "Session is invalid or expired.");

  return { signer: row.signer_pubkey, expiresAt: row.expires_at, tokenHash };
}

/** `DELETE /auth/session` — signs out the current session. */
export async function deleteSession(session: StoredSession, env: Env): Promise<void> {
  await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(session.tokenHash).run();
  log("auth.signed_out", { signer: short(session.signer) });
}

/** Removes expired challenges and sessions. Run by the Cron Trigger. */
export async function deleteExpiredAuth(env: Env, now = nowSeconds()): Promise<number> {
  const results = await env.DB.batch([
    env.DB.prepare("DELETE FROM auth_challenges WHERE expires_at < ?").bind(now),
    env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now),
  ]);
  return results.reduce((total, result) => total + (result.meta.changes ?? 0), 0);
}
