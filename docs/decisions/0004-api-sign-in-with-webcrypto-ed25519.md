# 0004 — API sign-in: signed challenge, verified with Web Crypto Ed25519, sessions in D1

- **Status:** Accepted
- **Date:** 2026-11-29 (W3.1)

## Context

The Cosignly API (Cloudflare Worker + D1) needs to know which signer is calling, so that only a vault's signers can register push tokens and see its proposal index (W3.2). The API must never receive a secret key or a password. Every user already has an Ed25519 signer key behind biometrics on the phone.

Two ways to check an Ed25519 signature inside a Worker:

1. **Web Crypto** — `crypto.subtle.verify({ name: "Ed25519" }, …)`. Workers implement this natively ([Web Crypto](https://developers.cloudflare.com/workers/runtime-apis/web-crypto/), checked 2026-11-29). The standard algorithm name is `Ed25519`; `NODE-ED25519` is a legacy, non-standard alias.
2. **Stellar SDK** — `Keypair.verify()` from `@stellar/stellar-sdk/base`, a pure-JavaScript implementation (`@noble/ed25519`).

## What we checked (in workerd, `apps/api/test/ed25519.test.ts`)

- A signature made by the Stellar SDK's `Keypair.sign()` (what the app uses) verifies with Web Crypto after `importKey("raw", <32 bytes of the G... address>, { name: "Ed25519" })`.
- A changed message, a flipped signature bit or another key all return `false`.
- A 32-byte value that is not a valid public key returns `false`. Any error from `importKey` / `verify` is caught and treated as a failed check (401, not 500).
- `Keypair.verify()` also runs in workerd without `nodejs_compat`, so either path works.
- The Worker bundle with the SDK's `StrKey` is 43 KiB (12 KiB gzip), far under the Free plan's 3 MB limit.

## Decision

- **Verification:** Web Crypto `Ed25519` (`apps/api/src/crypto.ts`). It is native code with no extra dependency, and we keep the SDK only for `StrKey` (address ↔ raw bytes) and, from W3.2, XDR decoding.
- **Message:** a fixed, human-readable text built by `authChallengeMessage()` in `packages/shared/src/auth.ts`, so the app and the API use the same bytes:
  ```
  Cosignly sign-in v1
  Network: testnet
  Signer: G...
  Nonce: <64 hex characters>
  ```
  A Stellar transaction signature covers a 32-byte hash that includes the network passphrase, so this text can't be replayed as a transaction approval, and vice versa.
- **Flow:** `POST /auth/challenge { signer }` → single-use nonce, valid 5 minutes → the app signs → `POST /auth/session { signer, nonce, signature }` → bearer token. The challenge is deleted in the same statement that reads it (`DELETE … RETURNING`), so it works once even under concurrent requests, and a failed attempt also uses it up.
- **Sessions:** a random 32-byte token returned once; D1 stores only its SHA-256 hash. Lifetime 30 days (`SESSION_TTL_SECONDS`). We chose a D1 row over a signed token (JWT/HMAC) because there's no signing secret to manage or rotate, and signing out or revoking is a row delete. It costs one D1 read per authenticated request, well within the Free plan.
- **Rate limiting:** the Workers Rate Limiting binding. Sign-in endpoints allow 20 requests per minute per client IP; signed-in endpoints allow 120 per minute per signer. The limits are approximate and per Cloudflare location. That's enough to stop floods and scripted guessing, but they aren't a quota.

## Consequences

- No secret is needed on the Worker for auth.
- **Why 30 days, not hours:** the signer key is behind biometrics, so every new session costs a Face ID / fingerprint prompt. A short session would prompt on most app launches just to register the push token or read the inbox. A session only grants metadata access: registering push tokens and reading or adding entries in the proposal index of vaults the signer belongs to. It can't move funds, because every approval is still a signature made on the phone. The app keeps the token in the device's secure storage, and signing out or removing the key deletes the session. If this turns out too long, `SESSION_TTL_SECONDS` is a config change.
- A cron (every 5 minutes) deletes expired challenges and sessions.
