# Cosignly — Sprint 1 report

**Program:** SDF Instawards, Stellar Türkiye Ambassador Chapter · **Sprint:** 1 (30 days, 4 weeks) · **Started:** 2026-11-17 · **Report date:** 2026-12-12 · **Network:** Stellar testnet

Cosignly is a mobile approval app (iOS + Android) for teams that protect shared funds with Stellar's built-in multisig. A payment leaves a shared vault only when enough signers approve it on their phones. Cosignly never holds keys or funds: a vault is a normal Stellar account.

| | |
|---|---|
| Code (open source, MIT) | https://github.com/muratyayla26/cosignly |
| X | https://x.com/cosignly |
| Demo videos (5 short clips) | https://github.com/muratyayla26/cosignly/releases/tag/sprint-1-demo |
| Try it: iPhone (TestFlight) | https://testflight.apple.com/join/H5MTdC8E |
| Try it: Android (APK) | https://expo.dev/accounts/muratyayla26/projects/cosignly/builds/553d06e3-02f4-4922-b979-0e6c5edf5435 |
| Cosignly API health check | https://cosignly-api.murat-yayla-26.workers.dev/health |
| Full evidence list | [`docs/evidence.md`](evidence.md) |

## Sprint objective: met

> By day 30, a team can create a 2-of-3 shared Stellar testnet account from the app; any member can propose an XLM or USDC payment; the other members get a push notification, review it in plain language and approve it with Face ID or fingerprint; and the payment is submitted automatically once the threshold is reached, on both iOS and Android.

The demo videos show exactly this on the release builds (iPhone 16 and Galaxy A54, a third signer on the Stellar CLI):

| Step | On-chain proof (testnet) |
|---|---|
| "Team Vault" (2 of 3) created from the iPhone in one transaction: USDC trustline, three signers, thresholds, master key off | [vault](https://stellar.expert/explorer/testnet/account/GCUKIFEZT2YNUMSTHSBCZQ3ITJUFCMTNPWHXW73PU5WJJDWJ6YU3ECLB) · [setup tx](https://stellar.expert/explorer/testnet/tx/08ca8ccaa26e35c59bf6b85004b61206f7d6825768ad84771df4b42f45945d75) |
| 25 XLM proposed on the iPhone (Face ID), "Approval needed" push on Android, approved with a fingerprint, sent automatically, "Payment sent" on the iPhone | [payment tx](https://stellar.expert/explorer/testnet/tx/c4acecc69d915aa43b0c68f573acb54ec61ebbc2f510a48a5ccf2beed76bb524) · [Refractor](https://refractor.space/tx/c4acecc69d915aa43b0c68f573acb54ec61ebbc2f510a48a5ccf2beed76bb524) |

## SOW deliverables: planned vs. shipped

| Deliverable | Shipped | Evidence |
|---|---|---|
| **1. Mobile app core:** signer key on the phone (created or imported, behind biometrics), vault discovery, lockout-safe setup wizard, vault dashboard | Yes, on iOS and Android | PRs [#9](https://github.com/muratyayla26/cosignly/pull/9) [#10](https://github.com/muratyayla26/cosignly/pull/10) [#18](https://github.com/muratyayla26/cosignly/pull/18) [#19](https://github.com/muratyayla26/cosignly/pull/19) · [first app-created vault](https://stellar.expert/explorer/testnet/account/GCTABDKBN34FA5WTRB5IMUUW3YNQHFT6KXESTA2PPQJRU5WIC2V2ESZ2) · demo video 2 |
| **2. Proposal and approval flow:** XLM/USDC payment with time bounds → Refractor → readable approval → biometric signing → automatic submission at the threshold; status tracking, outdated proposals, signing link for other wallets | Yes | PRs [#20](https://github.com/muratyayla26/cosignly/pull/20) [#21](https://github.com/muratyayla26/cosignly/pull/21) [#22](https://github.com/muratyayla26/cosignly/pull/22) [#32](https://github.com/muratyayla26/cosignly/pull/32) · [Week 2 checkpoint tx](https://stellar.expert/explorer/testnet/tx/42ec796b958e17070b984dc42a08666c921deab179e31651ffc052709232765f) · [outdated proposal handled](https://stellar.expert/explorer/testnet/tx/391f5e22759ca9ddda83300d345f5b7b891406ae4acc542e8b2663be3362c9b2) · demo videos 3–5 |
| **3. Backend, push and pilot:** Cloudflare Workers + D1 (signed-challenge sign-in, push tokens, proposal index, Stellar sync), push on iOS and Android with deep links, TestFlight and APK builds, user guides (TR + EN), demo | Yes | PRs [#28](https://github.com/muratyayla26/cosignly/pull/28)–[#31](https://github.com/muratyayla26/cosignly/pull/31) [#39](https://github.com/muratyayla26/cosignly/pull/39) [#41](https://github.com/muratyayla26/cosignly/pull/41) [#43](https://github.com/muratyayla26/cosignly/pull/43) [#44](https://github.com/muratyayla26/cosignly/pull/44) · [API health](https://cosignly-api.murat-yayla-26.workers.dev/health) · [Week 3 checkpoint tx](https://stellar.expert/explorer/testnet/tx/7da44dfb5e693380d1117117fed89012fa552454b6f223e78b69720049ef63bd) · [user guide EN](user-guide.en.md) · [TR](user-guide.tr.md) · [demo videos](https://github.com/muratyayla26/cosignly/releases/tag/sprint-1-demo) |

## Week by week

| Week | Shipped | Tag |
|---|---|---|
| 1 | Monorepo and CI, lockout rules, design system, signer key behind biometrics, vault discovery and dashboard | [`week-1`](https://github.com/muratyayla26/cosignly/releases/tag/week-1) · [report](weekly/week-1.md) |
| 2 | Vault wizard and one-transaction setup, plain-language transaction decoder, Refractor coordinator, proposal and approval screens | [`week-2`](https://github.com/muratyayla26/cosignly/releases/tag/week-2) · [report](weekly/week-2.md) |
| 3 | Cosignly API, proposal index, Stellar sync and push, notifications in the app, proposal lifecycle | [`week-3`](https://github.com/muratyayla26/cosignly/releases/tag/week-3) · [report](weekly/week-3.md) |
| 4 | Polish and accessibility, TestFlight (passed Apple's Beta App Review) and Android builds, pilot kit, docs, demo videos | [`v0.1.0`](https://github.com/muratyayla26/cosignly/releases/tag/v0.1.0) · [report](weekly/week-4.md) |

## Pilot

Everything for the testnet pilot is ready: public TestFlight link and Android APK, a Turkish [pilot guide](pilot-guide.tr.md) and a feedback form.

## Technical change (same user flow)

Proposal status tracking is built into the Cosignly API instead of relying on Refractor's callback. Refractor still collects the signatures and submits the payment, but its callback marks a fully approved payment as failed if the receiving server doesn't answer in time. Tracking proposals in our own API removes that risk: it checks every open proposal right after each approval and once a minute, and sends the notifications. For users nothing changes; payments show as sent within seconds ([ADR 0006](decisions/0006-no-refractor-callback-url.md)).

## Next

- Sprint 2, per the approved roadmap: smart-account vaults (OpenZeppelin smart accounts, same signer keys, sponsored fees). Signature collection already sits behind one interface, so a second coordinator can be added next to Refractor.
- Changing the signers and thresholds of an existing vault from the app ([backlog](backlog.md)). Until then, signers can do it with Stellar Laboratory or another multisig wallet.
