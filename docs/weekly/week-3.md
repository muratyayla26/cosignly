# Cosignly — Week 3 update

**Sprint:** Instawards Sprint 1 · **Week:** 3 of 4 · **Dates:** 2026-11-29 → 2026-12-05
**Milestone:** https://github.com/muratyayla26/cosignly/milestone/3 · **Tag:** [`week-3`](https://github.com/muratyayla26/cosignly/releases/tag/week-3)

## Shipped this week
- W3.1 — Cosignly API on Cloudflare Workers + D1, with a public health check. Phones sign in by signing a one-time challenge with their signer key; no secret key or funds ever reach the server. Rate limits on every endpoint ([#28](https://github.com/muratyayla26/cosignly/pull/28))
- W3.2 — Push token registry and a proposal index per vault. Every proposal is checked against Stellar before it is accepted: the account is a vault, the proposer is one of its signers and has signed it, and it is built on the vault's latest state ([#29](https://github.com/muratyayla26/cosignly/pull/29))
- W3.3 — The API keeps proposals in step with Stellar on its own: a check every minute plus an instant check after each approval. Push notifications through Expo (Apple and Google), with delivery receipts and clean-up of phones that no longer exist ([#30](https://github.com/muratyayla26/cosignly/pull/30))
- W3.4 — Notifications in the app: asked on first launch, a switch in Settings, and a tap opens the right payment, also when the app was closed. Signing in to the API happens inside the same Face ID / fingerprint prompt as signing the payment. Home shows the payments waiting for approval across all vaults ([#31](https://github.com/muratyayla26/cosignly/pull/31))
- W3.5 — Proposal lifecycle on every signer's phone: waiting, sending, sent, failed, expired, and outdated (another payment from the vault went first). Signers are notified when a proposal closes. "Propose again" refills the same payment on the vault's current state. One open proposal per vault in the app and the API ([#32](https://github.com/muratyayla26/cosignly/pull/32))

Tested on an iPhone 16 (iOS 26) and a Galaxy A54 (Android 16), with a third signer from the Stellar CLI and every step visible in the API's live log (`wrangler tail`).

**Week 3 checkpoint, passed:**
1. A payment proposed on the iPhone reached the Android phone as "Approval needed".
2. Tapping the notification opened the review screen, also from a closed app.
3. A fingerprint approval sent it automatically.
4. "Payment sent" arrived on both phones.

Done once from each phone.

## Evidence
- Cosignly API health check (live): https://cosignly-api.murat-yayla-26.workers.dev/health
- stellar.expert (testnet), checkpoint payment (proposed on the iPhone, approved on Android after the push, sent): https://stellar.expert/explorer/testnet/tx/7da44dfb5e693380d1117117fed89012fa552454b6f223e78b69720049ef63bd
- stellar.expert (testnet), outdated proposal handled:
  - The competing payment that made it outdated: https://stellar.expert/explorer/testnet/tx/31ff81d1a2b54c6d707af52a78738e8f55e19aaacf160b5e463a368f20ee491c
  - The same payment proposed again and sent: https://stellar.expert/explorer/testnet/tx/391f5e22759ca9ddda83300d345f5b7b891406ae4acc542e8b2663be3362c9b2
- Screenshots / recording: notification on the lock screen → review screen → "Payment sent" on both phones — in the report sent to the Chapter Lead
- Full list: [`docs/evidence.md`](../evidence.md)

## Plan vs. actual
On track. All five Week 3 tasks shipped and passed device testing on both phones, and the Week 3 checkpoint passed.

One planned item changed: the Refractor callback.
- **What the API does:** it has the callback endpoint, but the app doesn't register it with Refractor.
- **Why:** Refractor's source code shows that if the callback doesn't answer in time, Refractor marks a fully approved payment as failed and never sends it.
- **What we use instead:** the API checks open proposals every minute and right after each approval. Payments still show as sent within seconds.
- The decision record is [ADR 0006](../decisions/0006-no-refractor-callback-url.md).

Found and fixed during device testing:
- Android 13+ reported "not asked yet" as "denied", so the notification prompt didn't show.
- The iOS app ID needed push turned on.
- Home's waiting list didn't refresh after an approval made inside the app.

## Next week
- W4.1 — Polish: onboarding, empty and error states, history screen, accessibility in light and dark themes
- W4.2 — Builds: TestFlight (internal first, then external after Apple's beta review) and an Android APK, started early in the week
- W4.3 — Pilot: Turkish pilot guide, feedback form, collect feedback and fix the top issues
- W4.4 — Docs: final README, English and Turkish user guides, architecture document, demo videos
- W4.5 — Sprint report: planned vs. shipped per SOW deliverable, evidence checklist

## Risks or help needed
- TestFlight external testing needs Apple's Beta App Review (about a day). The first build goes in at the start of Week 4 so pilot users aren't kept waiting.
- Testnet is reset from time to time; a reset removes test vaults (not a bug).
