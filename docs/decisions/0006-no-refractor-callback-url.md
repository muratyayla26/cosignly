# 0006 — The app doesn't give Refractor a callback URL; the API syncs by itself

- **Status:** Accepted
- **Date:** 2026-11-29 (W3.3)

## Context

Refractor's `POST /tx` takes an optional `callbackUrl`. Its docs only say the transaction is "POSTed once ready". The source ([stellar-expert/refractor](https://github.com/stellar-expert/refractor), `api/business-logic/finalization/callback-handler.js` and `finalizer.js`, commit `f255095`, 2026-11-23) shows how it works:

- The callback runs **once**, when the transaction has enough signatures (`ready`), **before** Refractor submits it.
- Body: `{ "tx": "<base64 XDR>", "hash": "<hex>", "network": "<network>" }`, JSON, no signature and no auth header. Anyone can POST the same thing.
- Refractor tries up to 9 times with backoff (about 8 seconds in total) and expects exactly `200`. If it never gets one, it marks the transaction **`failed` and doesn't submit it**.

So with a callback URL set, the moment our Worker can't be reached (an outage, a deleted Worker, Cosignly shut down), payments that already have all their approvals would fail. That breaks a promise Cosignly makes: vaults keep working without Cosignly, through Refractor, Stellar Lab or any other tool.

## Decision

The app uploads proposals to Refractor **without** `callbackUrl`. The API learns about changes in three ways. All three run the same `syncProposal()` (`apps/api/src/sync.ts`):

1. **`POST /proposals/:hash/sync`:** the app calls it right after its user approves. If the proposal now has enough approvals, the API keeps checking for up to about 24 seconds in the background (`watchProposal`), so "Payment sent" arrives within seconds of the transaction landing.
2. **Cron, every minute:** checks the 10 open proposals checked longest ago. This catches approvals from other wallets (Refractor web, CLI), expiry and sequence conflicts, at most about a minute late per batch.
3. **`POST /refractor/callback`:** stays available for proposals that do carry our URL (for example, uploaded by a script). It always answers `200`, uses only the `hash` from the body, and syncs in the background.

Stellar decides first: a proposal is `executed` or `failed` only once Horizon has its hash. If the vault's sequence moved on without it, it is `stale`. Refractor's status adds `submitted` (enough approvals), its own failures and expiry. Status changes use a compare-and-set update, so a notification goes out once even when two triggers race.

## Consequences

- A Cosignly outage delays notifications and the index, but never a payment.
- When the last approval comes from another wallet, "Payment sent" can take up to about a minute.
- Cron budget: each proposal costs up to 3 outbound requests (Horizon account, Horizon transaction, Refractor). 10 per run stays under the Free plan's 50 subrequests per invocation. With more than 10 open proposals, they are checked in turns.
