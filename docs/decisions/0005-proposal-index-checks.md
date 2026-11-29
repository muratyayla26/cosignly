# 0005 — What the API checks before it indexes a proposal

- **Status:** Accepted
- **Date:** 2026-11-29 (W3.2)

## Context

The proposal index (`POST /proposals`) tells the other signers that a payment is waiting and, from W3.3, sends them a push notification. A bad entry would notify people about something they can't or shouldn't approve. The index also enforces the v1 rule of one open proposal per vault: two transactions on the same sequence number can't both succeed.

## Decision

The API indexes a proposal only if all of these hold (`apps/api/src/proposals.ts`; the reason codes are `ApiProposalRejection` in `@cosignly/shared`):

1. The envelope is a transaction for the configured network. Fee-bump envelopes are refused (`fee_bump`), as Refractor does.
2. The decoder understands every operation (`unsupported_operation` otherwise). The app only proposes payments in Sprint 1.
3. It has a max time, still in the future (`no_expiry`, `expired`). That becomes `expires_at`.
4. It carries a valid Ed25519 signature from the signed-in signer (`not_signed_by_proposer`). The signature hint picks the candidate, then Web Crypto verifies it against the transaction hash, as in ADR 0004.
5. Horizon has the source account and lists the caller as a signer with weight > 0 (`not_a_vault` 404, `not_a_signer` 403). Horizon is read on every check, because signers can change on-chain at any time. The `vaults` row is the last copy read (for push fan-out in W3.3).
6. Its sequence number is the vault's next one: lower → `stale` (409), higher → `bad_sequence` (400).
7. No other open proposal exists for the vault (`proposal_open` 409, with that proposal's `hash`). **Open** means `pending` or `submitted`. A partial unique index enforces this in D1 too, so concurrent requests can't both win.

When the open proposal blocks a new one, the API first checks whether it is really still open (`settledStatus()`):
- If the vault's sequence has reached it, the API looks up its hash on Horizon: found → `executed` / `failed`, not found → `stale`.
- If its max time has passed → `expired`.

So a signer is never blocked by a proposal that already finished, even before the W3.3 cron catches up.

Reading is limited to the vault's current signers. `GET /vaults/:id/proposals` answers 403 to others. `GET /proposals/:hash` answers 404, so it doesn't reveal whether the proposal exists.

Posting the same transaction again returns 200 with the indexed proposal, so the app can retry safely.

## Consequences

- Every write and read costs one Horizon request. That's fine for pilot traffic; caching can come later if needed.
- The bundle grows to about 700 KiB (130 KiB gzip) with the SDK's XDR code, under the Free plan's 3 MB limit.
- The API doesn't talk to Refractor yet. The app uploads first, then indexes. W3.3 adds the callback and the cron sync.
