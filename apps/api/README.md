# apps/api

The Cosignly API: a Cloudflare Worker (`cosignly-api`) with a D1 database and a Cron Trigger.

The API stores metadata only: signers' public keys, sessions, and from W3.2 push tokens and the proposal index. It never receives or stores secret keys, and it never holds funds.

Public URL: https://cosignly-api.murat-yayla-26.workers.dev/health

## Endpoints

| Method | Path | Auth | What it does |
|---|---|---|---|
| `GET` | `/health` | — | Service, version, network and database status |
| `POST` | `/auth/challenge` | — | `{ signer }` → `{ signer, nonce, network, expiresAt }` (single use, 5 min) |
| `POST` | `/auth/session` | — | `{ signer, nonce, signature }` → `{ token, signer, expiresAt }` (30 days) |
| `DELETE` | `/auth/session` | Bearer | Signs out the current session |
| `GET` | `/me` | Bearer | `{ signer, expiresAt }` for the current session |
| `PUT` | `/devices` | Bearer | `{ pushToken, platform }` registers this phone's Expo push token |
| `DELETE` | `/devices` | Bearer | `{ pushToken }` removes it (only the caller's own) |
| `POST` | `/proposals` | Bearer | `{ xdr }` signed by the caller → `{ proposal }` (201 new, 200 already indexed) |
| `GET` | `/vaults/:id/proposals` | Bearer | `{ proposals }`, newest first (vault signers only) |
| `GET` | `/proposals/:hash` | Bearer | `{ proposal }` with `xdr` (vault signers only) |
| `POST` | `/proposals/:hash/sync` | Bearer | Syncs now with Stellar and Refractor (the app calls it after approving) → `{ proposal }` |
| `POST` | `/refractor/callback` | — | Refractor callback. Always `200`; only the `hash` is used. The app doesn't set it ([ADR 0006](../../docs/decisions/0006-no-refractor-callback-url.md)) |

**Cron (every minute):** syncs up to 10 open proposals, checks Expo push receipts, deletes expired sign-in data.

**Proposal lifecycle** (`src/lifecycle.ts`): `pending → submitted → executed`, or it closes as `failed` (rejected), `expired` (max time passed) or `stale` (another transaction from the vault used its sequence number). A vault has one open (`pending` / `submitted`) proposal at a time; a new one is refused with `409 proposal_open` unless the open one has in fact closed, which is then recorded first. Every change is a compare-and-set, so each notification goes out once.

**Push notifications** (Expo Push Service): "Approval needed" goes to signers who haven't signed yet when a proposal is indexed. When a proposal closes, every signer gets "Payment sent", "Payment failed", "Proposal expired" or "Proposal can't be sent". Each one carries the proposal hash and `cosignly://proposal/<hash>`. Tokens Expo reports as `DeviceNotRegistered` (on the ticket, or in the receipt 15 minutes later) are deleted.

Request and response types are in `packages/shared/src/api/types.ts`. What `POST /proposals` checks, and the `error.reason` codes for refusals, are in [ADR 0005](../../docs/decisions/0005-proposal-index-checks.md).

`signature` is the base64 Ed25519 signature of `authChallengeMessage({ signer, nonce, network })` from `@cosignly/shared`, made with the signer key. See [ADR 0004](../../docs/decisions/0004-api-sign-in-with-webcrypto-ed25519.md).

Errors are JSON: `{ "error": { "code": "conflict", "message": "…", "reason": "proposal_open", "hash": "…" } }`. `reason` and the extra fields appear only where useful. Status codes: 400, 401, 403, 404, 405, 409, 413, 429 (with `retry-after`), 500 and 502 (Horizon unreachable).

## Develop

```bash
pnpm --filter @cosignly/api cf-typegen   # generate worker-configuration.d.ts (also run by typecheck)
pnpm --filter @cosignly/api test         # Vitest inside workerd, local D1 with migrations applied
cd apps/api
npx wrangler d1 migrations apply cosignly --local
npx wrangler dev                         # http://localhost:8787/health
```

## Deploy (Murat runs these)

```bash
cd apps/api
npx wrangler login
npx wrangler d1 create cosignly                      # once; put the printed database_id in wrangler.jsonc
npx wrangler d1 migrations apply cosignly --remote   # every new migration
npx wrangler deploy
npx wrangler tail                                    # live logs (JSON lines)
node scripts/smoke-auth.mjs <API URL>                # sign-in smoke test with a throwaway key
node scripts/smoke-proposals.mjs <API URL>           # proposal index against real testnet (throwaway 2-of-2 vault)
node scripts/smoke-sync.mjs <API URL>                # propose → approve → executed, synced by the API (add --with-callback to test the callback)
```

Secrets are set with `npx wrangler secret put <NAME>` and never stored in files. W3.1 uses none.

## Logs

Each request writes one JSON line: `{"event":"request","method":"GET","path":"/health","status":200,"ms":5}`. Events: `auth.signed_in`, `auth.rejected` (with `reason`), `auth.signed_out`, `device.registered`, `device.removed`, `proposal.indexed`, `proposal.status` (`from` → `to`), `push.sent` / `push.skipped` / `push.receipts` / `push.token_removed` / `push.error`, `refractor.callback`, `sync.error`, `cron.run` and `horizon.error`. Addresses are shortened, and tokens, signatures and push tokens are never logged.
