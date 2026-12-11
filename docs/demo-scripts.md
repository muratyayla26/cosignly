# Demo video scripts

Two short screen recordings for the Sprint 1 demo, recorded on Stellar testnet with the pilot builds (TestFlight and the Android APK).

> **Recorded on 11 December 2026** as five shorter clips that follow these scripts: [Sprint 1 demo videos](https://github.com/muratyayla26/cosignly/releases/tag/sprint-1-demo) (MP4 downloads, with the vault and transaction links). Differences from the scripts: the payment goes to a fourth account, Taylor, because the app doesn't allow paying one of the vault's own signers; and Android blacks out the screen recording while the fingerprint prompt is open.

| Video | Length | Shows |
|---|---|---|
| 1. Set up a vault | ≤ 2 min | Signer key, lockout-safe wizard, one-transaction vault on testnet |
| 2. Propose → approve → sent | ≤ 3 min | Proposal, push notification, readable review, biometric approval, automatic submission |

## Cast and devices

- **Sam:** iPhone (iOS screen recording). Creates the vault and proposes the payment.
- **Jordan:** Android phone (screen recording). Approves.
- **Alex:** third signer, a Stellar CLI key (`stellar keys generate alex --network testnet --fund`). Alex doesn't appear on screen.
- **Taylor:** payment recipient in video 2, a funded testnet account (`stellar keys generate taylor --network testnet --fund`). Not a signer: the app doesn't allow paying one of the vault's own signers.

Names in the app: vault "Team Vault". Captions in English. No real personal data, keys or e-mail addresses on screen.

## Before recording

- [ ] Both phones on the latest pilot build, a signer key on each, notifications allowed.
- [ ] Do Not Disturb on, other notifications silenced, clock and battery look normal.
- [ ] Sam's and Jordan's addresses ready to scan (Jordan's Settings QR on the Android screen).
- [ ] Taylor's address copied on the iPhone (for video 2).
- [ ] Light theme on both phones for video 1, dark theme on the iPhone for video 2 (shows both themes).
- [ ] stellar.expert open in a desktop browser for the closing shot.
- [ ] One dry run of each video; testnet resets remove accounts, so record soon after the dry run.

## Video 1: Set up a vault (≤ 2 min)

| # | Time | Screen | Action | Caption |
|---|---|---|---|---|
| 1 | 0:00–0:10 | iPhone, Cosignly onboarding | Scroll the three points | "Cosignly: mobile approvals for Stellar multisig." |
| 2 | 0:10–0:25 | Recovery screen, Face ID prompt | **Create a signer key**, confirm with Face ID | "Your signer key is created on the phone and protected by Face ID. It never leaves the device." |
| 3 | 0:25–0:35 | Home, empty state | Tap **Create a vault**, name it "Team Vault" | "A vault is a shared Stellar account." |
| 4 | 0:35–0:55 | Add signers | **Scan QR** of Jordan's address on the Android screen, paste Alex's address | "Add your team by QR code or address." |
| 5 | 0:55–1:10 | Approval rules | Pick **2 of 3** (the other templates don't fit 3 signers and are greyed out) | "Simple rules, checked so the vault can't lock itself." |
| 6 | 1:10–1:25 | Review your vault | Show signers, "Payments need 2 of 3", the reserve line | "Plain rules, and the network reserve up front." |
| 7 | 1:25–1:40 | Create screen | **Create vault**, steps tick off | "One transaction on Stellar testnet sets everything up." |
| 8 | 1:40–1:50 | Android Home | Jordan's phone: pull to refresh, "Team Vault" appears | "Co-signers find the vault automatically. No invitations." |
| 9 | 1:50–2:00 | Browser, stellar.expert account page | Signers and thresholds on the explorer | "Non-custodial: it's a normal Stellar account." |

## Video 2: Propose → approve → sent (≤ 3 min)

| # | Time | Screen | Action | Caption |
|---|---|---|---|---|
| 1 | 0:00–0:15 | iPhone, Team Vault | Show balances, signers, approval rules | "Team Vault: payments need 2 of 3." |
| 2 | 0:15–0:45 | Propose payment | **XLM**, paste Taylor's address, amount 25, note "Design work"; **Review** | "Sam proposes a payment." |
| 3 | 0:45–1:00 | Confirm, Face ID | **Sign and propose**, Face ID | "Sam's signature is the first approval." |
| 4 | 1:00–1:10 | iPhone, payment card | "1 of 2" quorum progress | "Waiting for one more approval." |
| 5 | 1:10–1:25 | Android, lock screen | "Approval needed" notification arrives; tap it | "Jordan gets a push notification." |
| 6 | 1:25–1:50 | Android, review screen | Read the payment, approvals list; open and close **Details** | "Readable approval: no raw XDR. Technical details are one tap away." |
| 7 | 1:50–2:05 | Fingerprint prompt | **Approve**, fingerprint | "Jordan approves with a fingerprint." |
| 8 | 2:05–2:25 | Android, "Approved. Sending to Stellar…" → **Sent** | Wait for it | "Threshold reached: the payment is submitted automatically." |
| 9 | 2:25–2:35 | iPhone | "Payment sent" notification | "Everyone is notified." |
| 10 | 2:35–2:50 | Browser, stellar.expert transaction | Payment of 25 XLM from Team Vault to Taylor | "On-chain on Stellar testnet." |
| 11 | 2:50–3:00 | Title card | — | "Cosignly · non-custodial · works with Refractor and any Stellar wallet." |

## After recording

- Add both video links and the stellar.expert links of the vault and the payment to `docs/evidence.md`.
- Check that no secret key (`S…`), e-mail address or unrelated notification is visible.
